import { app, safeStorage } from 'electron'
import type { Poll, PromoBanner, SiteAccount, ForumAuthor, ForumSection, FriendsView, ForumTopic, ForumTopicView, OwnProfile, PublicUser } from '../shared/types'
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
  promo_unknown: 'Такого промокода нет',
  promo_over: 'Этот промокод закончился',
  promo_used: 'Вы уже активировали этот промокод',
  bad_pack: 'Сборка повреждена или пустая: в ней должны быть моды с Modrinth или CurseForge',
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
  denied: 'Вход отменён на сайте',
  code_taken: 'Этот код уже активирован на другом аккаунте. Один код работает только для одного аккаунта',
  bad_code_format: 'Код не подходит. Проверьте, что он скопирован целиком',
  empty: 'Напишите сообщение',
  bad_poll: 'В опросе нужен вопрос и хотя бы два разных варианта',
  bad_file: 'Такой файл нельзя отправить этим способом',
  files_off: 'Отправка файлов сейчас недоступна',
  no_title: 'Введите название группы',
  no_members: 'Добавьте в группу хотя бы одного друга',
  not_friends: 'Писать можно только друзьям',
  not_found: 'Не найдено. Возможно, это уже удалено',
  group_full: 'В группе уже максимум участников',
  owner_only: 'Это может сделать только создатель группы',
  forbidden: 'Нет доступа',
  too_many_pcs: 'К аккаунту уже подключено 5 компьютеров. Отвяжите лишний на телефоне',
  pc_offline: 'Компьютер не на связи',
  slots_full: 'В облаке уже 5 миров. Удалите один, чтобы загрузить новый',
  no_beta: 'Для тестеров сейчас ничего не выпущено',
  team_full: 'Соавторов может быть не больше пяти',
  bad_token: 'Telegram не узнал этот токен. Скопируйте его из @BotFather целиком',
  bot_taken: 'Этот бот уже подключён к другому лаунчеру',
  bots_off: 'Боты сейчас недоступны, попробуйте позже',
  launchers_full: 'На сайте уже 5 ваших лаунчеров (у поддерживающих — 20). Уберите один, чтобы выложить новый',
  slug_taken: 'Лаунчер с таким названием уже выложил другой автор. Придумайте другое название',
  base_changed: 'Этот лаунчер выложен на другой основе. Выберите прежнюю основу или другое название',
  no_upload: 'Загрузка прервалась. Попробуйте ещё раз',
  bad_name: 'Такое название нельзя выложить на сайт',
  bad_nick: 'Ник: от 3 до 20 букв, цифр, точек, дефисов или подчёркиваний',
  nick_taken: 'Этот ник уже занят',
  bad_mc: 'Имя в Minecraft: от 3 до 16 латинских букв, цифр или подчёркиваний',
  banned: 'Вы заблокированы на форуме',
  locked: 'Тема закрыта',
  short_title: 'Название темы слишком короткое',
  short_body: 'Сообщение слишком короткое'
}

/** Calls the site API; the server's error codes become readable messages. */
export async function api<T>(path: string, body?: unknown, auth = true): Promise<T> {
  const r = await send(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  }, auth, 20_000) // a stalled connection must not leave the form waiting forever
  return (await r.json()) as T
}

/** The same call with raw bytes in or out (chat attachments); `path` may carry a query string. */
export const apiRaw = (path: string, init: { method?: string; body?: Uint8Array } = {}, timeout = 180_000) =>
  send(path, { method: init.method ?? 'GET', headers: init.body ? { 'Content-Type': 'application/octet-stream' } : {}, body: init.body }, true, timeout)

async function send(path: string, init: { method: string; headers: Record<string, string>; body?: string | Uint8Array }, auth: boolean, timeout: number): Promise<Response> {
  const t = auth ? token() : undefined
  try {
    return await request(`${API}/${path}`, { ...init, body: init.body as BodyInit | undefined, headers: { ...init.headers, ...(t ? { Authorization: `Bearer ${t}` } : {}) }, signal: AbortSignal.timeout(timeout) })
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
    // a code typed into the launcher is bound to this account; one that another account already holds stops working here
    try {
      cached = await api<SiteAccount>('code', { code: localCode })
    } catch (e) {
      if ((e as Error).message === ERRORS.code_taken) supporter.removeCode()
    }
  }
}

/**
 * Activates a code: it is bound to the signed-in account first, so one code serves one account only.
 * Without an account the code cannot be activated.
 */
export async function claimCode(code: string): Promise<void> {
  if (!signedIn()) throw new Error('Войдите в аккаунт applelauncher.site (Настройки → Аккаунт): код привязывается к аккаунту и работает только у вас')
  cached = await api<SiteAccount>('code', { code: code.replace(/\s+/g, '') })
}

/** Exchanges a promo code for a signed supporter code already bound to this account; returns that code. */
/** The promo banner of the home page, if the owner turned one on; works signed out too. */
export async function promoBanner(): Promise<PromoBanner | null> {
  const r = await api<{ promo: PromoBanner | null }>('promo/banner', undefined, false)
  const p = r?.promo
  // only links to our own bot may be opened from it
  if (p?.bot && !/^https:\/\/t\.me\/applelauncherbot\?start=promo_[A-Za-z0-9_-]{3,24}$/.test(p.bot)) p.bot = null
  return p ?? null
}

/** Not a failure: a discount promo was saved to the account. The message is shown to the player as is. */
export class PromoSaved extends Error {}

