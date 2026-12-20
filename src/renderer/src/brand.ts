// A launcher made in the builder: which sections it has and how it looks. null in AppleLauncher itself.
import { useSyncExternalStore } from 'react'
import { APPLE_LOOK, BRAND_FEATURES, type BrandFeature, type Look } from '../../shared/brand'
import { styleCss, type UiStyle } from '../../shared/style'
import type { MyTheme } from '../../shared/mythemes'

/** An icon for a launcher whose maker chose none: the first letter of its name on its main colour (PNG data URL). */
export function letterIcon(name: string, accent: string, size = 256): string {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  if (!g) return ''
  const r = size * 0.22
  const grad = g.createLinearGradient(0, 0, size, size)
  grad.addColorStop(0, accent)
  grad.addColorStop(1, shade(accent, -0.35))
  g.fillStyle = grad
  g.beginPath()
  g.roundRect(0, 0, size, size, r)
  g.fill()
  const words = name.trim().split(/\s+/).filter(Boolean)
  const text = (words.length > 1 ? words[0][0] + words[1][0] : [...(words[0] ?? '?')][0]).toUpperCase()
  g.fillStyle = textOn(accent)
  g.font = `700 ${size * (text.length > 1 ? 0.42 : 0.56)}px "Segoe UI", system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, size / 2, size * 0.53)
  return c.toDataURL('image/png')
}

/** A colour made lighter (amount > 0) or darker (amount < 0). */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('')}`
}

const given = window.api.brand
// launchers made before every launcher got an icon still show their own letter, never AppleLauncher's apple
export const brand = given && !given.icon ? { ...given, icon: letterIcon(given.name, given.accent) } : given

// pages without a button of their own belong to a section
const OWNER: Record<string, string> = { versions: 'packs', screenshots: 'packs' }

/** Whether a page is part of this launcher (AppleLauncher has them all; the builder itself is only in AppleLauncher). */
export function pageOn(page: string): boolean {
  if (page === 'builder' || page === 'themes') return !brand
  if (!brand) return true
  const p = OWNER[page] ?? page
  return !(BRAND_FEATURES as readonly string[]).includes(p) || brand.features.includes(p as BrandFeature)
}

/** Readable text colour on top of a colour: black on light ones, white on dark ones. */
export function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const l = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return l > 0.4 ? '#000000' : '#ffffff'
}

/**
 * Puts a brand's colour and design on the window. Called at start for a made launcher, and by the builder to try a
 * design on AppleLauncher itself (calling it with nothing puts the window back as it was).
 */
export function applyLook(look?: { accent?: string; css?: string; background?: string; theme?: 'dark' | 'light'; style?: UiStyle }): void {
  let el = document.getElementById('brand-look') as HTMLStyleElement | null
  const l = look ?? (brand ? { accent: brand.accent, css: brand.css, background: brand.background, theme: brand.theme, style: brand.style } : own)
  if (!l) return void el?.remove()
  if (!el) {
    el = document.createElement('style')
    el.id = 'brand-look'
  }
  const accent = l.accent && /^#[0-9a-f]{6}$/i.test(l.accent) ? `:root{--accent:${l.accent} !important;--accent-fg:${textOn(l.accent)} !important}\n` : ''
  // a picture behind the window, dimmed so text on it stays readable
  const shade = l.theme === 'light' ? 'rgba(255,255,255,.72)' : 'rgba(0,0,0,.62)'
  const bg = l.background ? `.app-shell{background-image:linear-gradient(${shade},${shade}),url("${l.background}") !important;background-size:cover !important;background-position:center !important}\n.app-shell aside{background:color-mix(in srgb,var(--surface) 78%,transparent) !important}\n` : ''
  el.textContent = accent + bg + styleCss(l.style, !!l.background) + '\n' + (l.css ?? '')
  // last in <head>, so it wins over the launcher's own styles; the player's own fine-tuning goes after it
  document.head.appendChild(el)
  const mine = document.getElementById('ui-style')
  if (mine) document.head.appendChild(mine)
}

/** The player's own fine-tuning of the window (Settings → Interface), on top of everything else. */
export function applyUserStyle(style: UiStyle | undefined): void {
  let el = document.getElementById('ui-style') as HTMLStyleElement | null
  const css = styleCss(style, !!brand?.background)
  if (!css) return void el?.remove()
  if (!el) {
    el = document.createElement('style')
    el.id = 'ui-style'
  }
  el.textContent = css
  document.head.appendChild(el)
}

/* ---------- the window's frame: menu position, corners, font, size, home ---------- */
let preview: Look | undefined
const subs = new Set<() => void>()

/** The look in force: the builder's preview, else this launcher's own (AppleLauncher's for AppleLauncher, or the supporter's own theme). */
export const currentLook = (): Look => preview ?? brand?.look ?? own?.look ?? APPLE_LOOK

/** A supporter's own theme of AppleLauncher (Мои темы); never in a made launcher. */
let own: (MyTheme & { css?: string }) | undefined
export function setOwnTheme(t: MyTheme | undefined): void {
  if (brand || JSON.stringify(t) === JSON.stringify(own)) return
  own = t
  applyLookAttrs()
  subs.forEach((f) => f())
  if (!preview) applyLook()
}

/** Corners, font and size are plain attributes on <html> that styles.css reads. */
export function applyLookAttrs(): void {
  const l = currentLook()
  const r = document.documentElement
  r.dataset.corners = l.corners
  r.dataset.font = l.font
  r.dataset.density = l.density
}

/** The builder shows a look on this very window while it is being chosen; nothing puts it back. */
export function previewLook(l: Look | undefined): void {
  preview = l
  applyLookAttrs()
  subs.forEach((f) => f())
}

export function useLook(): Look {
  return useSyncExternalStore((cb) => (subs.add(cb), () => void subs.delete(cb)), currentLook)
}

/** Dark or light while «Мои темы» shows a theme that is not saved yet; App picks it over the settings. */
let studioMode: 'dark' | 'light' | undefined
const modeSubs = new Set<() => void>()
export function setStudioMode(m: 'dark' | 'light' | undefined): void {
  studioMode = m
  modeSubs.forEach((f) => f())
}
export function useStudioMode(): 'dark' | 'light' | undefined {
  return useSyncExternalStore((cb) => (modeSubs.add(cb), () => void modeSubs.delete(cb)), () => studioMode)
}
