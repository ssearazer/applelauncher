import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { BoostPlan, Instance, PackIssue, ModDetails, ModFile, ModrinthHit, ModSource, ModUpdate, ModUpdateResult, ModVersion, CatalogCategory, SearchFilters } from '../shared/types'
import { createSnapshot } from './snapshots'
import * as cf from './curseforge'
import type { MetaEntry, Resolved } from './curseforge'
import { download, fileHash, getJson, postJson } from './net'
import { getInstance, instanceDir, safeJoin, updateInstance } from './store'

export const MODRINTH = 'https://api.modrinth.com/v2'

export interface MrFile { url: string; filename: string; primary: boolean; size: number; hashes: { sha1: string; sha512: string } }
export interface MrVersion {
  id: string
  project_id: string
  name?: string
  version_number: string
  changelog?: string | null
  version_type?: 'release' | 'beta' | 'alpha'
  date_published?: string
  downloads?: number
  loaders: string[]
  game_versions: string[]
  files: MrFile[]
  dependencies: { project_id?: string; version_id?: string; dependency_type: string }[]
}
export interface MrProject { id: string; title: string; description: string; icon_url?: string; project_type?: string; slug?: string }

export const modsDir = (inst: Instance) => join(instanceDir(inst.id), 'mods')

/** The loader name Modrinth uses for an instance; Quilt can also load Fabric mods. */
export const loaderFacets = (inst: Pick<Instance, 'loader'>) => (inst.loader === 'quilt' ? ['quilt', 'fabric'] : [inst.loader])

const baseName = (f: string) => f.replace(/\.disabled$/, '')

/* ---------- what the launcher knows about installed files ---------- */

// Modrinth recognises files by hash. CurseForge has no such lookup, so every install is also written to a small
// file next to the mods; it remembers where a jar came from, which is what makes "change version" possible.
const metaPath = (inst: Instance) => join(instanceDir(inst.id), 'applelauncher-mods.json')
type MetaFile = Record<string, MetaEntry>

async function readMeta(inst: Instance): Promise<MetaFile> {
  try {
    return JSON.parse(await readFile(metaPath(inst), 'utf8')) as MetaFile
  } catch {
    return {}
  }
}
let metaQueue: Promise<unknown> = Promise.resolve()
/** Serialised, so two installs finishing together never overwrite each other's entry. */
function updateMeta(inst: Instance, change: (m: MetaFile) => void): Promise<void> {
  const run = metaQueue.then(async () => {
    const m = await readMeta(inst)
    change(m)
    await writeFile(metaPath(inst), JSON.stringify(m, null, 2))
  })
  metaQueue = run.catch(() => undefined)
  return run.catch(() => undefined)
}

const modrinthMeta = new Map<string, { version?: MrVersion; project?: MrProject }>()

interface Found { file: string; dir: string; entry?: MetaEntry; mr?: MrVersion }

async function identify(inst: Instance): Promise<Found[]> {
  const dir = modsDir(inst)
  if (!existsSync(dir)) return []
  const files = (await readdir(dir)).filter((f) => f.endsWith('.jar') || f.endsWith('.jar.disabled'))
  const hashes = new Map<string, string>()
  await Promise.all(files.map(async (f) => hashes.set(f, await fileHash(join(dir, f), 'sha1'))))

  const unknown = [...new Set([...hashes.values()].filter((h) => !modrinthMeta.has(h)))]
  if (unknown.length) {
    try {
      const versions = await postJson<Record<string, MrVersion>>(`${MODRINTH}/version_files`, { hashes: unknown, algorithm: 'sha1' })
      const ids = [...new Set(Object.values(versions).map((v) => v.project_id))]
      const projects = ids.length ? await getJson<MrProject[]>(`${MODRINTH}/projects?ids=${encodeURIComponent(JSON.stringify(ids))}`) : []
      for (const h of unknown) {
        const version = versions[h]
        modrinthMeta.set(h, { version, project: projects.find((p) => p.id === version?.project_id) })
      }
    } catch {
      // offline: show file names only, retry next time
    }
  }
  const side = await readMeta(inst)
  return files.map((file) => {
    const mr = modrinthMeta.get(hashes.get(file)!)
    const entry: MetaEntry | undefined = mr?.version
      ? { source: 'modrinth', projectId: mr.version.project_id, versionId: mr.version.id, version: mr.version.version_number, title: mr.project?.title ?? baseName(file).replace(/\.jar$/, ''), description: mr.project?.description, iconUrl: mr.project?.icon_url }
      : side[baseName(file)]
    return { file, dir, entry, mr: mr?.version }
  })
}

