// 2.1 "Your launcher lives on": a launcher made in the builder can be published on applelauncher.site.
// The author gets a page (applelauncher.site/l/<id>), a place in the catalog if they want it, and numbers: how many
// people start it. Every change the author publishes (design, pack, server, texts) reaches the players' launchers
// by itself on their next start; a new program file is offered as a download on the page.
import { app } from 'electron'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, open, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { normalizeBrand, type Brand } from '../shared/brand'
import * as siteAccount from './site-account'

export interface HubStats { today: number; week: number; month: number; versions: { rev: number; n: number }[]; days: { day: string; n: number }[] }
export interface HubLauncher {
  slug: string
  name: string
  about: string
  base: string
  accent: string
  rev: number
  fileRev: number
  file: { size: number; name: string } | null
  listed: boolean
  downloads: number
  created: number
  updated: number
  features: string[]
  server: string | null
  minecraft: string | null
  author: { id: number; nick: string | null; supporter?: boolean }
  links?: { kind: string; label: string; url: string }[]
  bot?: string | null
  mine?: boolean
  /** a co-author's launcher */
  team?: boolean
  hidden?: boolean
  stats?: HubStats
  manage?: HubManage
}
export interface HubNews { id: number; text: string; at: number }
export interface HubManage {
  notice: { id: number; text: string } | null
  beta: { code: string | null; rev: number }
  revs: { rev: number; created: number; note: string }[]
  news: HubNews[]
  team: { id: number; nick: string }[]
  bot: { username: string; subs: number } | null
}
export interface HubPage { items: HubLauncher[]; total: number; page: number; pages: number }

export const pageUrl = (slug: string) => `${siteAccount.SITE}/l/${slug}`

/* ---------- for the author (AppleLauncher) ---------- */

export const mine = () => siteAccount.api<{ items: HubLauncher[] }>('launchers/mine')
export const remove = (slug: string) => siteAccount.api<{ ok: true }>('launchers/remove', { s: slug })
export function catalog(q: { q?: string; sort?: 'popular' | 'new'; page?: number }) {
  const p = new URLSearchParams()
  if (q.q) p.set('q', q.q)
  if (q.sort) p.set('sort', q.sort)
  if (q.page) p.set('page', String(q.page))
  const s = p.toString()
  return siteAccount.api<HubPage>(`launchers${s ? `?${s}` : ''}`, undefined, true)
}

export interface PublishInput { brand: unknown; icon?: string; about: string; listed: boolean; zip?: string; beta?: boolean }

type Managed = HubLauncher & { manage: HubManage }
export const news = (s: string, text: string, bot: boolean) => siteAccount.api<Managed>('launchers/news', { s, text, bot })
export const newsRemove = (s: string, id: number) => siteAccount.api<Managed>('launchers/news/remove', { s, id })
export const notice = (s: string, text: string, bot: boolean) => siteAccount.api<Managed>('launchers/notice', { s, text, bot })
export const rollback = (s: string, rev: number) => siteAccount.api<Managed>('launchers/rollback', { s, rev })
export const promote = (s: string) => siteAccount.api<Managed>('launchers/promote', { s })
export const team = (s: string, nick: string, remove: boolean) => siteAccount.api<Managed>('launchers/team', { s, nick, remove })
export const bot = (s: string, token: string) => siteAccount.api<Managed>('launchers/bot', { s, token })
export const botRemove = (s: string) => siteAccount.api<Managed>('launchers/bot/remove', { s })
/** the newest settings, to open a published launcher in the builder (another computer, a co-author) */
export async function source(s: string): Promise<{ brand: Brand; icon?: string; about: string; listed: boolean }> {
  const r = await siteAccount.api<{ brand: unknown; icon?: string; about: string; listed: boolean }>(`launchers/source?s=${s}`)
  return { ...r, brand: normalizeBrand(r.brand) }
}

/**
 * Publishes the launcher's settings as a new revision (players get it on their next start) and, when a built zip is
 * given, uploads the program in parts. Signing in on the site is needed: the launcher belongs to that account.
 */
export async function publish(input: PublishInput, onProgress: (p: number, detail?: string) => void): Promise<HubLauncher> {
  if (!siteAccount.signedIn()) throw new Error('Войдите в аккаунт applelauncher.site (раздел «Аккаунт»), чтобы выложить лаунчер')
  const brand = normalizeBrand(input.brand)
  if (!brand.id) throw new Error('Сначала придумайте название лаунчера')
  onProgress(0.03, 'Настройки лаунчера')
  let r = await siteAccount.api<HubLauncher>('launchers/publish', { brand, icon: input.icon, about: input.about.slice(0, 1500), listed: input.listed, beta: !!input.beta })
  // testers get settings only; the program file is for everyone
  if (!input.zip || input.beta) return (onProgress(1), r)
  const size = (await stat(input.zip)).size
  const up = await siteAccount.api<{ upload: string; part: number }>('launchers/upstart', { s: brand.id, size })
  const fh = await open(input.zip, 'r')
  try {
    for (let n = 1, off = 0; off < size; n++, off += up.part) {
      const buf = Buffer.alloc(Math.min(up.part, size - off))
      await fh.read(buf, 0, buf.length, off)
      onProgress(0.05 + (0.9 * off) / size, `Загрузка программы: ${Math.round(off / 1048576)} из ${Math.round(size / 1048576)} МБ`)
      const res = await siteAccount.apiRaw(`launchers/part?s=${brand.id}&upload=${up.upload}&n=${n}`, { method: 'POST', body: buf }, 900_000)
      await res.arrayBuffer()
    }
  } finally {
    await fh.close()
  }
  r = await siteAccount.api<HubLauncher>('launchers/updone', { s: brand.id, upload: up.upload, name: basename(input.zip) })
  onProgress(1)
  return r
}

