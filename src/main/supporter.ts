import { createPublicKey, verify } from 'node:crypto'
import { app } from 'electron'
import { existsSync } from 'node:fs'
import { copyFile, readFile, rm, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { SUPPORTER_THEMES, isThemeId, themeOpen } from '../shared/themes'
import { codeState, parseCode, type SupporterState } from '../shared/supporter'
import { getJson } from './net'
import { getSettings, readStore, setSettings, writeJson } from './store'

/*
 * Supporter codes are bought from the developer and checked here with the public key only: the private key that signs
 * them never ships with the launcher. Codes the developer revokes are listed on the website and fetched once a day.
 */

const PUBLIC_KEY = 'qyvCOfbBDVLgWX/mAI37IXFTVmOOfWjL64ioCT3ztsM='
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex')
const publicKey = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(PUBLIC_KEY, 'base64')]), format: 'der', type: 'spki' })

const REVOKED_URL = 'https://applelauncher.site/revoked-codes.json'
const REVOKED_FILE = 'revoked-codes.json'
const DAY = 86_400_000

let revoked = new Set<string>(readStore<{ ids?: string[] }>(REVOKED_FILE, {}).ids ?? [])
let revokedAt = readStore<{ at?: number }>(REVOKED_FILE, {}).at ?? 0

/** Re-reads the list of revoked codes from the website at most once a day. Offline the saved list is kept. */
export async function refreshRevoked(force = false): Promise<void> {
  if (!force && Date.now() - revokedAt < DAY) return
  try {
    const r = await getJson<{ revoked?: unknown }>(REVOKED_URL)
    const ids = Array.isArray(r.revoked) ? r.revoked.filter((x): x is string => typeof x === 'string' && /^[0-9a-f]{16}$/.test(x)) : []
    revoked = new Set(ids)
    revokedAt = Date.now()
    writeJson(REVOKED_FILE, { at: revokedAt, ids })
  } catch {
    // no file yet or no internet: nothing is revoked beyond what was saved before
  }
}

export function checkCode(code: string): SupporterState {
  const p = parseCode(code)
  let ok = false
  try {
    ok = !!p && verify(null, p.payload, publicKey, p.signature)
  } catch {
    ok = false
  }
  return codeState(p, ok, revoked)
}

export function status(): SupporterState {
  const code = getSettings().supporterCode
  return code ? checkCode(code) : { active: false, reason: 'none' }
}

export const isSupporter = () => status().active
export const currentCode = () => getSettings().supporterCode

/** Throws a readable reason when the code is not valid here (bad signature, expired, revoked). */
export function checkCodeOrThrow(code: string): SupporterState {
  const s = checkCode(code)
  if (!s.active) {
    throw new Error(
      s.reason === 'expired' ? 'Срок этого кода уже закончился' : s.reason === 'revoked' ? 'Этот код отозван. Напишите в поддержку' : 'Код не подходит. Проверьте, что он скопирован целиком'
    )
  }
  return s
}

export async function activate(code: string): Promise<SupporterState> {
  await refreshRevoked(true)
  const s = checkCodeOrThrow(code)
  setSettings({ supporterCode: code.replace(/\s+/g, '') })
  return s
}

/** Removes the code; supporter-only choices fall back to the free ones. */
export function removeCode(): void {
  setSettings({ supporterCode: '', betaUpdates: false, heroStyle: 'classic', cape: '', ...(SUPPORTER_THEMES.has(getSettings().theme) ? { theme: 'dark' } : {}) })
}

/** The theme the window really uses: a supporter theme falls back to dark when the code ended. */
export function effectiveTheme(): string {
  const t = getSettings().theme
  return (SUPPORTER_THEMES.has(t) && !isSupporter()) || !themeOpen(t) ? 'dark' : isThemeId(t) ? t : 'dark'
}

/* ---------- own picture on the home screen ---------- */

const HERO_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const MAX_HERO = 12 * 1024 * 1024

export async function setHeroImage(file: string): Promise<void> {
  if (!isSupporter()) throw new Error('Своя картинка доступна поддерживающим')
  const ext = extname(file).toLowerCase()
  if (!HERO_TYPES[ext]) throw new Error('Подойдёт картинка PNG, JPG или WebP')
  if ((await stat(file)).size > MAX_HERO) throw new Error('Картинка больше 12 МБ')
  const old = getSettings().heroImage
  const name = `hero-custom${ext}`
  await copyFile(file, join(app.getPath('userData'), name))
  if (old && old !== name) await rm(join(app.getPath('userData'), old), { force: true })
  setSettings({ heroImage: name, heroStyle: 'custom' })
}

/** The saved picture as a data URL (the window has no access to local files). */
export async function heroImage(): Promise<string | undefined> {
  const name = getSettings().heroImage
  if (!name || !/^hero-custom\.(png|jpe?g|webp)$/.test(name)) return undefined
  const path = join(app.getPath('userData'), name)
  if (!existsSync(path)) return undefined
  return `data:${HERO_TYPES[extname(name)]};base64,${(await readFile(path)).toString('base64')}`
}