export async function listMods(instanceId: string): Promise<ModFile[]> {
  const inst = getInstance(instanceId)
  const found = await identify(inst)
  return Promise.all(
    found.map(async ({ file, dir, entry }) => ({
      file,
      enabled: file.endsWith('.jar'),
      size: (await stat(join(dir, file))).size,
      title: entry?.title ?? baseName(file).replace(/\.jar$/, ''),
      description: entry?.description,
      version: entry?.version,
      iconUrl: entry?.iconUrl ?? undefined,
      projectId: entry?.projectId,
      source: entry?.source,
      versionId: entry?.versionId
    }))
  )
}

function modPath(inst: Instance, file: string): string {
  if (basename(file) !== file) throw new Error('Недопустимое имя файла')
  const p = safeJoin(modsDir(inst), file)
  if (!existsSync(p)) throw new Error('Файл мода не найден')
  return p
}

export async function toggleMod(instanceId: string, file: string): Promise<void> {
  const inst = getInstance(instanceId)
  const p = modPath(inst, file)
  await rename(p, file.endsWith('.disabled') ? p.slice(0, -'.disabled'.length) : `${p}.disabled`)
}

export async function removeMod(instanceId: string, file: string): Promise<void> {
  const inst = getInstance(instanceId)
  await rm(modPath(inst, file))
  await updateMeta(inst, (m) => void delete m[baseName(file)])
}

/* ---------- search ---------- */

let mrCategories: Promise<{ name: string; project_type: string }[]> | undefined
/** Categories of the catalog the player searches in (Modrinth tags, or CurseForge's list). */
export async function categories(type: 'mod' | 'modpack', source: ModSource): Promise<CatalogCategory[]> {
  if (source === 'curseforge') return type === 'mod' ? cf.categories() : []
  mrCategories ??= getJson<{ name: string; project_type: string }[]>(`${MODRINTH}/tag/category`).catch((e) => {
    mrCategories = undefined
    throw e
  })
  // loader names are tags too, but the profile already fixes the loader
  const loaders = new Set(['fabric', 'forge', 'neoforge', 'quilt', 'liteloader', 'rift', 'modloader', 'bukkit', 'spigot', 'paper', 'purpur', 'folia', 'sponge', 'bungeecord', 'velocity', 'waterfall', 'datapack', 'minecraft'])
  return [...new Set((await mrCategories).filter((c) => c.project_type === type && !loaders.has(c.name)).map((c) => c.name))].map((id) => ({ id }))
}

const MR_INDEX = { relevance: 'relevance', downloads: 'downloads', updated: 'updated', newest: 'newest' } as const

export async function search(query: string, instanceId: string | undefined, type: 'mod' | 'modpack', offset = 0, compatibleOnly = true, source: ModSource = 'modrinth', filters: SearchFilters = {}): Promise<{ hits: ModrinthHit[]; total: number }> {
  const inst = instanceId ? getInstance(instanceId) : undefined
  if (source === 'curseforge') {
    if (type !== 'mod') throw new Error('Сборки доступны только из Modrinth')
    return cf.search(query, inst, offset, compatibleOnly, filters)
  }
  const facets: string[][] = [[`project_type:${type}`]]
  if (inst && compatibleOnly && type === 'mod' && inst.loader !== 'vanilla') {
    facets.push(loaderFacets(inst).map((l) => `categories:${l}`))
    facets.push([`versions:${inst.minecraft}`])
  }
  if (filters.category && /^[a-z0-9-]{1,40}$/.test(filters.category)) facets.push([`categories:${filters.category}`])
  if (type === 'mod' && filters.env) facets.push([`${filters.env}_side:required`, `${filters.env}_side:optional`])
  // "relevance" means nothing without a query: fall back to the most downloaded
  const index = filters.sort && (filters.sort !== 'relevance' || query) ? MR_INDEX[filters.sort] : query ? 'relevance' : 'downloads'
  const q = new URLSearchParams({ query, limit: '24', offset: String(offset), index, facets: JSON.stringify(facets) })
  const r = await getJson<{ hits: Omit<ModrinthHit, 'compatible'>[]; total_hits: number }>(`${MODRINTH}/search?${q}`)
  return {
    total: r.total_hits,
    hits: r.hits.map((h) => ({
      ...h,
      source: 'modrinth' as const,
      compatible: !inst || type === 'modpack' || (h.versions.includes(inst.minecraft) && loaderFacets(inst).some((l) => h.categories.includes(l)))
    }))
  }
}

