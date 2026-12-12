import { app, clipboard, ClipboardItem, nativeImage, shell } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { GalleryItem, ScreenshotItem } from '../shared/types'
import * as chat from './chat'
import * as siteAccount from './site-account'
import { gameRoot, getInstance, getInstances, instanceDir, readStore, safeJoin, writeJson } from './store'
import { isSupporter } from './supporter'

const IMAGE = /\.(png|jpe?g)$/i
const MAX_BYTES = 30 * 1024 * 1024

const folder = (instanceId: string) => join(gameRoot(), 'instances', instanceId, 'screenshots')

/** The newest screenshots of every profile, newest first, each with a small preview. */
export async function listScreenshots(count: number): Promise<ScreenshotItem[]> {
  const found: { instanceId: string; file: string; time: number }[] = []
  for (const inst of getInstances()) {
    const dir = folder(inst.id)
    if (!existsSync(dir)) continue
    for (const file of await readdir(dir).catch(() => [] as string[])) {
      if (!IMAGE.test(file)) continue
      const st = await stat(join(dir, file)).catch(() => undefined)
      if (st?.isFile() && st.size <= MAX_BYTES) found.push({ instanceId: inst.id, file, time: st.mtimeMs })
    }
  }
  found.sort((a, b) => b.time - a.time)
  const out: ScreenshotItem[] = []
  for (const f of found) {
    if (out.length >= count) break
    const img = nativeImage.createFromPath(join(folder(f.instanceId), f.file))
    if (img.isEmpty()) continue
    const thumb = img.resize({ width: 360, quality: 'good' }).toJPEG(72)
    out.push({ ...f, thumb: `data:image/jpeg;base64,${thumb.toString('base64')}` })
  }
  return out
}

/** Full path of one screenshot, checked to be an image inside the profile's screenshots folder. */
export function screenshotPath(instanceId: string, file: string): string {
  getInstance(instanceId)
  if (!IMAGE.test(file)) throw new Error('Это не скриншот')
  return safeJoin(folder(instanceId), file)
}

/** The screenshots folder of a profile, created when the game has not made it yet. */
export async function screenshotsDir(instanceId: string): Promise<string> {
  getInstance(instanceId)
  const dir = join(instanceDir(instanceId), 'screenshots')
  await mkdir(dir, { recursive: true })
  return dir
}

/* ---------- gallery: every screenshot, tags and search, sending to Telegram (supporters) ---------- */

const TAGS_FILE = 'screenshot-tags.json'
let tags: Record<string, string[]> = readStore<Record<string, string[]>>(TAGS_FILE, {})
const key = (instanceId: string, file: string) => `${instanceId}/${file}`

/** All screenshots of all profiles, newest first; previews are loaded separately, page by page. */
export async function gallery(): Promise<GalleryItem[]> {
  const out: GalleryItem[] = []
  for (const inst of getInstances()) {
    const dir = folder(inst.id)
    if (!existsSync(dir)) continue
    for (const file of await readdir(dir).catch(() => [] as string[])) {
      if (!IMAGE.test(file)) continue
      const st = await stat(join(dir, file)).catch(() => undefined)
      if (st?.isFile() && st.size <= MAX_BYTES) out.push({ instanceId: inst.id, instance: inst.name, file, time: st.mtimeMs, size: st.size, tags: tags[key(inst.id, file)] ?? [] })
    }
  }
  return out.sort((a, b) => b.time - a.time)
}

/** A 360-px preview, kept in the data folder so the gallery opens fast the next time. */
export async function thumb(instanceId: string, file: string): Promise<string> {
  const path = screenshotPath(instanceId, file)
  const st = await stat(path)
  const dir = join(app.getPath('userData'), 'thumbs')
  const cached = join(dir, createHash('sha1').update(`${key(instanceId, file)}:${st.mtimeMs}`).digest('hex') + '.jpg')
  if (existsSync(cached)) return `data:image/jpeg;base64,${(await readFile(cached)).toString('base64')}`
  const img = nativeImage.createFromPath(path)
  if (img.isEmpty()) throw new Error('Не удалось открыть скриншот')
  const jpg = img.resize({ width: 360, quality: 'good' }).toJPEG(75)
  await mkdir(dir, { recursive: true })
  await writeFile(cached, jpg)
  return `data:image/jpeg;base64,${jpg.toString('base64')}`
}

