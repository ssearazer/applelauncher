// A launcher made in the builder: which sections it has and how it looks. null in AppleLauncher itself.
import { BRAND_FEATURES, type BrandFeature } from '../../shared/brand'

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
export function applyLook(look?: { accent?: string; css?: string }): void {
  let el = document.getElementById('brand-look') as HTMLStyleElement | null
  const l = look ?? (brand ? { accent: brand.accent, css: brand.css } : undefined)
  if (!l) return void el?.remove()
  if (!el) {
    el = document.createElement('style')
    el.id = 'brand-look'
  }
  const accent = l.accent && /^#[0-9a-f]{6}$/i.test(l.accent) ? `:root{--accent:${l.accent} !important;--accent-fg:${textOn(l.accent)} !important}\n` : ''
  el.textContent = accent + (l.css ?? '')
  // last in <head>, so it wins over the launcher's own styles
  document.head.appendChild(el)
}
