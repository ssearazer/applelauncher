import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_TRANSPARENCY, THEMES, THEME_GROUPS, THEME_IDS, isThemeId, nativePalette, themeDef, themeVars } from '../src/shared/themes.ts'

const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}
const hex = (s: string) => /^#[0-9a-f]{6}$/i.test(s)

test('every theme id has exactly one definition and a group', () => {
  assert.deepEqual(THEMES.map((t) => t.id).sort(), [...THEME_IDS].sort())
  for (const t of THEMES) assert.ok(THEME_GROUPS.includes(t.group), t.id)
  assert.ok(THEMES.length >= 30)
})

test('opaque themes keep text readable (WCAG AA)', () => {
  const bad: string[] = []
  const need = (id: string, what: string, got: number, min: number) => got < min && bad.push(`${id}: ${what} ${got.toFixed(2)} < ${min}`)
  for (const t of THEMES) {
    const v = t.vars
    if (!v || !hex(v.bg)) continue
    for (const layer of [v.bg, v.surface, v.card]) {
      need(t.id, `text on ${layer}`, ratio(v.text, layer), 7)
      need(t.id, `muted on ${layer}`, ratio(v.muted, layer), 4.5)
    }
    need(t.id, 'accent text', ratio(v.accentFg, v.accent), 4.5)
    // a filled control, its label is checked above; Discord's own blurple sits at ~2.7 on its grey
    need(t.id, 'accent on bg', ratio(v.accent, v.bg), 2.5)
  }
  assert.deepEqual(bad, [])
})

test('translucent themes stay readable on their solid fallback', () => {
  for (const t of THEMES.filter((x) => x.material)) {
    assert.ok(t.solid && hex(t.solid), t.id)
    assert.ok(ratio(t.vars!.text, t.solid!) >= 7, `${t.id}: text`)
    assert.ok(ratio(t.vars!.muted, t.solid!) >= 4.5, `${t.id}: muted`)
  }
})

test('unknown ids fall back to dark; system follows the OS', () => {
  assert.equal(isThemeId('nord'), true)
  assert.equal(isThemeId('hotdog'), false)
  assert.equal(themeDef('hotdog').id, 'dark')
  assert.equal(nativePalette('system', false, false).source, 'system')
  assert.equal(nativePalette('system', false, false).bg, '#ffffff')
})

test('the backdrop is used only where Windows supports it', () => {
  assert.equal(nativePalette('glass-dark', true, true).material, 'acrylic')
  assert.equal(nativePalette('glass-dark', true, true).bg, '#00000000')
  assert.equal(nativePalette('glass-dark', true, false).material, 'none')
  assert.equal(nativePalette('glass-dark', true, false).bg, '#17171c')
  assert.equal(nativePalette('mica-light', false, true).material, 'mica')
})

test('transparency scales the glass layers and leaves other themes alone', () => {
  const a = (s: string) => Number(/, ([\d.]+)\)$/.exec(s)![1])
  const solid = themeVars('glass-dark', 0)!
  const clear = themeVars('glass-dark', 1)!
  assert.ok(a(solid.bg) > 0.9 && a(clear.bg) < 0.15)
  assert.ok(a(themeVars('glass-dark', 0.5)!.bg) > a(clear.bg))
  assert.equal(themeVars('glass-dark', NaN)!.bg, themeVars('glass-dark', DEFAULT_TRANSPARENCY)!.bg)
  assert.equal(themeVars('nord', 1)!.bg, '#2e3440')
  assert.equal(themeVars('dark', 1), undefined)
})

test('the chosen window effect overrides the theme default only where a backdrop exists', () => {
  assert.equal(nativePalette('glass-dark', true, true, 'mica').material, 'mica')
  assert.equal(nativePalette('glass-dark', true, true, 'tabbed').material, 'tabbed')
  assert.equal(nativePalette('glass-dark', true, false, 'mica').material, 'none')
  assert.equal(nativePalette('dark', true, true, 'mica').material, 'none')
})
