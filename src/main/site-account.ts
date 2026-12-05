import { app, safeStorage } from 'electron'
import type { Poll, SiteAccount } from '../shared/types'
import { HttpError, request } from './net'
import { readStore, writeJson } from './store'
import * as supporter from './supporter'

/*
 * The applelauncher.site account inside the launcher: e-mail + password, then the code from the e-mail.
 * The session token is kept encrypted with the OS keychain when it is available.
 * Signing in brings the account's supporter code into the launcher, and a code entered in the launcher is saved to the account.
 */

export const SITE = 'https://applelauncher.site'
/** development only: AL_SITE points the account at a local copy of the site, with its own session file */
const DEV_SITE = !app.isPackaged ? process.env.AL_SITE : undefined
const API = `${DEV_SITE || SITE}/api/acc`
const FILE = DEV_SITE ? 'site-account-dev.json' : 'site-account.json'

interface Saved { token?: string; enc?: boolean; email?: string }

let saved: Saved = readStore<Saved>(FILE, {})
let cached: SiteAccount | undefined

function token(): string | undefined {
  if (!saved.token) return undefined
  if (!saved.enc) return saved.token
  try {
    return safeStorage.decryptString(Buffer.from(saved.token, 'base64'))
  } catch {
    return undefined
  }
}

function keep(t: string | undefined, email?: string) {
  if (!t) saved = {}
  else if (safeStorage.isEncryptionAvailable()) saved = { token: safeStorage.encryptString(t).toString('base64'), enc: true, email }
  else saved = { token: t, enc: false, email }
  writeJson(FILE, saved)
}

const ERRORS: Record<string, string> = {
  bad_login: 'Неверная почта или пароль',
  bad_code: 'Неверный код из письма',
  code_expired: 'Код устарел. Запросите новый',
  too_many: 'Слишком много попыток. Попробуйте через час',
  bad_email: 'Проверьте адрес почты',
  supporters_only: 'Голосовать могут поддерживающие проект',
  poll_closed: 'Голосование уже закончилось',
  no_tg: 'Привяжите Telegram в кабинете на сайте',
  tg_blocked: 'Бот не может написать вам: откройте @applelauncherbot и нажмите «Старт»',
  tg_failed: 'Telegram не принял картинку. Попробуйте ещё раз',
  bad_image: 'Не получилось отправить эту картинку',
  unauth: 'Сессия закончилась. Войдите снова',
  mail_down: 'Не удалось отправить письмо. Попробуйте позже',
  need_nick: 'Сначала задайте ник на форуме: applelauncher.site → Кабинет',
  no_user: 'Игрок с таким ником не найден',
  self: 'Это ваш собственный ник',
  too_many_friends: 'В списке уже 200 друзей',
  too_big: 'Слишком много данных для облака',
  bad_data: 'Облако не приняло данные',
  not_joinable: 'Друг сейчас не на сервере, к которому можно подключиться',
  denied: 'Вход отменён на сайте'
}