export async function redeemPromo(promo: string): Promise<string> {
  if (!signedIn()) throw new Error('Войдите в аккаунт applelauncher.site (Настройки → Аккаунт): промокод активируется на ваш аккаунт')
  const r = await api<{ code: string | null; kind?: string; pct?: number; bonus?: number; linked?: boolean; me: SiteAccount }>('promo', { code: promo.trim() })
  cached = r.me
  // a discount or bonus days are not a code: they wait for a purchase in the Telegram bot
  if (!r.code) {
    const what = r.kind === 'discount' ? `скидка ${r.pct}%` : `+${r.bonus} дн. к купленному коду`
    throw new PromoSaved(`Промокод сохранён: ${what}. Он сработает при покупке кода в боте @applelauncherbot (оплата звёздами)${r.linked ? '' : ': привяжите Telegram на сайте в кабинете или отправьте боту /promo ' + promo.trim().toUpperCase()}.`)
  }
  return r.code
}

/**
 * A code kept from before codes were bound to accounts: once some account has claimed it, it works only when this launcher
 * is signed in to that account. Offline nothing changes.
 */
export async function checkClaim(): Promise<void> {
  const code = supporter.currentCode()
  if (!code || !supporter.status().active) return
  const r = await api<{ claimed: boolean; mine: boolean }>('code/claimed', { code }).catch(() => undefined)
  if (r?.claimed && !r.mine) supporter.removeCode()
}

export async function logout(): Promise<void> {
  if (signedIn()) await api('logout', {}).catch(() => undefined)
  keep(undefined)
  cached = undefined
}

export const polls = () => api<{ canVote: boolean; polls: Poll[] }>('polls')
export const vote = (poll: number, option: number) => api<Poll>('polls/vote', { poll, option })

export interface SiteProfile { id: number | null; nick: string | null; tenure: number; mod?: boolean; owner?: boolean; rank?: 'moder' | 'helper' | 'tester'; cape: string; supporter: boolean; credits: boolean; creditsEligible: boolean; avatar: number; nickColor: string; frame: string; cover: number; gif: boolean }
const RANKS = ['moder', 'helper', 'tester'] as const
/** own profile; the owner flag and the rank come from the public card, as the site shows them */
export async function profile(): Promise<SiteProfile> {
  const p = await api<SiteProfile>('profile')
  if (!p.id) return p
  const u = await api<{ owner?: boolean; rank?: string }>(`user/${p.id}`).catch(() => undefined)
  const rank = RANKS.find((r) => r === u?.rank)
  return { ...p, owner: !!u?.owner, ...(rank ? { rank } : {}) }
}
/** supporters' forum look, the same choice as in the site's cabinet */
export const setLook = (look: { nickColor?: string; frame?: string }) => api<SiteProfile>('profile/cosmetics', look)
/** the cape chosen in the launcher goes to the forum profile too (needs a forum nickname) */
export async function setCape(cape: string): Promise<void> {
  const p = await profile()
  if (p.nick) await api('profile/cosmetics', { cape })
}
/* ---------- other players, editing the own profile, the forum ---------- */
/** players by nickname: the site's search, with the own friends (and requests) matched here too, friends first */
export async function findUsers(q: string): Promise<{ users: ForumAuthor[] }> {
  const term = q.trim().toLowerCase()
  const [found, fr] = await Promise.all([
    api<{ users: ForumAuthor[] }>(`find?q=${encodeURIComponent(q)}`).then((r) => r.users, () => [] as ForumAuthor[]),
    signedIn() ? api<FriendsView>('friends').catch(() => undefined) : Promise.resolve(undefined)
  ])
  const mine = [...(fr?.friends ?? []), ...(fr?.incoming ?? []), ...(fr?.outgoing ?? [])]
    .filter((f) => f.nick && f.nick.toLowerCase().includes(term))
    .map((f): ForumAuthor => ({ id: f.id, nick: f.nick, avatar: f.avatar, frame: f.frame, color: f.color }))
  const seen = new Set<number>()
  return { users: [...mine, ...found].filter((u) => !seen.has(u.id) && !!seen.add(u.id)).slice(0, 8) }
}
export const user = (id: number) => api<PublicUser>(`user/${id}`)
export const ownFull = () => api<OwnProfile>('profile')
export const saveProfile = (p: { nick: string; about: string; hobbies: string[]; mc: string }) => api<OwnProfile>('profile', p)
export const setPicture = (kind: 'avatar' | 'cover', image: string) => api<OwnProfile>(`profile/${kind}`, { image })
export const removePicture = (kind: 'avatar' | 'cover') => api<OwnProfile>(`profile/${kind}/remove`, {})
export const forumHome = () => api<{ sections: ForumSection[]; me: OwnProfile | null; recent: { post: number; topic: number; title: string; at: number; by: ForumAuthor }[] }>('forum')
export const forumSection = (id: string, page: number) => api<{ section: string; page: number; pages: number; topics: ForumTopic[] }>(`forum/s/${id}?page=${page}`)
export const forumTopic = (id: number, page: number | 'last') => api<ForumTopicView>(`forum/t/${id}?page=${page}`)
export const forumNew = (section: string, title: string, body: string) => api<{ id: number }>('forum/new', { section, title, body })
export const forumReply = (topic: number, body: string) => api<unknown>('forum/reply', { topic, body })

/** Signs in to the site with a licensed Minecraft account: the site checks the token with Mojang and does not keep it. */
export async function msLogin(mcToken: string): Promise<SiteAccount> {
  const r = await api<{ token: string; email: string }>('mslogin', { token: mcToken }, false)
  keep(r.token, r.email)
  return refresh()
}
export const credits = () => api<{ people: { id: number; nick: string; avatar: number; months: number; role?: 'owner' | 'admin' | 'life' | 'year' }[] }>('credits', undefined, false)