/** The full picture for the viewer. */
export async function full(instanceId: string, file: string): Promise<string> {
  const path = screenshotPath(instanceId, file)
  const type = /\.png$/i.test(file) ? 'image/png' : 'image/jpeg'
  return `data:${type};base64,${(await readFile(path)).toString('base64')}`
}

/** Puts the picture itself (not its path) on the clipboard, so it pastes into chats and editors. */
export function copyImage(instanceId: string, file: string): boolean {
  const img = nativeImage.createFromPath(screenshotPath(instanceId, file))
  if (img.isEmpty()) throw new Error('Не удалось прочитать скриншот')
  // Electron 45 dropped clipboard.writeImage; PNG through ClipboardItem pastes everywhere, JPEG screenshots included
  clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(img.toPNG())], { type: 'image/png' }) })])
  return true
}

/** Sends the screenshot to one of the player's chats as a picture, with an optional caption. */
export async function sendToChat(instanceId: string, file: string, chatId: number, text: string) {
  const path = screenshotPath(instanceId, file)
  const bytes = await readFile(path)
  const { width, height } = nativeImage.createFromPath(path).getSize()
  return chat.upload({ chat: chatId, kind: 'image', name: file, mime: /\.png$/i.test(file) ? 'image/png' : 'image/jpeg', w: width, h: height, text: text.trim() || undefined }, new Uint8Array(bytes))
}

export function setTags(instanceId: string, file: string, list: string[]): string[] {
  if (!isSupporter()) throw new Error('Теги доступны поддерживающим проект')
  screenshotPath(instanceId, file)
  const clean = [...new Set(list.map((t) => t.trim().toLowerCase().slice(0, 24)).filter(Boolean))].slice(0, 12)
  if (clean.length) tags[key(instanceId, file)] = clean
  else delete tags[key(instanceId, file)]
  writeJson(TAGS_FILE, tags)
  return clean
}

/** Moves the file to the recycle bin, so a wrong click can be undone there. */
export async function remove(instanceId: string, file: string): Promise<void> {
  await shell.trashItem(screenshotPath(instanceId, file))
  delete tags[key(instanceId, file)]
  writeJson(TAGS_FILE, tags)
}

/** Sends the picture to the player's own Telegram through @applelauncherbot (account with Telegram linked, supporters). */
export async function sendToTelegram(instanceId: string, file: string, caption: string): Promise<void> {
  if (!isSupporter()) throw new Error('Отправка в Telegram доступна поддерживающим проект')
  if (!siteAccount.signedIn()) throw new Error('Войдите в аккаунт в Настройки → Аккаунт')
  let img = nativeImage.createFromPath(screenshotPath(instanceId, file))
  if (img.isEmpty()) throw new Error('Не удалось открыть скриншот')
  // Telegram photos: under ~3 MB; big screens are scaled down to 2560 px first
  if (img.getSize().width > 2560) img = img.resize({ width: 2560, quality: 'best' })
  let jpg = img.toJPEG(88)
  for (let q = 80; jpg.length > 3_000_000 && q >= 50; q -= 10) jpg = img.toJPEG(q)
  if (jpg.length > 3_000_000) jpg = img.resize({ width: 1920, quality: 'best' }).toJPEG(80)
  try {
    await siteAccount.api('shot', { image: jpg.toString('base64'), caption: caption.slice(0, 900) })
  } catch (e) {
    const m = e instanceof Error ? e.message : ''
    throw new Error(/no_tg|Ошибка 400/.test(m) ? 'Привяжите Telegram в кабинете на сайте' : m)
  }
}
