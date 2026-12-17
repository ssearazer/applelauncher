// Order and folders of the modpacks list: sorting, starred first, and the player's own folders.

export const PACK_SORTS = ['recent', 'name', 'version'] as const
export type PackSort = (typeof PACK_SORTS)[number]
export const FOLDER_MAX = 32
export const FOLDERS_MAX = 300

interface PackLike {
  id: string
  name: string
  minecraft: string
  lastPlayed?: number
  created?: number
}

/** "1.21.11" > "1.21.2" > "1.20"; snapshots and odd names sort after real numbers of the same prefix. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.\-]/), pb = b.split(/[.\-]/)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = Number(pa[i] ?? 0), y = Number(pb[i] ?? 0)
    if (Number.isNaN(x) || Number.isNaN(y)) {
      const c = String(pa[i] ?? '').localeCompare(String(pb[i] ?? ''))
      if (c) return c
    } else if (x !== y) return x - y
  }
  return 0
}

/** Starred packs first (in the order they were starred), then the rest by the chosen sort. */
export function sortPacks<T extends PackLike>(list: readonly T[], sort: PackSort, favorites: readonly string[]): T[] {
  const fav = new Map(favorites.map((id, i) => [id, i]))
  const by = (a: T, b: T) =>
    sort === 'name' ? a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
    : sort === 'version' ? compareVersions(b.minecraft, a.minecraft) || a.name.localeCompare(b.name)
    : (b.lastPlayed ?? b.created ?? 0) - (a.lastPlayed ?? a.created ?? 0)
  return [...list].sort((a, b) => {
    const fa = fav.get(a.id), fb = fav.get(b.id)
    if (fa !== undefined || fb !== undefined) return (fa ?? Infinity) - (fb ?? Infinity)
    return by(a, b)
  })
}

/** A folder name as typed: trimmed, one line, at most FOLDER_MAX characters; empty means no folder. */
export const cleanFolder = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, FOLDER_MAX) : '')

/** Repairs the saved map pack id → folder name from settings.json. */
export function normalizeFolders(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [id, name] of Object.entries(v as Record<string, unknown>).slice(0, FOLDERS_MAX)) {
    const f = cleanFolder(name)
    if (f && /^[0-9a-f-]{36}$/i.test(id)) out[id] = f
  }
  return out
}

/** Packs without a folder first (no title), then each folder by name. Folders of deleted packs disappear by themselves. */
export function groupPacks<T extends PackLike>(sorted: readonly T[], folders: Record<string, string>): { folder: string; packs: T[] }[] {
  const loose = sorted.filter((p) => !folders[p.id])
  const names = [...new Set(sorted.map((p) => folders[p.id]).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }))
  return [...(loose.length ? [{ folder: '', packs: loose }] : []), ...names.map((folder) => ({ folder, packs: sorted.filter((p) => folders[p.id] === folder) }))]
}
