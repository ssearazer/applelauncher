import { app, dialog, net, protocol, type BrowserWindow } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ChatPage, ChatEntry, ChatKind, ChatMessage } from '../shared/types'
import * as siteAccount from './site-account'

/*
 * Chats with friends and groups (applelauncher.site, /api/acc/chat/*). Attachments are fetched by this process with the
 * account's token and kept in a cache folder; the page shows them through the alchat:// scheme, so it never holds the token.
 */

export const FILE_MAX = 20 * 1024 * 1024
const CACHE_MAX = 600 * 1024 * 1024
const cacheDir = () => join(app.getPath('userData'), 'chat-files')

/* ---------- new messages: a notice for each chat that got new ones, and the unread count for the sidebar ---------- */

const lastUnread = new Map<number, number>() // chat → unread count at the last check
let onChats: ((fresh: ChatEntry[], unread: number) => void) | undefined
let timer: NodeJS.Timeout | undefined
const total = () => [...lastUnread.values()].reduce((a, b) => a + b, 0)
let seen = '' // what the last check saw: the page is told only about real changes, or its reload would come back here forever
function noteChats(chats: ChatEntry[]) {
  const fresh = chats.filter((c) => c.unread > (lastUnread.get(c.id) ?? 0))
  lastUnread.clear()
  for (const c of chats) if (c.unread) lastUnread.set(c.id, c.unread)
  const now = chats.map((c) => `${c.id}:${c.at}:${c.unread}:${c.title}:${c.members.length}`).join(',')
  if (now === seen && !fresh.length) return
  seen = now
  onChats?.(fresh, total())
}
/** checks the chats now and every 20 s while signed in */
export function watch(cb: (fresh: ChatEntry[], unread: number) => void): void {
  onChats = cb
  const check = () => (siteAccount.signedIn() ? void list().catch(() => undefined) : ((seen = ''), cb([], 0)))
  check()
  timer ??= setInterval(check, 20_000)
}

export async function list(): Promise<ChatEntry[]> {
  const chats = (await siteAccount.api<{ chats: ChatEntry[] }>('chat/list')).chats
  noteChats(chats)
  return chats
}
export const open = (friend: number) => siteAccount.api<ChatEntry>('chat/open', { friend })
export const group = (title: string, members: number[]) => siteAccount.api<ChatEntry>('chat/group', { title, members })
export const edit = (chat: number, change: { title?: string; add?: number[]; remove?: number[] }) => siteAccount.api<ChatEntry>('chat/edit', { chat, ...change })
export const leave = (chat: number) => siteAccount.api<{ ok: true }>('chat/leave', { chat })
/** the newest messages (or older ones before `before`); `ver` is what the page has, so an unchanged chat answers `same` */
export async function messages(chat: number, ver?: number, before?: number) {
  const r = await siteAccount.api<ChatPage>('chat/msgs', { chat, ver, before })
  // reading a chat clears its unread count at once
  if (lastUnread.delete(chat)) {
    seen = ''
    onChats?.([], total())
  }
  return r
}
export const send = (chat: number, text: string, reply?: number) => siteAccount.api<ChatMessage>('chat/send', { chat, text, ...(reply ? { reply } : {}) })
export const editMsg = (chat: number, msg: number, text: string) => siteAccount.api<ChatMessage>('chat/msg-edit', { chat, msg, text })
export const pin = (chat: number, msg: number) => siteAccount.api<{ seen: number; pinned: ChatMessage | null }>('chat/pin', { chat, msg })
export const poll = (chat: number, question: string, options: string[], multi: boolean) => siteAccount.api<ChatMessage>('chat/poll', { chat, question, options, multi })
export const ask = (chat: number) => siteAccount.api<ChatMessage>('chat/ask', { chat })
export const vote = (msg: number, options: number[]) => siteAccount.api<ChatMessage>('chat/vote', { msg, options })
export const remove = (msg: number) => siteAccount.api<{ ok: true }>('chat/delete', { msg })

export interface UploadInfo { chat: number; kind: ChatKind; name: string; mime: string; dur?: number; w?: number; h?: number; text?: string }
/** Sends an attachment. The kind is checked again on the server; the bytes come from the page (picked, dropped or recorded). */
export async function upload(info: UploadInfo, bytes: Uint8Array): Promise<ChatMessage> {
  if (!bytes.byteLength) throw new Error('Файл пустой')
  if (bytes.byteLength > FILE_MAX) throw new Error('Файл больше 20 МБ')
  const q = new URLSearchParams({ chat: String(info.chat), kind: info.kind, name: info.name.slice(0, 120), mime: info.mime || 'application/octet-stream' })
  for (const k of ['dur', 'w', 'h'] as const) if (info[k]) q.set(k, String(Math.round(info[k]!)))
  if (info.text) q.set('text', info.text.slice(0, 1000))
  const r = await siteAccount.apiRaw(`chat/upload?${q}`, { method: 'POST', body: bytes })
  const m = (await r.json()) as ChatMessage
  // what was just sent is already here: put it in the cache so it shows at once
  await saveToCache(m, bytes).catch(() => undefined)
  return m
}