/** Calls the site API; the server's error codes become readable messages. */
export async function api<T>(path: string, body?: unknown, auth = true): Promise<T> {
  const t = auth ? token() : undefined
  try {
    const r = await request(`${API}/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      // a stalled connection must not leave the form waiting forever
      signal: AbortSignal.timeout(20_000)
    })
    return (await r.json()) as T
  } catch (e) {
    if (e instanceof HttpError) {
      let code = ''
      try {
        code = String(JSON.parse(e.body).error ?? '')
      } catch {
        /* not json */
      }
      if (e.status === 401 && auth) {
        keep(undefined)
        cached = undefined
      }
      throw new Error(ERRORS[code] ?? (e.status >= 500 ? 'Сервер не отвечает. Попробуйте позже' : `Ошибка ${e.status}`))
    }
    throw new Error('Нет связи с applelauncher.site')
  }
}

export const signedIn = () => !!token()
export const email = () => saved.email

export async function login(mail: string, password: string, lang: string): Promise<void> {
  await api('login', { email: mail, password, lang }, false)
}

export async function verify(mail: string, code: string): Promise<SiteAccount> {
  const r = await api<{ token: string }>('verify', { email: mail, code }, false)
  keep(r.token, mail.trim().toLowerCase())
  return refresh()
}

/* ---------- signing in through the site ---------- */
// The launcher gets a one-time pair: a secret it keeps and a short code it shows. The site page (where the player is already
// signed in) shows the same short code and an "Authorize" button; the launcher then picks up a session of its own.
let device: { secret: string; until: number } | undefined

export async function deviceStart(name: string, lang: string): Promise<{ user: string; url: string }> {
  const r = await api<{ device: string; user: string; expires: number }>('device/start', { device: name }, false)
  device = { secret: r.device, until: Date.now() + r.expires }
  return { user: r.user, url: `${DEV_SITE || SITE}/${lang === 'en' ? 'account-en.html' : 'account.html'}#device=${r.user}` }
}

/** waits for the answer on the site; undefined when the player cancelled here */
export async function deviceWait(): Promise<SiteAccount | undefined> {
  const run = device
  while (run && device === run && Date.now() < run.until) {
    let r: { pending?: boolean; token?: string } = { pending: true }
    try {
      r = await api('device/poll', { device: run.secret }, false)
    } catch (e) {
      // a refusal or an expired code ends the wait; a dropped connection is tried again
      if (e instanceof Error && (e.message === ERRORS.denied || e.message === ERRORS.code_expired)) {
        if (device === run) device = undefined
        throw e
      }
    }
    if (r.token && device === run) {
      device = undefined
      keep(r.token)
      const me = await refresh()
      keep(r.token, me.email.trim().toLowerCase())
      return me
    }
    await new Promise((res) => setTimeout(res, 2000))
  }
  if (run && device === run) {
    device = undefined
    throw new Error('Время на вход вышло. Попробуйте ещё раз')
  }
  return undefined
}

export const deviceCancel = () => {
  device = undefined
}

/** Reads the account and keeps the supporter code in step with it. */
export async function refresh(): Promise<SiteAccount> {
  const me = await api<SiteAccount>('me')
  cached = me
  await syncCode(me)
  return me
}

export async function account(): Promise<SiteAccount | undefined> {
  if (!signedIn()) return undefined
  try {
    return await refresh()
  } catch {
    return cached
  }
}

async function syncCode(me: SiteAccount) {
  const local = supporter.status()
  const best = me.subs
    .filter((s) => s.code && !s.revoked && (!s.expires || s.expires > Date.now()))
    .sort((a, b) => (a.expires === 0 ? Infinity : a.expires ?? 0) - (b.expires === 0 ? Infinity : b.expires ?? 0))
    .pop()
  const localCode = supporter.currentCode()
  if (best?.code && (!local.active || (local.expires && best.expires !== undefined && (best.expires === 0 || best.expires > local.expires)))) {
    await supporter.activate(best.code).catch(() => undefined)
  } else if (local.active && localCode && !me.subs.some((s) => s.id === local.id)) {
    // a code typed into the launcher is remembered by the account too
    const r = await api<SiteAccount>('code', { code: localCode }).catch(() => undefined)
    if (r) cached = r
  }
}

export async function logout(): Promise<void> {
  if (signedIn()) await api('logout', {}).catch(() => undefined)
  keep(undefined)
  cached = undefined
}

export const polls = () => api<{ canVote: boolean; polls: Poll[] }>('polls')
export const vote = (poll: number, option: number) => api<Poll>('polls/vote', { poll, option })

export interface SiteProfile { id: number | null; nick: string | null; tenure: number; cape: string; supporter: boolean; credits: boolean; creditsEligible: boolean; avatar: number; nickColor: string; frame: string; cover: number; gif: boolean }
export const profile = () => api<SiteProfile>('profile')
/** supporters' forum look, the same choice as in the site's cabinet */
export const setLook = (look: { nickColor?: string; frame?: string }) => api<SiteProfile>('profile/cosmetics', look)
/** the cape chosen in the launcher goes to the forum profile too (needs a forum nickname) */
export async function setCape(cape: string): Promise<void> {
  const p = await profile()
  if (p.nick) await api('profile/cosmetics', { cape })
}
export const credits = () => api<{ people: { id: number; nick: string; avatar: number; months: number }[] }>('credits', undefined, false)
