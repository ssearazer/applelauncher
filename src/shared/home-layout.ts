/**
 * What the player puts on the home page: which sections are shown and in which order, which quick buttons exist,
 * and what the two buttons next to the title do. Pure data + validation, shared by the window and the main process.
 */
export const HOME_SECTIONS = ['hero', 'quick', 'packs', 'servers', 'news', 'stats', 'screenshots'] as const
export type HomeSectionId = (typeof HOME_SECTIONS)[number]
/** Sections that can be added and removed; the launch card ('hero') always stays on the page. */
export const OPTIONAL_SECTIONS: HomeSectionId[] = ['quick', 'packs', 'servers', 'news', 'stats', 'screenshots']

export const QUICK_ACTIONS = ['folder', 'screenshots', 'mods', 'ai', 'logs', 'verify', 'export', 'edit', 'new', 'servers', 'packs', 'versions', 'skins', 'docs'] as const
export type QuickActionId = (typeof QUICK_ACTIONS)[number]

/** What the big button does: play the selected profile, or join the server played last. */
export const PRIMARY_ACTIONS = ['play', 'lastServer'] as const
export type PrimaryAction = (typeof PRIMARY_ACTIONS)[number]

/** The small button next to it: the "More" menu, nothing, or any one quick action. */
export const SECONDARY_ACTIONS = ['menu', 'none', ...QUICK_ACTIONS] as const
export type SecondaryAction = (typeof SECONDARY_ACTIONS)[number]

export interface HomeLayout {
  sections: HomeSectionId[]
  quick: QuickActionId[]
  primary: PrimaryAction
  secondary: SecondaryAction
}

export const DEFAULT_QUICK: QuickActionId[] = ['folder', 'screenshots', 'mods']

/** The page as it was before it became editable: launch card, then the profiles. */
export const defaultHome = (): HomeLayout => ({ sections: ['hero', 'packs'], quick: [...DEFAULT_QUICK], primary: 'play', secondary: 'menu' })

const pick = <T extends string>(list: readonly T[], raw: unknown): T[] => {
  if (!Array.isArray(raw)) return []
  const out: T[] = []
  for (const v of raw) if (typeof v === 'string' && (list as readonly string[]).includes(v) && !out.includes(v as T)) out.push(v as T)
  return out
}
const one = <T extends string>(list: readonly T[], raw: unknown, fallback: T): T => ((list as readonly string[]).includes(raw as string) ? (raw as T) : fallback)

/** Anything read from disk or from the window becomes a valid layout: unknown ids dropped, duplicates removed, the launch card always present. */
export function normalizeHome(raw: unknown): HomeLayout {
  const base = defaultHome()
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Record<string, unknown>
  let sections = pick(HOME_SECTIONS, r.sections)
  if (!Array.isArray(r.sections)) sections = base.sections
  if (!sections.includes('hero')) sections = ['hero', ...sections]
  return {
    sections,
    quick: Array.isArray(r.quick) ? pick(QUICK_ACTIONS, r.quick) : base.quick,
    primary: one(PRIMARY_ACTIONS, r.primary, base.primary),
    secondary: one(SECONDARY_ACTIONS, r.secondary, base.secondary)
  }
}

export const sameHome = (a: HomeLayout, b: HomeLayout) => JSON.stringify(a) === JSON.stringify(b)