export async function bestVersion(projectId: string, inst: Pick<Instance, 'loader' | 'minecraft'>): Promise<MrVersion | undefined> {
  const q = new URLSearchParams({ loaders: JSON.stringify(loaderFacets(inst)), game_versions: JSON.stringify([inst.minecraft]) })
  const list = await getJson<MrVersion[]>(`${MODRINTH}/project/${encodeURIComponent(projectId)}/version?${q}`)
  return list[0]
}

/* ---------- versions of one mod ---------- */

export async function listVersions(instanceId: string, source: ModSource, projectId: string, all: boolean): Promise<ModVersion[]> {
  const inst = getInstance(instanceId)
  if (source === 'curseforge') return cf.versions(inst, projectId, all)
  const loaders = loaderFacets(inst)
  const list = await projectVersions(projectId)
  const out = list.map((v): ModVersion => ({
    id: v.id,
    name: v.name || v.version_number,
    version: v.version_number,
    channel: v.version_type ?? 'release',
    date: v.date_published ?? '',
    game: v.game_versions,
    loaders: v.loaders,
    compatible: v.game_versions.includes(inst.minecraft) && v.loaders.some((l) => (loaders as string[]).includes(l)),
    downloads: v.downloads
  }))
  return all ? out : out.filter((v) => v.compatible)
}

/* ---------- installing ---------- */

async function resolveModrinth(inst: Instance, projectId: string, versionId?: string): Promise<Resolved> {
  const v = versionId ? await getJson<MrVersion>(`${MODRINTH}/version/${encodeURIComponent(versionId)}`) : await bestVersion(projectId, inst)
  if (!v) throw new Error(`Нет версии мода для Minecraft ${inst.minecraft} и ${inst.loader}`)
  if (versionId && v.project_id !== projectId) throw new Error('Версия не относится к этому моду')
  const file = v.files.find((f) => f.primary) ?? v.files[0]
  if (!file) throw new Error('В этой версии нет файлов')
  const project = await getJson<MrProject>(`${MODRINTH}/project/${encodeURIComponent(v.project_id)}`).catch(() => undefined)
  return {
    filename: file.filename,
    urls: [file.url],
    hashes: { sha512: file.hashes.sha512 },
    deps: v.dependencies.filter((d) => d.dependency_type === 'required' && d.project_id).map((d) => d.project_id!),
    entry: { source: 'modrinth', projectId: v.project_id, versionId: v.id, version: v.version_number, title: project?.title ?? file.filename.replace(/\.jar$/i, ''), description: project?.description, iconUrl: project?.icon_url }
  }
}

const resolveFile = (inst: Instance, source: ModSource, projectId: string, versionId?: string) =>
  source === 'curseforge' ? cf.resolve(inst, projectId, versionId) : resolveModrinth(inst, projectId, versionId)

/** Downloads the jar (verified by hash) unless a file with that name is already there, enabled or not. */
async function placeFile(inst: Instance, r: Resolved): Promise<{ file: string; fresh: boolean }> {
  const dir = modsDir(inst)
  await mkdir(dir, { recursive: true })
  const name = basename(r.filename)
  if (!/\.jar$/i.test(name)) throw new Error(`Это не мод (.jar): ${name}`)
  const target = safeJoin(dir, name)
  if (existsSync(target) || existsSync(`${target}.disabled`)) return { file: name, fresh: false }
  await download(r.urls, target, r.hashes)
  return { file: name, fresh: true }
}

const sameMod = (a: MetaEntry | undefined, source: ModSource, projectId: string) => a?.source === source && a.projectId === projectId

/**
 * Installs a mod and its required dependencies, verifying every file by hash.
 * With `versionId` that exact version is installed; with `replace` (or a `versionId`) any other copy of the same mod is removed.
 */
export async function installMod(instanceId: string, projectId: string, seen = new Set<string>(), opts: { source?: ModSource; versionId?: string; replace?: boolean } = {}): Promise<string[]> {
  const source = opts.source ?? 'modrinth'
  const key = `${source}:${projectId}`
  if (seen.has(key)) return []
  seen.add(key)
  const inst = getInstance(instanceId)
  if (inst.loader === 'vanilla') throw new Error('Для модов нужна сборка с загрузчиком: Fabric, Forge, NeoForge или Quilt')

  const r = await resolveFile(inst, source, projectId, opts.versionId)
  const { file, fresh } = await placeFile(inst, r)
  await updateMeta(inst, (m) => void (m[file] = r.entry))
  const installed = fresh ? [file] : []
  // installing a mod the player already has (in any version) must not leave two jars of it behind
  if (opts.replace || opts.versionId) await dropOlderCopies(inst, source, projectId, file)
  installed.push(...(await installDeps(inst, source, r.deps, seen)))
  return installed
}

