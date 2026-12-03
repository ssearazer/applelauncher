// Shareable modpack description: the `.applepack` file and the "share code" are the same data.
// Pure module (Node built-ins only, no Electron or DOM), so tests can run it in plain Node.
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { LOADERS, PACK_ICONS, type Loader, type PackIcon } from './types.ts'
import { cleanText } from './pure.ts'

export const SHARE_FORMAT = 'applepack'
export const SHARE_VERSION = 1
export const SHARE_PREFIX = 'APPLE1-'
export const SHARE_EXT = 'applepack'
/** a code or file bigger than this is not a pack: refused before any parsing */
export const MAX_SHARE_BYTES = 4 * 1024 * 1024
export const MAX_SHARE_MODS = 5000

export interface SharedMod {
  source: 'modrinth' | 'curseforge'
  projectId: string
  /** exact version/file, so a friend gets the very same build of the mod */
  versionId: string
  title: string
}

export interface SharedPack {
  format: typeof SHARE_FORMAT
  version: number
  name: string
  minecraft: string
  loader: Loader
  loaderVersion?: string
  icon?: PackIcon
  mods: SharedMod[]
}

const ID = /^[\w-]{1,64}$/
const MC = /^[\w.\- ]{1,64}$/
const LOADER_VERSION = /^[\w.+\-]{1,64}$/

/** What the launcher knows about one installed mod; only jars it could identify can be shared. */
export interface KnownMod {
  enabled: boolean
  title: string
  source?: 'modrinth' | 'curseforge'
  projectId?: string
  versionId?: string
}

export function buildSharedPack(
  inst: { name: string; minecraft: string; loader: Loader; loaderVersion?: string; icon?: PackIcon },
  mods: KnownMod[]
): { pack: SharedPack; skipped: string[] } {
  const skipped: string[] = []
  const out: SharedMod[] = []
  const seen = new Set<string>()
  for (const m of mods) {
    if (!m.enabled) continue // switched-off mods stay on this computer
    if (!m.source || !m.projectId || !m.versionId || !ID.test(m.projectId) || !ID.test(m.versionId)) {
      skipped.push(m.title)
      continue
    }
    const key = `${m.source}:${m.projectId}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ source: m.source, projectId: m.projectId, versionId: m.versionId, title: cleanText(m.title, 80) || m.projectId })
  }
  const pack: SharedPack = {
    format: SHARE_FORMAT,
    version: SHARE_VERSION,
    name: inst.name,
    minecraft: inst.minecraft,
    loader: inst.loader,
    ...(inst.loaderVersion ? { loaderVersion: inst.loaderVersion } : {}),
    ...(inst.icon ? { icon: inst.icon } : {}),
    mods: out
  }
  return { pack, skipped }
}

/** Validates untrusted data (a file or a pasted code) and returns a clean pack; throws a readable message otherwise. */
export function parseSharedPack(data: unknown): SharedPack {
  const d = data as Partial<Record<keyof SharedPack, unknown>> | null
  if (!d || typeof d !== 'object' || d.format !== SHARE_FORMAT) throw new Error('Это не сборка AppleLauncher')
  if (typeof d.version !== 'number' || d.version > SHARE_VERSION) throw new Error('Сборка создана более новой версией AppleLauncher. Обновите лаунчер')
  const name = cleanText(d.name, 64)
  if (!name) throw new Error('У сборки нет названия')
  if (typeof d.minecraft !== 'string' || !MC.test(d.minecraft)) throw new Error('В сборке неверная версия Minecraft')
  if (typeof d.loader !== 'string' || !(LOADERS as string[]).includes(d.loader)) throw new Error('В сборке неизвестный загрузчик')
  const loader = d.loader as Loader
  const loaderVersion = typeof d.loaderVersion === 'string' && LOADER_VERSION.test(d.loaderVersion) ? d.loaderVersion : undefined
  const icon = typeof d.icon === 'string' && (PACK_ICONS as readonly string[]).includes(d.icon) ? (d.icon as PackIcon) : undefined
  if (!Array.isArray(d.mods)) throw new Error('В сборке нет списка модов')
  if (d.mods.length > MAX_SHARE_MODS) throw new Error(`В сборке слишком много модов (больше ${MAX_SHARE_MODS})`)
  const seen = new Set<string>()
  const mods: SharedMod[] = []
  for (const raw of d.mods as unknown[]) {
    const m = raw as Partial<Record<keyof SharedMod, unknown>> | null
    if (!m || (m.source !== 'modrinth' && m.source !== 'curseforge')) throw new Error('В списке модов неизвестный источник')
    if (typeof m.projectId !== 'string' || !ID.test(m.projectId) || typeof m.versionId !== 'string' || !ID.test(m.versionId)) throw new Error('В списке модов неверный идентификатор')
    const key = `${m.source}:${m.projectId}`
    if (seen.has(key)) continue
    seen.add(key)
    mods.push({ source: m.source, projectId: m.projectId, versionId: m.versionId, title: cleanText(m.title, 80) || m.projectId })
  }
  if (loader === 'vanilla' && mods.length) throw new Error('У сборки без загрузчика не может быть модов')
  return { format: SHARE_FORMAT, version: SHARE_VERSION, name, minecraft: d.minecraft, loader, ...(loaderVersion ? { loaderVersion } : {}), ...(icon ? { icon } : {}), mods }
}

/** Contents of the `.applepack` file. */
export const serializePack = (p: SharedPack): string => JSON.stringify(p, null, 2)

export function parsePackFile(text: string): SharedPack {
  if (Buffer.byteLength(text) > MAX_SHARE_BYTES) throw new Error('Файл слишком большой для сборки')
  let json: unknown
  try {
    json = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    throw new Error('Файл повреждён: это не .applepack')
  }
  return parseSharedPack(json)
}

/** Share code: the pack compressed and written as one line of text that survives chats and mail. */
export function encodeShareCode(p: SharedPack): string {
  return SHARE_PREFIX + deflateRawSync(Buffer.from(JSON.stringify(p), 'utf8'), { level: 9 }).toString('base64url')
}

export function decodeShareCode(code: string): SharedPack {
  // chats wrap and pad long lines; quotes and spaces around the code are not part of it
  const text = code.replace(/[\s"'«»<>]/g, '')
  const at = text.indexOf(SHARE_PREFIX)
  if (at < 0) throw new Error('Это не код сборки AppleLauncher. Он начинается с APPLE1-')
  const body = text.slice(at + SHARE_PREFIX.length)
  if (!/^[A-Za-z0-9_-]+$/.test(body) || body.length > MAX_SHARE_BYTES) throw new Error('Код сборки повреждён: скопируйте его целиком')
  let json: string
  try {
    // the output cap stops a tiny "zip bomb" code from filling memory
    json = inflateRawSync(Buffer.from(body, 'base64url'), { maxOutputLength: MAX_SHARE_BYTES }).toString('utf8')
  } catch {
    throw new Error('Код сборки повреждён: скопируйте его целиком')
  }
  try {
    return parseSharedPack(JSON.parse(json))
  } catch (e) {
    throw e instanceof SyntaxError ? new Error('Код сборки повреждён: скопируйте его целиком') : e
  }
}

/** Either a code or the text of a file, whatever the player pasted. */
export function parseShareInput(text: string): SharedPack {
  return text.trimStart().startsWith('{') ? parsePackFile(text) : decodeShareCode(text)
}