/* ---------- the cache and the alchat:// scheme ---------- */

const cacheName = (m: { id: number; file?: { name: string } }) => `${m.id}${(extname(m.file?.name ?? '').toLowerCase().match(/^\.[a-z0-9]{1,8}$/) ?? [''])[0]}`
async function saveToCache(m: ChatMessage, bytes: Uint8Array) {
  if (!m.file) return
  await mkdir(cacheDir(), { recursive: true })
  await writeFile(join(cacheDir(), cacheName(m)), bytes)
}
const known = new Map<number, string>() // message id → cached file name
const pending = new Map<number, Promise<string>>()

async function cached(id: number): Promise<string> {
  const have = known.get(id)
  if (have && existsSync(join(cacheDir(), have))) return join(cacheDir(), have)
  let p = pending.get(id)
  if (!p) {
    p = (async () => {
      await mkdir(cacheDir(), { recursive: true })
      const hit = (await readdir(cacheDir())).find((f) => f === String(id) || f.startsWith(`${id}.`))
      if (hit) return hit
      const r = await siteAccount.apiRaw(`chat/file?id=${id}`)
      const name = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get('content-disposition') ?? '')?.[1]
      const file = cacheName({ id, file: { name: name ? decodeURIComponent(name) : '' } })
      const tmp = join(cacheDir(), `${file}.part`)
      await writeFile(tmp, new Uint8Array(await r.arrayBuffer()))
      await rename(tmp, join(cacheDir(), file))
      return file
    })().finally(() => pending.delete(id))
    pending.set(id, p)
  }
  const file = await p
  known.set(id, file)
  return join(cacheDir(), file)
}

/** before the app is ready: alchat:// may be fetched and streamed like a web address (video and audio seeking) */
export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'alchat', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])
}
/** alchat://file/<message id> → the attachment, downloaded once and then read from the cache */
export function serveScheme(): void {
  protocol.handle('alchat', async (req) => {
    const m = /^alchat:\/\/file\/(\d{1,12})\/?$/.exec(req.url)
    if (!m) return new Response('not found', { status: 404 })
    try {
      // the file handler answers Range requests, so long videos can be scrubbed
      return await net.fetch(pathToFileURL(await cached(Number(m[1]))).toString(), { headers: req.headers })
    } catch {
      return new Response('not found', { status: 404 })
    }
  })
}

/** Saves an attachment where the player chooses. */
export async function saveAs(win: BrowserWindow | undefined, id: number, name: string): Promise<boolean> {
  const path = await cached(id)
  const opts = { defaultPath: join(app.getPath('downloads'), name.replace(/[\\/:*?"<>|]/g, '_') || 'file') }
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (r.canceled || !r.filePath) return false
  await writeFile(r.filePath, await readFile(path))
  return true
}

/** Keeps the cache under its size: the files used longest ago go first. */
export async function trimCache(): Promise<void> {
  if (!existsSync(cacheDir())) return
  const files = await Promise.all((await readdir(cacheDir())).map(async (f) => ({ f, s: await stat(join(cacheDir(), f)) })))
  let total = files.reduce((n, x) => n + x.s.size, 0)
  for (const x of files.sort((a, b) => a.s.atimeMs - b.s.atimeMs)) {
    if (total <= CACHE_MAX && !x.f.endsWith('.part')) continue
    await rm(join(cacheDir(), x.f), { force: true })
    total -= x.s.size
  }
}

/* ---------- "everyone join": the pack and the server in one group message ---------- */

/** Sends the pack the player is in and the server they are on; members join with one button. */
export async function invite(chatId: number, packText: string, server: string): Promise<ChatMessage> {
  return upload({ chat: chatId, kind: 'invite', name: 'pack.applepack', mime: 'application/x-applepack', text: server }, new TextEncoder().encode(packText))
}

/** The .applepack text of an invite message (downloaded once, then read from the cache). */
export async function inviteText(msgId: number): Promise<string> {
  const { readFile } = await import('node:fs/promises')
  const file = await cached(msgId)
  const buf = await readFile(file)
  if (buf.byteLength > 4 * 1024 * 1024) throw new Error('Приглашение повреждено')
  return buf.toString('utf8')
}