/** Splits the files one install returned into the mod itself and the libraries that came with it. */
export async function splitLibs(instanceId: string, files: string[], projectId: string): Promise<{ mod: string[]; libs: string[] }> {
  const meta = await readMeta(getInstance(instanceId))
  const mod: string[] = []
  const libs: string[] = []
  for (const f of files) (meta[f]?.projectId === projectId ? mod : libs).push(f)
  return { mod, libs }
}

async function installDeps(inst: Instance, source: ModSource, deps: string[], seen: Set<string>): Promise<string[]> {
  if (!deps.length) return []
  const have = (await identify(inst)).filter((f) => f.entry)
  const out: string[] = []
  for (const dep of deps) {
    // a dependency that is already there (any version) is left alone: two jars of one mod stop the game from starting
    if (have.some((f) => sameMod(f.entry, source, dep))) continue
    out.push(...(await installMod(inst.id, dep, seen, { source })))
  }
  return out
}

async function dropOlderCopies(inst: Instance, source: ModSource, projectId: string, keep: string): Promise<void> {
  for (const f of await identify(inst)) {
    if (baseName(f.file) === keep || !sameMod(f.entry, source, projectId)) continue
    await rm(join(f.dir, f.file), { force: true })
    await updateMeta(inst, (m) => void delete m[baseName(f.file)])
  }
}

/** Swaps an installed mod for another version of itself (older or newer). Keeps it disabled if it was disabled. */
export async function changeVersion(instanceId: string, file: string, source: ModSource, projectId: string, versionId: string): Promise<string[]> {
  const inst = getInstance(instanceId)
  const old = modPath(inst, file)
  const r = await resolveFile(inst, source, projectId, versionId)
  if (basename(r.filename) === baseName(file)) return []
  const { file: name } = await placeFile(inst, r) // the new jar is on disk before the old one goes away
  if (file.endsWith('.disabled')) await rename(safeJoin(modsDir(inst), name), safeJoin(modsDir(inst), `${name}.disabled`))
  await rm(old, { force: true })
  await updateMeta(inst, (m) => {
    delete m[baseName(file)]
    m[name] = r.entry
  })
  return [name, ...(await installDeps(inst, source, r.deps, new Set([`${source}:${projectId}`])))]
}

/**
 * Crash fix that swaps versions before anything is switched off. For the mods of one crash finding it tries, in order:
 * a version made for this game version and loader when the installed one is not; a newer version (the mod named last
 * first: in "A is incompatible with version 1.12.0 or earlier of B" it is B that needs the update); a stable release in
 * place of a beta or alpha; the previous version of the first mod. A snapshot is saved first, so the crash card can undo it.
 * Returns what was changed, or undefined when no other version fits (the caller then switches a mod off).
 */
export async function fixByVersions(instanceId: string, files: string[]): Promise<{ title: string; from: string; to: string } | undefined> {
  const inst = getInstance(instanceId)
  const found = (await identify(inst)).filter((f) => files.includes(f.file) && f.entry)
  const lists = await Promise.all(found.map((f) => listVersions(instanceId, f.entry!.source, f.entry!.projectId, false).catch(() => [] as ModVersion[])))
  const mods = found.map((f, i) => {
    const list = lists[i] // compatible versions, newest first
    const at = list.findIndex((v) => v.id === f.entry!.versionId)
    return { f, list, at, current: at < 0 ? undefined : list[at] }
  })
  const plan = (): { m: (typeof mods)[number]; v: ModVersion } | undefined => {
    for (const m of mods) if (m.at < 0 && m.list.length) return { m, v: m.list.find((v) => v.channel === 'release') ?? m.list[0] }
    for (const m of [...mods].reverse()) {
      const newer = m.at > 0 ? m.list.slice(0, m.at) : []
      if (newer.length) return { m, v: newer.find((v) => v.channel === 'release') ?? newer[0] }
    }
    for (const m of mods) {
      const stable = m.current && m.current.channel !== 'release' ? m.list.find((v) => v.channel === 'release') : undefined
      if (stable) return { m, v: stable }
    }
    const first = mods[0]
    if (first && first.at >= 0 && first.list[first.at + 1]) return { m: first, v: first.list[first.at + 1] }
    return undefined
  }
  const pick = plan()
  if (!pick) return undefined
  const e = pick.m.f.entry!
  await createSnapshot(instanceId, 'update', `Перед исправлением ошибки: ${e.title}`)
  await changeVersion(instanceId, pick.m.f.file, e.source, e.projectId, pick.v.id)
  return { title: e.title, from: e.version, to: pick.v.version }
}

