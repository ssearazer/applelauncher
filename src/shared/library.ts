/**
 * Recently played profiles, favourites and the quick search. Pure data helpers shared by the window and the main process,
 * so they can be unit-tested in plain Node.
 */

/** One entry of the launch history: the profile and when it was started (ms). */
export interface RecentEntry { id: string; at: number }

/** How many recent launches the home page shows (and the history keeps). */
export const RECENT_MAX = 5
/** Upper bound for the favourites list, so a damaged settings file can never grow without limit. */
export const FAVORITES_MAX = 200

/** A successful launch moves the profile to the front; launching the same one again never adds a second card. */
export function pushRecent(list: readonly RecentEntry[], id: string, at: number, max = RECENT_MAX): RecentEntry[] {
  return [{ id, at }, ...list.filter((r) => r.id !== id)].slice(0, max)
}

export const removeRecent = (list: readonly RecentEntry[], id: string): RecentEntry[] => list.filter((r) => r.id !== id)

/** Adds the profile at the end of the favourites, or takes it off when it is already there. */
export function toggleFavorite(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((f) => f !== id) : [...list, id].slice(0, FAVORITES_MAX)
}

/** Keeps only entries of profiles that still exist, in the stored order, without duplicates. */
export function existing<T>(list: readonly T[], ids: ReadonlySet<string>, idOf: (x: T) => string): T[] {
  const seen = new Set<string>()
  return list.filter((x) => {
    const id = idOf(x)
    if (!ids.has(id) || seen.has(id)) return false
    seen.add(id)
    return true
  })
}

/** Anything read from disk becomes a valid history: wrong shapes dropped, newest first, no duplicates, at most RECENT_MAX. */
export function normalizeRecent(raw: unknown): RecentEntry[] {
  if (!Array.isArray(raw)) return []
  const ok = raw.filter((r): r is RecentEntry => !!r && typeof r === 'object' && typeof (r as RecentEntry).id === 'string' && Number.isFinite((r as RecentEntry).at))
  const out: RecentEntry[] = []
  for (const r of [...ok].sort((a, b) => b.at - a.at)) if (!out.some((o) => o.id === r.id)) out.push({ id: r.id, at: r.at })
  return out.slice(0, RECENT_MAX)
}

export function normalizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.filter((v): v is string => typeof v === 'string'))].slice(0, FAVORITES_MAX)
}

/**
 * Profiles whose name contains the query, ignoring case ("mine" finds "Minecraft", "CORD" finds "Discord").
 * Names that start with it come first, then the rest in the given order. An empty query matches nothing.
 */
export function searchByName<T extends { name: string }>(items: readonly T[], query: string): T[] {
  const q = query.trim().toLocaleLowerCase()
  if (!q) return []
  const starts: T[] = []
  const inside: T[] = []
  for (const it of items) {
    const n = it.name.toLocaleLowerCase()
    if (n.startsWith(q)) starts.push(it)
    else if (n.includes(q)) inside.push(it)
  }
  return [...starts, ...inside]
}

/** Moves the selection in a list of `count` items, wrapping around at both ends. */
export function moveSelection(index: number, delta: number, count: number): number {
  if (count <= 0) return 0
  return (((index + delta) % count) + count) % count
}

/** "Today at 14:30", "Yesterday at 09:05" or a date such as "3 Dec" ("3 дек."), in the launcher's language. */
export function launchedAt(at: number, now: number, lang: 'ru' | 'en'): string {
  const d = new Date(at)
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((day(new Date(now)) - day(d)) / 86_400_000)
  const locale = lang === 'ru' ? 'ru-RU' : 'en-GB'
  const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  if (days <= 0) return lang === 'ru' ? `Сегодня в ${time}` : `Today at ${time}`
  if (days === 1) return lang === 'ru' ? `Вчера в ${time}` : `Yesterday at ${time}`
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  return d.toLocaleDateString(locale, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
}
