// 2.1.1: a supporter's own designs for AppleLauncher itself, made with the builder's Design tools:
// menu position, home screen, corners, font, size, colours, a background picture and the fine-tuning.
import { APPLE_LOOK, normalizeLook, safeBackground, safeCss, type Look } from './brand'
import { normalizeStyle, type UiStyle } from './style'

export interface MyTheme {
  id: string
  name: string
  look: Look
  accent: string
  theme: 'dark' | 'light'
  background?: string
  style?: UiStyle
  /** an AI-written design on top (checked by safeCss) */
  css?: string
}

export const MAX_MY_THEMES = 10
const HEX = /^#[0-9a-f]{6}$/i

export function newMyTheme(name: string): MyTheme {
  return { id: Math.random().toString(36).slice(2, 10), name, look: { ...APPLE_LOOK }, accent: '#0a84ff', theme: 'dark' }
}

export function cleanMyTheme(raw: unknown): MyTheme | undefined {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (typeof r.id !== 'string' || !/^[a-z0-9]{4,16}$/.test(r.id)) return undefined
  const style = normalizeStyle(r.style)
  return {
    id: r.id,
    name: (typeof r.name === 'string' ? r.name.trim().slice(0, 40) : '') || 'Тема',
    look: normalizeLook(r.look),
    accent: typeof r.accent === 'string' && HEX.test(r.accent) ? r.accent : '#0a84ff',
    theme: r.theme === 'light' ? 'light' : 'dark',
    background: safeBackground(r.background),
    style: Object.keys(style).length ? style : undefined,
    css: typeof r.css === 'string' && r.css ? safeCss(r.css) || undefined : undefined
  }
}

export function cleanMyThemes(raw: unknown): MyTheme[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  return raw
    .map(cleanMyTheme)
    .filter((t): t is MyTheme => !!t && !seen.has(t.id) && !!seen.add(t.id))
    .slice(0, MAX_MY_THEMES)
}

/** A theme as a code to share: everything but the background picture, which is too big for a message. */
export function myThemeCode(t: MyTheme): string {
  const { name, look, accent, theme, style, css } = t
  return 'ALT1-' + btoa(unescape(encodeURIComponent(JSON.stringify({ name, look, accent, theme, style, css }))))
}

export function parseMyThemeCode(code: string): MyTheme | undefined {
  const m = code.trim().match(/^ALT1-([A-Za-z0-9+/=]{10,90000})$/)
  if (!m) return undefined
  try {
    const data = JSON.parse(decodeURIComponent(escape(atob(m[1])))) as Record<string, unknown>
    return cleanMyTheme({ ...data, id: newMyTheme('').id, background: undefined })
  } catch {
    return undefined
  }
}