/* ---------- updating mods ---------- */

/**
 * Newer releases of the installed mods for this profile's game version and loader. Modrinth mods are checked in one request
 * by file hash; CurseForge mods by their newest compatible release file. Betas and alphas are never offered.
 */
export async function checkUpdates(instanceId: string): Promise<ModUpdate[]> {
  const inst = getInstance(instanceId)
  if (inst.loader === 'vanilla') return []
  const found = (await identify(inst)).filter((f) => f.entry)
  const out: ModUpdate[] = []
  const mr = found.filter((f) => f.entry!.source === 'modrinth')
  if (mr.length) {
    const hashes = await Promise.all(mr.map((f) => fileHash(join(f.dir, f.file), 'sha1')))
    const latest = await postJson<Record<string, MrVersion>>(`${MODRINTH}/version_files/update`, {
      hashes,
      algorithm: 'sha1',
      loaders: loaderFacets(inst),
      game_versions: [inst.minecraft],
      version_types: ['release']
    })
    mr.forEach((f, i) => {
      const v = latest[hashes[i]]
      const e = f.entry!
      if (v && v.id !== e.versionId && v.project_id === e.projectId) {
        out.push({ file: f.file, title: e.title, iconUrl: e.iconUrl, source: 'modrinth', projectId: e.projectId, versionId: v.id, from: e.version, to: v.version_number, ...(v.changelog?.trim() ? { changelog: v.changelog.trim().slice(0, 3000) } : {}) })
      }
    })
  }
  for (const f of found.filter((x) => x.entry!.source === 'curseforge')) {
    const e = f.entry!
    try {
      const v = (await cf.versions(inst, e.projectId, false)).find((x) => x.channel === 'release')
      if (v && v.id !== e.versionId) out.push({ file: f.file, title: e.title, iconUrl: e.iconUrl, source: 'curseforge', projectId: e.projectId, versionId: v.id, from: e.version, to: v.version })
    } catch {
      // CurseForge is unreachable or the key is missing: those mods are simply not checked
    }
  }
  return out.sort((a, b) => a.title.localeCompare(b.title))
}

/** Saves a snapshot, then swaps each mod for the chosen version. One mod that fails does not stop the others. */
export async function updateMods(instanceId: string, items: Pick<ModUpdate, 'file' | 'title' | 'source' | 'projectId' | 'versionId'>[], onProgress: (p: number, detail?: string) => void): Promise<ModUpdateResult> {
  getInstance(instanceId)
  const snapshot = await createSnapshot(instanceId, 'update', 'Перед обновлением модов')
  let updated = 0
  const failed: ModUpdateResult['failed'] = []
  for (const [i, it] of items.entries()) {
    onProgress(i / items.length, `Обновление: ${it.title}`)
    try {
      await changeVersion(instanceId, it.file, it.source, it.projectId, it.versionId)
      updated++
    } catch (e) {
      failed.push({ title: it.title, error: e instanceof Error ? e.message : String(e) })
    }
  }
  onProgress(1)
  return { updated, failed, snapshot }
}

/** A Modrinth project for a mod id from a game log (ids and slugs often differ: cloth_config / cloth-config, architectury / architectury-api). */
export async function findProjectForModId(instanceId: string, modId: string): Promise<{ projectId: string; title: string } | undefined> {
  const inst = getInstance(instanceId)
  for (const slug of [...new Set([modId, modId.replace(/_/g, '-')])]) {
    const p = await getJson<MrProject & { project_type?: string }>(`${MODRINTH}/project/${encodeURIComponent(slug)}`).catch(() => undefined)
    if (p && (p.project_type ?? 'mod') === 'mod') return { projectId: p.id, title: p.title }
  }
  const r = await search(modId.replace(/[_-]/g, ' '), inst.id, 'mod', 0, true).catch(() => undefined)
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const hit = r?.hits.find((h) => norm(h.slug).startsWith(norm(modId)) || norm(h.title) === norm(modId))
  return hit ? { projectId: hit.project_id, title: hit.title } : undefined
}

