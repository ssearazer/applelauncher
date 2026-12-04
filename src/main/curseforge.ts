import type { CatalogCategory, Instance, ModDetails, ModrinthHit, ModVersion, SearchFilters } from '../shared/types'
import { HttpError, getJson, type Hashes } from './net'
import { CURSEFORGE_API_KEY } from './curseforge-config'

/** CurseForge's public API (https://docs.curseforge.com). It needs a free key from console.curseforge.com. */
const API = 'https://api.curseforge.com/v1'
const MINECRAFT = 432
const CLASS_MODS = 6

/* ---------- API key: built in, see curseforge-config.ts ---------- */

async function api<T>(path: string, body?: unknown): Promise<T> {
  const key = CURSEFORGE_API_KEY
  if (!key) throw new Error('Каталог CurseForge не настроен в этой сборке лаунчера')
  try {
    const init: RequestInit = body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }
    return await getJson<T>(`${API}${path}`, { ...init, headers: { 'x-api-key': key, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } })
  } catch (e) {
    if (e instanceof HttpError && (e.status === 401 || e.status === 403)) throw new Error(`CurseForge отклонил встроенный API-ключ (HTTP ${e.status}). Ключ неверный, не активирован или отозван: проверьте его на console.curseforge.com`)
    throw e
  }
}

/* ---------- shapes we use ---------- */

interface CfMod {
  id: number
  name: string
  slug: string
  summary: string
  downloadCount: number
  logo?: { thumbnailUrl?: string; url?: string } | null
  authors?: { name: string }[]
  categories?: { name: string }[]
  latestFilesIndexes?: { gameVersion: string; modLoader?: number | null }[]
  links?: { websiteUrl?: string }
}
export interface CfFile {
  id: number
  modId: number
  displayName: string
  fileName: string
  releaseType: 1 | 2 | 3
  fileDate: string
  downloadUrl: string | null
  isAvailable?: boolean
  hashes: { value: string; algo: number }[]
  gameVersions: string[]
  dependencies: { modId: number; relationType: number }[]
  downloadCount?: number
}

/** ModLoaderType ids: 1 Forge, 4 Fabric, 5 Quilt, 6 NeoForge. */
const LOADER_ID: Record<string, number> = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 }
const LOADER_TAG: Record<string, string> = { forge: 'Forge', fabric: 'Fabric', quilt: 'Quilt', neoforge: 'NeoForge' }
/** Quilt loads Fabric mods too, and CurseForge has far more of those. */
const loaderTags = (inst: Pick<Instance, 'loader'>) => (inst.loader === 'quilt' ? ['Quilt', 'Fabric'] : [LOADER_TAG[inst.loader]])

const fileMatches = (f: CfFile, inst: Pick<Instance, 'loader' | 'minecraft'>) =>
  f.gameVersions.includes(inst.minecraft) && loaderTags(inst).some((t) => f.gameVersions.includes(t))

const channel = (t: number): ModVersion['channel'] => (t === 1 ? 'release' : t === 2 ? 'beta' : 'alpha')

/* ---------- search ---------- */

/** ModsSearchSortField: 1 Featured, 2 Popularity, 3 LastUpdated, 6 TotalDownloads, 11 ReleasedDate. */
const SORT_FIELD = { downloads: '6', updated: '3', newest: '11' } as const

let categoryCache: Promise<CatalogCategory[]> | undefined
export function categories(): Promise<CatalogCategory[]> {
  categoryCache ??= api<{ data: { id: number; name: string; classId?: number; isClass?: boolean }[] }>(`/categories?gameId=${MINECRAFT}&classId=${CLASS_MODS}`)
    .then((r) => r.data.filter((c) => !c.isClass).map((c) => ({ id: String(c.id), label: c.name })).sort((a, b) => a.label.localeCompare(b.label)))
    .catch((e) => {
      categoryCache = undefined // retry next time instead of caching a failure
      throw e
    })
  return categoryCache
}

