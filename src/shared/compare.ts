// Comparing the mods of two modpacks: by catalog project when known, otherwise by title.

interface ModLike { file: string; title: string; projectId?: string; source?: string }

export const modKey = (m: ModLike) => (m.projectId ? `${m.source ?? 'modrinth'}:${m.projectId}` : `t:${m.title.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '')}`)

export function compareMods<T extends ModLike>(a: readonly T[], b: readonly T[]): { onlyA: T[]; onlyB: T[]; both: T[] } {
  const ka = new Set(a.map(modKey)), kb = new Set(b.map(modKey))
  const byTitle = (x: T, y: T) => x.title.localeCompare(y.title)
  return {
    onlyA: a.filter((m) => !kb.has(modKey(m))).sort(byTitle),
    onlyB: b.filter((m) => !ka.has(modKey(m))).sort(byTitle),
    both: a.filter((m) => kb.has(modKey(m))).sort(byTitle)
  }
}
