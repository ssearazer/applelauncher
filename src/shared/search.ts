/** Matching for the quick search: case and ё/е do not matter, every word typed must be found somewhere. */

export const fold = (s: string): string => s.toLocaleLowerCase().replace(/ё/g, 'е')
const words = (q: string): string[] => fold(q).split(/[\s,.?!:;«»"()]+/).filter((w) => w.length > 1 || /\d/.test(w))

/**
 * Ranks items by where the words were found: the title counts three times as much as the body,
 * and a word at the start of the title counts more still. Items missing any word are left out.
 */
export function rankText<T>(items: readonly T[], query: string, title: (t: T) => string, body: (t: T) => string = () => '', limit = 20): T[] {
  const ws = words(query)
  if (!ws.length) return []
  const scored: { it: T; score: number; i: number }[] = []
  items.forEach((it, i) => {
    const ti = fold(title(it))
    const bo = fold(body(it))
    let score = 0
    for (const w of ws) {
      const at = ti.indexOf(w)
      if (at >= 0) score += at === 0 || /[\s(«-]/.test(ti[at - 1]) ? 4 : 3
      else if (bo.includes(w)) score += 1
      else return
    }
    scored.push({ it, score, i })
  })
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).map((x) => x.it)
}
