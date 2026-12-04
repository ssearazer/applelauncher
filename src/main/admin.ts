import { safeStorage } from 'electron'
import { readStore, writeJson } from './store'

/*
 * Admin panel of the developer. It talks to the AppleLauncher Telegram bot on Cloudflare over HTTPS. The panel shows only
 * where a session exists: signing in starts from Settings → Telegram and is confirmed by the admin in Telegram
 * («Разрешить»), so nobody else can open it. The session token is kept encrypted by the system (safeStorage).
 */

const BASE = 'https://applelauncher-bot.jjwjwjdx-c92.workers.dev'
const FILE = 'admin-session.json'

let token: string | undefined = (() => {
  const s = readStore<{ token?: string }>(FILE, {}).token
  try {
    return s && safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(s, 'base64')) : undefined
  } catch {
    return undefined
  }
})()

const saveToken = (t: string | undefined) => {
  token = t
  writeJson(FILE, t ? { token: safeStorage.encryptString(t).toString('base64') } : {})
}

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown, timeout = 15_000): Promise<T> {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout)
  })
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  if (r.status === 401) saveToken(undefined)
  if (!r.ok) throw new Error(j.error ?? `Бот ответил ${r.status}`)
  return j as T
}

export interface AdminStatus {
  /** this launcher holds a valid admin session */
  available: boolean
  signedIn: boolean
  bot?: string
}

export async function status(): Promise<AdminStatus> {
  // no session: no request at all, so ordinary users never talk to the admin API
  if (!token) return { available: false, signedIn: false }
  try {
    const p = await request<{ app?: string; bot?: string }>('GET', '/ping', undefined, 5000)
    await request('GET', '/overview', undefined, 8000)
    return { available: true, signedIn: true, bot: p.bot }
  } catch {
    // offline: keep the panel while the token is saved; a 401 has already removed it
    return { available: !!token, signedIn: !!token }
  }
}

/**
 * Asks the bot for a session. The launcher shows the returned code; in Telegram the admin must pick the same code among
 * four, so a sign-in someone else started cannot be approved by mistake.
 */
export async function loginStart(): Promise<{ request: string; code: string }> {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Шифрование ОС недоступно: сессию нельзя сохранить безопасно')
  const r = await request<{ request: string; code?: string }>('POST', '/login')
  if (!r.code) throw new Error('Сервер бота устарел: обновите его')
  return { request: r.request, code: r.code }
}

/** Waits up to five minutes for the admin's answer in Telegram. */
export async function loginWait(id: string): Promise<void> {
  const until = Date.now() + 5 * 60_000
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 2000))
    const r = await request<{ status: string; token?: string }>('GET', `/login/${id}`)
    if (r.status === 'approved' && r.token) return saveToken(r.token)
    if (r.status === 'denied') throw new Error('Вход отклонён в Telegram')
    if (r.status === 'expired') break
  }
  throw new Error('Вход не подтверждён в Telegram за 5 минут')
}

export async function logout(): Promise<void> {
  await request('POST', '/logout').catch(() => undefined)
  saveToken(undefined)
}

export const get = (path: string) => request<unknown>('GET', path)
export const post = (action: string, body: Record<string, unknown>) => request<unknown>('POST', `/${action}`, body, 60_000)
