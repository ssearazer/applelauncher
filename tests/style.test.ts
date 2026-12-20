import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STYLE_FIELDS, STYLE_PRESETS, normalizeStyle, styleCss } from '../src/shared/style.ts'
import { normalizeBrand } from '../src/shared/brand.ts'

test('style: only known fields with allowed values are kept', () => {
  const s = normalizeStyle({ bg: '#AABBCC', text: 'red', btnRadius: 999, navWidth: 201.4, btnStyle: 'gradient', playStyle: 'evil', junk: 1, card: '#123456;}body{x' })
  assert.deepEqual(s, { bg: '#aabbcc', btnRadius: 24, navWidth: 201, btnStyle: 'gradient' })
  assert.deepEqual(normalizeStyle(null), {})
  assert.deepEqual(normalizeStyle('x'), {})
})

test('style: css is empty for no style and safe for every preset', () => {
  assert.equal(styleCss({}), '')
  assert.equal(styleCss(undefined), '')
  for (const p of STYLE_PRESETS) {
    assert.deepEqual(normalizeStyle(p.style), p.style, p.id)
    const css = styleCss(p.style)
    assert.ok(css.length > 0)
    assert.ok(!/url\(|@import|javascript:|expression\(/i.test(css), p.id)
  }
})

test('style: every field makes some css with a non-default value', () => {
  // second colours and the angle only shape a gradient chosen elsewhere
  for (const f of STYLE_FIELDS.filter((x) => !['accent2', 'bg2', 'bgAngle'].includes(x.key))) {
    const v = f.type === 'color' ? '#ff0000' : f.type === 'range' ? (f.def === f.max ? f.min : f.max) : f.options[f.options.length - 1][0]
    assert.ok(styleCss({ [f.key]: v }, f.key === 'bgDim' || f.key === 'bgBlur').length > 0, f.key)
  }
})

test('style: colours, buttons and the menu land on their hooks', () => {
  const css = styleCss({ bg: '#101010', btnRadius: 0, navWidth: 260, playGlow: 'pulse' })
  assert.match(css, /--bg:#101010 !important/)
  assert.match(css, /\[data-ui=btn\]\{border-radius:0px !important;\}/)
  assert.match(css, /\[data-ui=sidebar\]\[data-compact=false\]\{width:260px !important;\}/)
  assert.match(css, /@keyframes al-pulse/)
})

test('brand: style is kept for Electron launchers only', () => {
  assert.deepEqual(normalizeBrand({ name: 'A', base: 'electron', style: { btnRadius: 4, bad: 1 } }).style, { btnRadius: 4 })
  assert.equal(normalizeBrand({ name: 'A', base: 'rust', style: { btnRadius: 4 } }).style, undefined)
  assert.equal(normalizeBrand({ name: 'A', base: 'electron', style: {} }).style, undefined)
})