export async function search(query: string, inst: Instance | undefined, offset: number, compatibleOnly: boolean, filters: SearchFilters = {}): Promise<{ hits: ModrinthHit[]; total: number }> {
  const sortField = filters.sort && filters.sort !== 'relevance' ? SORT_FIELD[filters.sort] : query ? '1' : '2'
  const q = new URLSearchParams({ gameId: String(MINECRAFT), classId: String(CLASS_MODS), pageSize: '24', index: String(offset), sortField, sortOrder: 'desc' })
  if (filters.category && /^\d{1,10}$/.test(filters.category)) q.set('categoryId', filters.category)
  if (query) q.set('searchFilter', query)
  const filtered = !!inst && compatibleOnly && inst.loader !== 'vanilla'
  if (inst && filtered) {
    q.set('gameVersion', inst.minecraft)
    // the search takes one loader; Quilt profiles look for Fabric mods
    q.set('modLoaderType', String(inst.loader === 'quilt' ? 4 : LOADER_ID[inst.loader]))
  }
  const r = await api<{ data: CfMod[]; pagination: { totalCount: number } }>(`/mods/search?${q}`)
  return {
    total: r.pagination.totalCount,
    hits: r.data.map((m) => {
      const idx = m.latestFilesIndexes ?? []
      return {
        project_id: String(m.id),
        slug: m.slug,
        title: m.name,
        description: m.summary,
        icon_url: m.logo?.thumbnailUrl ?? m.logo?.url ?? null,
        downloads: m.downloadCount,
        categories: m.categories?.map((c) => c.name) ?? [],
        versions: [...new Set(idx.map((i) => i.gameVersion))],
        author: m.authors?.[0]?.name ?? '',
        source: 'curseforge' as const,
        // a filtered search only returns mods that have a file for this game version and loader
        compatible: !inst || filtered || idx.some((i) => i.gameVersion === inst.minecraft)
      }
    })
  }
}

/* ---------- versions and downloads ---------- */

async function files(modId: string, inst: Pick<Instance, 'loader' | 'minecraft'> | undefined): Promise<CfFile[]> {
  const out: CfFile[] = []
  for (let index = 0; index < 300; index += 50) {
    const q = new URLSearchParams({ pageSize: '50', index: String(index) })
    if (inst) {
      q.set('gameVersion', inst.minecraft)
      if (inst.loader !== 'quilt' && inst.loader !== 'vanilla') q.set('modLoaderType', String(LOADER_ID[inst.loader]))
    }
    const r = await api<{ data: CfFile[]; pagination: { totalCount: number } }>(`/mods/${encodeURIComponent(modId)}/files?${q}`)
    out.push(...r.data)
    if (index + 50 >= r.pagination.totalCount) break
  }
  return out.sort((a, b) => b.fileDate.localeCompare(a.fileDate))
}

export async function versions(inst: Instance, modId: string, all: boolean): Promise<ModVersion[]> {
  const list = await files(modId, all ? undefined : inst)
  return list.map((f) => ({
    id: String(f.id),
    name: f.displayName,
    version: f.fileName.replace(/\.jar$/i, ''),
    channel: channel(f.releaseType),
    date: f.fileDate,
    game: f.gameVersions.filter((g) => /^\d/.test(g)),
    loaders: f.gameVersions.filter((g) => ['Forge', 'Fabric', 'Quilt', 'NeoForge'].includes(g)),
    compatible: fileMatches(f, inst),
    downloads: f.downloadCount
  }))
}

/** Everything installMod needs to put one mod file on disk, whatever the catalog. */
export interface MetaEntry { source: 'modrinth' | 'curseforge'; projectId: string; versionId: string; version: string; title: string; description?: string; iconUrl?: string | null }
export interface Resolved { filename: string; urls: string[]; hashes: Hashes; deps: string[]; entry: MetaEntry }

export async function resolve(inst: Instance, modId: string, fileId?: string): Promise<Resolved> {
  let file: CfFile | undefined
  if (fileId) {
    file = (await api<{ data: CfFile }>(`/mods/${encodeURIComponent(modId)}/files/${encodeURIComponent(fileId)}`)).data
    if (file.modId !== Number(modId)) throw new Error('Файл не относится к этому моду')
  } else {
    const list = await files(modId, inst)
    // releases first, then betas and alphas; newest within each
    file = list.filter((f) => fileMatches(f, inst) && f.isAvailable !== false).sort((a, b) => a.releaseType - b.releaseType || b.fileDate.localeCompare(a.fileDate))[0]
  }
  if (!file) throw new Error(`На CurseForge нет версии мода для Minecraft ${inst.minecraft} и ${inst.loader}`)

  let url = file.downloadUrl
  if (!url) {
    try {
      url = (await api<{ data: string | null }>(`/mods/${file.modId}/files/${file.id}/download-url`)).data
    } catch {
      url = null
    }
  }
  // Authors can forbid downloads from third-party apps. The launcher respects that instead of going around it.
  if (!url) throw new Error(`Автор мода «${file.displayName}» запретил скачивание сторонними программами. Скачайте файл со страницы мода на curseforge.com и положите в папку mods`)

  const mod = (await api<{ data: CfMod }>(`/mods/${file.modId}`).catch(() => undefined))?.data
  const sha1 = file.hashes.find((h) => h.algo === 1)?.value
  return {
    filename: file.fileName,
    urls: [url],
    hashes: sha1 ? { sha1 } : {},
    deps: file.dependencies.filter((d) => d.relationType === 3).map((d) => String(d.modId)),
    entry: {
      source: 'curseforge',
      projectId: String(file.modId),
      versionId: String(file.id),
      version: file.displayName,
      title: mod?.name ?? file.fileName.replace(/\.jar$/i, ''),
      description: mod?.summary,
      iconUrl: mod?.logo?.thumbnailUrl ?? mod?.logo?.url ?? null
    }
  }
}