export const versionFiles = (hashes: string[]) => postJson<Record<string, MrVersion>>(`${MODRINTH}/version_files`, { hashes, algorithm: 'sha1' })
export const projectVersions = (id: string) => getJson<MrVersion[]>(`${MODRINTH}/project/${encodeURIComponent(id)}/version`)

/* ---------- details window ---------- */

const MAX_BODY = 20000
const httpsOnly = (u: unknown): string | undefined => (typeof u === 'string' && /^https:\/\//i.test(u) && u.length < 500 ? u : undefined)

/** Markdown of a Modrinth page, reduced to what the details window renders: raw HTML and images are dropped. */
function cleanMarkdown(src: string): string {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images, badges
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|summary|details)>/gi, '\n')
    .replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, text) => (String(text).replace(/<[^>]+>/g, '').trim() ? `[${String(text).replace(/<[^>]+>/g, '').trim()}](${href})` : ''))
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_BODY)
}

interface MrProjectFull {
  id: string; slug: string; project_type: string; title: string; description: string; body: string; icon_url?: string | null
  downloads: number; followers: number; categories: string[]; additional_categories?: string[]; loaders: string[]; game_versions: string[]
  updated: string; license?: { id: string; name?: string } | null
  client_side: 'required' | 'optional' | 'unsupported'; server_side: 'required' | 'optional' | 'unsupported'
  issues_url?: string | null; source_url?: string | null; wiki_url?: string | null; discord_url?: string | null
  donation_urls?: { url: string }[]
  gallery?: { url: string; title?: string | null; featured?: boolean }[]
}

export async function details(source: ModSource, projectId: string, type: 'mod' | 'modpack'): Promise<ModDetails> {
  if (source === 'curseforge') return cf.details(projectId)
  const id = encodeURIComponent(projectId)
  const [p, members] = await Promise.all([
    getJson<MrProjectFull>(`${MODRINTH}/project/${id}`),
    getJson<{ user: { username: string } }[]>(`${MODRINTH}/project/${id}/members`).catch(() => [])
  ])
  const links: ModDetails['links'] = []
  const add = (kind: ModDetails['links'][number]['kind'], u: unknown) => {
    const url = httpsOnly(u)
    if (url) links.push({ kind, url })
  }
  add('source', p.source_url); add('issues', p.issues_url); add('wiki', p.wiki_url); add('discord', p.discord_url)
  for (const d of p.donation_urls ?? []) add('donate', d.url)
  return {
    source: 'modrinth',
    id: p.id,
    title: p.title,
    summary: p.description,
    body: cleanMarkdown(p.body ?? ''),
    iconUrl: p.icon_url,
    authors: members.map((m) => m.user.username),
    downloads: p.downloads,
    followers: p.followers,
    categories: [...new Set([...p.categories, ...(p.additional_categories ?? [])])],
    loaders: p.loaders,
    gameVersions: [...p.game_versions].reverse(),
    updated: p.updated,
    license: p.license?.name || p.license?.id,
    client: p.client_side,
    server: p.server_side,
    links,
    gallery: (p.gallery ?? []).filter((g) => httpsOnly(g.url)).slice(0, 10).map((g) => ({ url: g.url, title: g.title ?? undefined })),
    pageUrl: `https://modrinth.com/${type}/${p.slug}`
  }
}


/* ---------- the check before an install ---------- */

/**
 * What would go wrong if this Modrinth mod were added: the mods it is marked incompatible with (either way round),
 * a second renderer, or OptiFine next to Sodium/Iris. Network errors mean no warning: the install itself still checks.
 */