/* ---------- inside a made launcher ---------- */

// what the author published last, kept next to the launcher's data; brand.ts reads it before the window opens (same file name)
const updateFile = (id: string) => join(app.getPath('appData'), id, 'brand-update.json')
interface Saved { rev: number; fileRev?: number; brand?: Brand; beta?: string; noticeSeen?: number; news?: HubNews[] }

async function readSaved(id: string): Promise<Saved> {
  try {
    return JSON.parse(await readFile(updateFile(id), 'utf8')) as Saved
  } catch {
    return { rev: 0 }
  }
}

/** A random id for this install, so a player counts once a day; it says nothing about who they are. */
async function installId(): Promise<string> {
  const f = join(app.getPath('userData'), 'install-id')
  try {
    const v = (await readFile(f, 'utf8')).trim()
    if (/^[a-f0-9]{32}$/.test(v)) return v
  } catch {
    /* first start */
  }
  const v = randomBytes(16).toString('hex')
  await writeFile(f, v).catch(() => undefined)
  return v
}

export interface BrandCheck { updated: boolean; newProgram: boolean; page: string; news: HubNews[]; notice?: { id: number; text: string }; beta?: { code: string; ok: boolean } }

async function writeSaved(id: string, next: Saved): Promise<void> {
  await mkdir(join(app.getPath('appData'), id), { recursive: true })
  await writeFile(updateFile(id), JSON.stringify(next))
}
/** the player closed the author's message: it does not show again */
export async function noticeSeen(id: string, n: number): Promise<void> {
  await writeSaved(id, { ...(await readSaved(id)), noticeSeen: n })
}
/** A tester's code from the author: beta settings come while they are newer. Empty leaves the beta (back to everyone's). */
export async function setBeta(id: string, code: string): Promise<void> {
  const saved = await readSaved(id)
  await writeSaved(id, code ? { ...saved, beta: code } : { ...saved, beta: undefined, rev: 0 })
}

/**
 * On each start of a made launcher: counts the start and asks for newer settings. New settings are saved and
 * take effect on the next start; a new program file is only announced. Never throws: offline is normal.
 */
export async function checkBrand(built: Brand): Promise<BrandCheck | undefined> {
  if (!built.id) return undefined
  try {
    const saved = await readSaved(built.id)
    void installId().then((d) => siteAccount.api('launchers/ping', { s: built.id, d, rev: saved.rev }, false)).catch(() => undefined)
    const q = `launchers/cfg?s=${built.id}&rev=${saved.rev}${saved.beta ? `&beta=${saved.beta}` : ''}`
    const r = await siteAccount.api<{ gone?: boolean; rev?: number; fileRev?: number; brand?: unknown; news?: HubNews[]; notice?: { id: number; text: string } | null; tester?: boolean }>(q, undefined, false)
    if (r.gone || !r.rev) return undefined
    let updated = false
    const next: Saved = { ...saved }
    if (r.brand && r.rev > saved.rev) {
      const b = normalizeBrand(r.brand)
      if (b.id === built.id && b.base === built.base && b.name) {
        next.brand = b
        // the first answer only matches what was built; later ones are real changes
        updated = saved.rev > 0
      }
      next.rev = r.rev
    }
    // the first file revision seen is the one this player has; a bigger one later is a new program
    const newProgram = next.fileRev !== undefined && (r.fileRev ?? 0) > next.fileRev
    if (next.fileRev === undefined || newProgram) next.fileRev = r.fileRev ?? 0
    // news stay for the next start without internet
    next.news = (r.news ?? []).slice(0, 5)
    if (JSON.stringify(next) !== JSON.stringify(saved)) await writeSaved(built.id, next)
    const fresh = r.notice && r.notice.id !== saved.noticeSeen ? r.notice : undefined
    return { updated, newProgram, page: pageUrl(built.id), news: next.news, ...(fresh ? { notice: fresh } : {}), ...(saved.beta ? { beta: { code: saved.beta, ok: !!r.tester } } : {}) }
  } catch {
    const saved = await readSaved(built.id)
    return saved.news?.length ? { updated: false, newProgram: false, page: pageUrl(built.id), news: saved.news } : undefined
  }
}

export const hasSavedUpdate = (id: string) => existsSync(updateFile(id))
