import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fold, rankText } from '../src/shared/search.ts'
import { FAQ_EN, FAQ_RU } from '../src/shared/docs-faq.ts'
import { accentTooFaint, cleanCustom, customSpec, parseThemeCode, themeCode } from '../src/shared/themes.ts'

const q = (x: [number, string, string, string]) => x[2]
const a = (x: [number, string, string, string]) => x[3]

test('fold ignores case and ё', () => {
  assert.equal(fold('ЁЛКА Ёж'), 'елка еж')
})

test('every word must match; title beats body', () => {
  const items = [{ t: 'Как установить моды', b: '' }, { t: 'Сборки', b: 'моды ставятся в один клик, установить можно' }, { t: 'Серверы', b: '' }]
  const r = rankText(items, 'установить моды', (x) => x.t, (x) => x.b)
  assert.deepEqual(r.map((x) => x.t), ['Как установить моды', 'Сборки'])
  assert.deepEqual(rankText(items, '  ', (x) => x.t), [])
})

test('the documentation questions are searchable in both languages', () => {
  assert.equal(FAQ_RU.length, 104)
  assert.equal(FAQ_EN.length, FAQ_RU.length)
  assert.ok(rankText(FAQ_RU, 'бесплатный', q, a).length > 0)
  assert.ok(rankText(FAQ_EN, 'free', q, a).length > 0)
  assert.ok(FAQ_RU.every((x, i) => x[0] === i + 1 && x[2] && x[3]))
})

test('custom theme repairs bad values and keeps text readable', () => {
  assert.deepEqual(cleanCustom({ dark: 'x', bg: 'red', accent: '#ABCDEF', glow: 1, extra: 1 }), { dark: true, bg: '#101418', accent: '#abcdef', glow: true })
  // a very light background on the dark base is pulled darker, and the other way round
  const dark = customSpec({ dark: true, bg: '#f0f0f0', accent: '#ffd60a', glow: false })
  assert.notEqual(dark.bg, '#f0f0f0')
  assert.equal(dark.accentFg, '#111114')
  const light = customSpec({ dark: false, bg: '#000000', accent: '#0a84ff', glow: true })
  assert.notEqual(light.bg, '#000000')
  assert.equal(light.accentFg, '#ffffff')
  assert.match(light.image ?? '', /radial-gradient/)
})

test('custom theme share code round-trips and rejects junk', () => {
  const c = { dark: false, bg: '#f4f6f8', accent: '#bf5af2', glow: false }
  const code = themeCode(c)
  assert.equal(code, 'ALT1-LF4F6F8-BF5AF2-0')
  assert.deepEqual(parseThemeCode(' alt1-lf4f6f8-bf5af2-0 '), c)
  assert.equal(parseThemeCode('ALT1-X000000-000000-1'), undefined)
  assert.equal(parseThemeCode('ALS1-whatever'), undefined)
})

test('an accent that melts into the background is flagged', () => {
  assert.equal(accentTooFaint({ dark: true, bg: '#101418', accent: '#292929', glow: true }), true)
  assert.equal(accentTooFaint({ dark: true, bg: '#101418', accent: '#5ac8fa', glow: true }), false)
})