export async function installCheck(instanceId: string, projectId: string): Promise<{ title: string; with: string; why: 'incompatible' | 'renderer' | 'optifine' | 'installed' }[]> {
  const inst = getInstance(instanceId)
  if (inst.loader === 'vanilla') return []
  const [found, v, p] = await Promise.all([
    identify(inst),
    bestVersion(projectId, inst).catch(() => undefined),
    getJson<MrProject>(`${MODRINTH}/project/${encodeURIComponent(projectId)}`).catch(() => undefined)
  ])
  const title = p?.title ?? projectId
  const id = p?.id ?? v?.project_id ?? projectId
  const name = (f: Found) => f.entry?.title ?? f.file.replace(/\.jar(\.disabled)?$/i, '')
  const out: Awaited<ReturnType<typeof installCheck>> = []
  const same = found.find((f) => f.entry?.projectId === id)
  if (same) out.push({ title, with: name(same), why: 'installed' })
  const bad = new Set((v?.dependencies ?? []).filter((d) => d.dependency_type === 'incompatible' && d.project_id).map((d) => d.project_id!))
  for (const f of found) {
    if (f.entry?.projectId === id) continue
    const theirs = f.mr?.dependencies.some((d) => d.dependency_type === 'incompatible' && d.project_id === id)
    if ((f.entry?.projectId && bad.has(f.entry.projectId)) || theirs) out.push({ title, with: name(f), why: 'incompatible' })
  }
  const newName = `${p?.slug ?? ''} ${title}`
  const isRenderer = /\b(sodium|embeddium|rubidium|magnesium)\b/i.test(newName)
  const isOptifine = /optifine/i.test(newName)
  for (const f of found) {
    if (f.entry?.projectId === id || out.some((o) => o.with === name(f))) continue
    const n = `${f.file} ${name(f)}`
    if (isRenderer && /^(sodium|embeddium|rubidium|magnesium)/i.test(f.file.toLowerCase()) ) out.push({ title, with: name(f), why: 'renderer' })
    else if ((isRenderer || /\b(iris|oculus)\b/i.test(newName)) && /optifine/i.test(n)) out.push({ title, with: name(f), why: 'optifine' })
    else if (isOptifine && RENDERERS.test(f.file)) out.push({ title, with: name(f), why: 'optifine' })
  }
  return out
}

/* ---------- the check before a launch ---------- */

/** "1.21.4" → "1.21": mods often list only some patch versions, so only a different minor version counts as wrong */
const minor = (v: string) => v.split('.').slice(0, 2).join('.')
const RENDERERS = /^(sodium|embeddium|rubidium|magnesium|iris|oculus)/i

/**
 * Looks at the enabled mods of a pack before it starts: two copies of one mod, a mod for another loader or game version,
 * a required library that is missing, and mods that Modrinth marks as incompatible with each other.
 * Network errors are not problems: what could not be checked is left out.
 */
export async function checkPack(instanceId: string): Promise<PackIssue[]> {
  const inst = getInstance(instanceId)
  if (inst.loader === 'vanilla') return []
  const found = (await identify(inst)).filter((f) => f.file.endsWith('.jar'))
  const issues: PackIssue[] = []
  const title = (f: Found) => f.entry?.title ?? f.file.replace(/\.jar$/i, '')
  // two copies of the same mod
  const byProject = new Map<string, Found[]>()
  for (const f of found) if (f.entry?.projectId) byProject.set(f.entry.projectId, [...(byProject.get(f.entry.projectId) ?? []), f])
  for (const group of byProject.values()) {
    if (group.length < 2) continue
    const [keep, ...rest] = [...group].sort((a, b) => (b.mr?.date_published ?? '').localeCompare(a.mr?.date_published ?? ''))
    for (const r of rest) issues.push({ kind: 'duplicate', file: r.file, title: title(r), other: title(keep), otherFile: keep.file })
  }
  // a mod built for another loader or another game version
  const loaders = loaderFacets(inst) as string[]
  for (const f of found) {
    const v = f.mr
    if (!v) continue
    const wrongLoader = v.loaders.length > 0 && !v.loaders.some((l) => loaders.includes(l))
    const wrongGame = v.game_versions.length > 0 && !v.game_versions.some((g) => minor(g) === minor(inst.minecraft))
    if (wrongLoader || wrongGame) issues.push({ kind: 'wrongGame', file: f.file, title: title(f), other: wrongLoader ? v.loaders.join(', ') : v.game_versions.slice(-1)[0] })
  }
  // missing libraries and mods that cannot work together
  const have = new Set(found.map((f) => f.entry?.projectId).filter(Boolean) as string[])
  const missing = new Map<string, string>()
  for (const f of found) {
    for (const d of f.mr?.dependencies ?? []) {
      if (!d.project_id) continue
      if (d.dependency_type === 'required' && !have.has(d.project_id) && !missing.has(d.project_id)) missing.set(d.project_id, f.file)
      if (d.dependency_type === 'incompatible' && have.has(d.project_id)) {
        const other = found.find((x) => x.entry?.projectId === d.project_id)
        if (other && !issues.some((i) => i.kind === 'conflict' && i.file === other.file && i.otherFile === f.file)) issues.push({ kind: 'conflict', file: f.file, title: title(f), other: title(other), otherFile: other.file })
      }
    }
  }
  if (missing.size) {
    const projects = await getJson<MrProject[]>(`${MODRINTH}/projects?ids=${encodeURIComponent(JSON.stringify([...missing.keys()]))}`).catch(() => [] as MrProject[])
    for (const [pid, file] of missing) {
      const owner = found.find((f) => f.file === file)!
      const p = projects.find((x) => x.id === pid)
      // Fabric API and friends are sometimes bundled inside another jar: only report what Modrinth knows as a mod
      if (p && (p.project_type ?? 'mod') === 'mod') issues.push({ kind: 'missingDep', file, title: title(owner), other: p.title, projectId: pid })
    }
  }
  // OptiFine together with Sodium or Iris stops the game at once
  const optifine = found.find((f) => /optifine/i.test(f.file))
  const renderer = found.find((f) => RENDERERS.test(f.file) || RENDERERS.test(f.entry?.title ?? ''))
  if (optifine && renderer) issues.push({ kind: 'optifine', file: optifine.file, title: 'OptiFine', other: title(renderer), otherFile: renderer.file })
  return issues
}