/* ---------- details window ---------- */

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** CurseForge descriptions are HTML: turn them into the same plain markdown the details window renders for Modrinth. */
function htmlToMarkdown(html: string): string {
  return html
    .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, '')
    .replace(/<h[1-6][^>]*>/gi, '\n\n## ')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/ul|\/ol|\/tr)[^>]*>/gi, '\n')
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, text) => {
      const t = String(text).replace(/<[^>]+>/g, '').trim()
      return t ? `[${t}](${href})` : ''
    })
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''
      }
      return entities[e.toLowerCase()] ?? m
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 20000)
}

const LOADER_NAME_BY_ID: Record<number, string> = { 1: 'forge', 4: 'fabric', 5: 'quilt', 6: 'neoforge' }
const https = (u: unknown): string | undefined => (typeof u === 'string' && /^https:\/\//i.test(u) && u.length < 500 ? u : undefined)

export async function details(modId: string): Promise<ModDetails> {
  if (!/^\d{1,10}$/.test(modId)) throw new Error('Некорректный идентификатор мода')
  const [m, d] = await Promise.all([
    api<{ data: CfMod & { dateModified?: string; thumbsUpCount?: number; screenshots?: { url: string; title?: string }[]; links?: { websiteUrl?: string; wikiUrl?: string; issuesUrl?: string; sourceUrl?: string } } }>(`/mods/${modId}`),
    api<{ data: string }>(`/mods/${modId}/description`).catch(() => ({ data: '' }))
  ])
  const x = m.data
  const idx = x.latestFilesIndexes ?? []
  const links: ModDetails['links'] = []
  const add = (kind: ModDetails['links'][number]['kind'], u: unknown) => {
    const url = https(u)
    if (url) links.push({ kind, url })
  }
  add('website', x.links?.websiteUrl); add('source', x.links?.sourceUrl); add('issues', x.links?.issuesUrl); add('wiki', x.links?.wikiUrl)
  const versions = [...new Set(idx.map((i) => i.gameVersion))].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  return {
    source: 'curseforge',
    id: String(x.id),
    title: x.name,
    summary: x.summary,
    body: htmlToMarkdown(d.data ?? ''),
    iconUrl: x.logo?.thumbnailUrl ?? x.logo?.url ?? null,
    authors: x.authors?.map((a) => a.name) ?? [],
    downloads: x.downloadCount,
    followers: x.thumbsUpCount,
    categories: x.categories?.map((c) => c.name) ?? [],
    loaders: [...new Set(idx.flatMap((i) => (i.modLoader && LOADER_NAME_BY_ID[i.modLoader] ? [LOADER_NAME_BY_ID[i.modLoader]] : [])))],
    gameVersions: versions,
    updated: x.dateModified,
    links,
    gallery: (x.screenshots ?? []).filter((g) => https(g.url)).slice(0, 10).map((g) => ({ url: g.url, title: g.title })),
    pageUrl: https(x.links?.websiteUrl)
  }
}

/* ---------- modpacks (import by link) ---------- */

const CLASS_MODPACKS = 4471

/** A modpack page slug (curseforge.com/minecraft/modpacks/<slug>) to its id and newest file. */
export async function modpackBySlug(slug: string): Promise<{ id: number; name: string; fileId: number }> {
  const r = await api<{ data: { id: number; name: string; mainFileId: number }[] }>(`/mods/search?gameId=${MINECRAFT}&classId=${CLASS_MODPACKS}&slug=${encodeURIComponent(slug)}`)
  const m = r.data[0]
  if (!m) throw new Error('Сборка на CurseForge не найдена')
  return { id: m.id, name: m.name, fileId: m.mainFileId }
}

export async function packFile(modId: number, fileId: number): Promise<CfFile> {
  return (await api<{ data: CfFile }>(`/mods/${modId}/files/${fileId}`)).data
}

/** Many files at once (CurseForge allows batches). */
export async function filesById(fileIds: number[]): Promise<CfFile[]> {
  const out: CfFile[] = []
  for (let i = 0; i < fileIds.length; i += 500) out.push(...(await api<{ data: CfFile[] }>('/mods/files', { fileIds: fileIds.slice(i, i + 500) })).data)
  return out
}

export const sha1Of = (f: CfFile) => f.hashes.find((h) => h.algo === 1)?.value
