// A launcher made in the builder: which sections it has and how it looks. null in AppleLauncher itself.
import { useSyncExternalStore } from 'react'
import { APPLE_LOOK, BRAND_FEATURES, type BrandFeature, type Look } from '../../shared/brand'

export const brand = window.api.brand

// pages without a button of their own belong to a section
const OWNER: Record<string, string> = { versions: 'packs', screenshots: 'packs' }

/** Whether a page is part of this launcher (AppleLauncher has them all; the builder itself is only in AppleLauncher). */
export function pageOn(page: string): boolean {
  if (page === 'builder') return !brand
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
export function applyLook(look?: { accent?: string; css?: string; background?: string; theme?: 'dark' | 'light' }): void {
  let el = document.getElementById('brand-look') as HTMLStyleElement | null
  const l = look ?? (brand ? { accent: brand.accent, css: brand.css, background: brand.background, theme: brand.theme } : undefined)
  if (!l) return void el?.remove()
  if (!el) {
    el = document.createElement('style')
    el.id = 'brand-look'
  }
  const accent = l.accent && /^#[0-9a-f]{6}$/i.test(l.accent) ? `:root{--accent:${l.accent} !important;--accent-fg:${textOn(l.accent)} !important}\n` : ''
  // a picture behind the window, dimmed so text on it stays readable
  const shade = l.theme === 'light' ? 'rgba(255,255,255,.72)' : 'rgba(0,0,0,.62)'
  const bg = l.background ? `.app-shell{background-image:linear-gradient(${shade},${shade}),url("${l.background}") !important;background-size:cover !important;background-position:center !important}\n.app-shell aside{background:color-mix(in srgb,var(--surface) 78%,transparent) !important}\n` : ''
  el.textContent = accent + bg + (l.css ?? '')
  // last in <head>, so it wins over the launcher's own styles
  document.head.appendChild(el)
}

/* ---------- the window's frame: menu position, corners, font, size, home ---------- */
let preview: Look | undefined
const subs = new Set<() => void>()

/** The look in force: the builder's preview, else this launcher's own (AppleLauncher's for AppleLauncher). */
export const currentLook = (): Look => preview ?? brand?.look ?? APPLE_LOOK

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