/* ---------- the speed-up set ---------- */

/** Well-known performance mods by loader, as Modrinth slugs. Each is added only when it has a build for the pack. */
const BOOST: Record<string, string[]> = {
  fabric: ['sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'modernfix'],
  quilt: ['sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'modernfix'],
  neoforge: ['sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'modernfix'],
  forge: ['embeddium', 'ferrite-core', 'immediatelyfast', 'entityculling', 'modernfix']
}
const RENDERER_SLUGS = new Set(['sodium', 'embeddium'])

/** What "Speed up the pack" would add, without touching anything. */
export async function boostPlan(instanceId: string): Promise<BoostPlan> {
  const inst = getInstance(instanceId)
  const slugs = BOOST[inst.loader]
  if (!slugs) throw new Error('Ускорение работает со сборками на Fabric, Quilt, Forge и NeoForge')
  const projects = await getJson<(MrProject & { slug: string })[]>(`${MODRINTH}/projects?ids=${encodeURIComponent(JSON.stringify(slugs))}`)
  const found = await identify(inst)
  const installed = new Set(found.map((f) => f.entry?.projectId).filter(Boolean) as string[])
  const optifine = found.some((f) => /optifine/i.test(f.file))
  const otherRenderer = found.some((f) => RENDERERS.test(f.file) || RENDERERS.test(f.entry?.title ?? ''))
  const plan: BoostPlan = { add: [], have: [], skipped: [] }
  const checks = await Promise.all(
    slugs.map(async (slug) => {
      const p = projects.find((x) => x.slug === slug)
      if (!p) return undefined
      if (installed.has(p.id)) return { p, state: 'have' as const }
      if (RENDERER_SLUGS.has(slug) && optifine) return { p, state: 'skip' as const, why: 'optifine' }
      if (RENDERER_SLUGS.has(slug) && otherRenderer) return { p, state: 'skip' as const, why: 'renderer' }
      const v = await bestVersion(p.id, inst).catch(() => undefined)
      return v ? { p, state: 'add' as const } : { p, state: 'skip' as const, why: 'version' }
    })
  )
  for (const c of checks) {
    if (!c) continue
    if (c.state === 'have') plan.have.push(c.p.title)
    else if (c.state === 'add') plan.add.push({ projectId: c.p.id, title: c.p.title })
    else plan.skipped.push({ title: c.p.title, why: c.why })
  }
  return plan
}

/** Adds the chosen speed-up mods; a snapshot is taken first, so the pack can go back in one click. */
export async function applyBoost(instanceId: string, projectIds: string[], onProgress: (p: number, detail?: string) => void): Promise<{ added: string[]; failed: string[] }> {
  await createSnapshot(instanceId, 'update', 'Перед ускорением сборки')
  const added: string[] = []
  const failed: string[] = []
  const seen = new Set<string>()
  for (const [i, pid] of projectIds.entries()) {
    onProgress(i / projectIds.length)
    try {
      added.push(...(await installMod(instanceId, pid, seen)))
    } catch {
      failed.push(pid)
    }
  }
  onProgress(1)
  // the card shows a small bolt with the list of what was added
  if (added.length) {
    const inst = getInstance(instanceId)
    const meta = await readMeta(inst)
    const titles = added.map((f) => meta[f]?.title ?? f.replace(/\.jar$/i, ''))
    updateInstance(instanceId, { boosted: { at: Date.now(), mods: [...new Set([...(inst.boosted?.mods ?? []), ...titles])].slice(0, 30) } })
  }
  return { added, failed }
}
