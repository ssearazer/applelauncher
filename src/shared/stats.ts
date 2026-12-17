// Play statistics from the local game sessions: hours per modpack, by weekday, the longest session and this month.

interface SessionLike { at: number; dur: number; instanceId: string; name: string }

const HOUR = 3_600_000
export interface PlayStats {
  total: number
  sessions: number
  /** per modpack, most played first; name from the newest session */
  packs: { id: string; name: string; ms: number; sessions: number; last: number }[]
  /** Monday first, milliseconds */
  weekdays: number[]
  longest?: { at: number; dur: number; name: string }
  month: { ms: number; sessions: number; top?: string; prev: number; days: number }
  /** days in a row with play, ending today or yesterday */
  streak: number
}

const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

export function playStats(list: readonly SessionLike[], now = Date.now()): PlayStats {
  const ok = list.filter((s) => s.dur > 0 && Number.isFinite(s.at))
  const packs = new Map<string, PlayStats['packs'][number]>()
  const weekdays = [0, 0, 0, 0, 0, 0, 0]
  let longest: PlayStats['longest']
  const n = new Date(now)
  const mStart = new Date(n.getFullYear(), n.getMonth(), 1).getTime()
  const pStart = new Date(n.getFullYear(), n.getMonth() - 1, 1).getTime()
  const month = { ms: 0, sessions: 0, top: undefined as string | undefined, prev: 0, days: 0 }
  const monthPacks = new Map<string, number>()
  const monthDays = new Set<string>()
  const days = new Set<string>()
  for (const s of ok) {
    const p = packs.get(s.instanceId) ?? { id: s.instanceId, name: s.name, ms: 0, sessions: 0, last: 0 }
    p.ms += s.dur
    p.sessions++
    if (s.at >= p.last) { p.last = s.at; p.name = s.name }
    packs.set(s.instanceId, p)
    weekdays[(new Date(s.at).getDay() + 6) % 7] += s.dur
    if (!longest || s.dur > longest.dur) longest = { at: s.at, dur: s.dur, name: s.name }
    days.add(dayKey(s.at))
    if (s.at >= mStart) {
      month.ms += s.dur
      month.sessions++
      monthDays.add(dayKey(s.at))
      monthPacks.set(s.instanceId, (monthPacks.get(s.instanceId) ?? 0) + s.dur)
    } else if (s.at >= pStart) month.prev += s.dur
  }
  month.days = monthDays.size
  const topId = [...monthPacks].sort((a, b) => b[1] - a[1])[0]?.[0]
  month.top = topId ? packs.get(topId)?.name : undefined
  let streak = 0
  const d = new Date(n.getFullYear(), n.getMonth(), n.getDate())
  if (!days.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1)
  while (days.has(dayKey(d.getTime()))) { streak++; d.setDate(d.getDate() - 1) }
  return { total: ok.reduce((a, s) => a + s.dur, 0), sessions: ok.length, packs: [...packs.values()].sort((a, b) => b.ms - a.ms), weekdays, longest, month, streak }
}

/** "3 ч 20 мин", "45 мин", "< 1 мин" */
export function hoursText(ms: number, lang: 'ru' | 'en' = 'ru'): string {
  const m = Math.round(ms / 60000)
  if (m < 1) return lang === 'en' ? '< 1 min' : '< 1 мин'
  const h = Math.floor(m / 60), r = m % 60
  const H = lang === 'en' ? 'h' : 'ч', M = lang === 'en' ? 'min' : 'мин'
  return h ? (r ? `${h} ${H} ${r} ${M}` : `${h} ${H}`) : `${r} ${M}`
}
export const hours = (ms: number) => Math.round((ms / HOUR) * 10) / 10
