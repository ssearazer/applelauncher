import { test } from 'node:test'
import assert from 'node:assert/strict'
import { APPLE_LOOK, brandId, brandProblems, exeName, modrinthId, normalizeBrand, normalizeLook, safeBackground, safeCss } from '../src/shared/brand.ts'

test('brand ids and exe names', () => {
  assert.equal(brandId('Мой Лаунчер'), 'moy-launcher')
  assert.equal(brandId('Craft 2'), 'craft-2')
  assert.equal(brandId('!!'), 'launcher-my')
  assert.equal(exeName('Super: Craft?'), 'Super Craft')
  assert.equal(exeName('...'), 'Launcher')
})

test('css from an AI is made safe', () => {
  const css = safeCss('Вот дизайн:\n```css\n@import url(https://x.y/a.css);\n:root{--accent:#f00;background:url(https://evil/x.png)}\n.a{background:url(data:image/png;base64,AAA)}</style><script>\n```')
  assert.ok(!css.includes('@import'))
  assert.ok(!css.includes('https://'))
  assert.ok(css.includes('data:image/png'))
  assert.ok(!css.includes('<'))
  assert.ok(css.includes('--accent:#f00'))
})

test('brand.json is normalized', () => {
  const b = normalizeBrand({ name: 'Craft', features: ['mods', 'hack'], auth: 'evil', accent: 'red', pack: { minecraft: '1.20.1', loader: 'fabric', modrinth: 'https://modrinth.com/modpack/fabulously-optimized' }, server: { address: 'play.x.net' } })
  assert.equal(b.id, 'craft')
  assert.deepEqual(b.features, ['mods'])
  assert.equal(b.auth, 'offline')
  assert.equal(b.accent, '#ff375f')
  assert.deepEqual(b.pack, { minecraft: '1.20.1', loader: 'fabric', modrinth: 'fabulously-optimized' })
  assert.deepEqual(b.server, { name: 'Craft', address: 'play.x.net' })
  assert.equal(modrinthId('bad id!'), '')
})

test('problems in plain words', () => {
  assert.equal(brandProblems(normalizeBrand({ name: 'Craft' })).length, 0)
  assert.equal(brandProblems(normalizeBrand({ name: 'MinecraftPro' })).length, 1)
  assert.equal(brandProblems(normalizeBrand({ name: 'Craft', auth: 'both' })).length, 1)
  assert.equal(brandProblems(normalizeBrand({ name: 'Craft', auth: 'both', msClientId: '00000000-0000-0000-0000-000000000000' })).length, 0)
})

test('look and background are checked', () => {
  assert.deepEqual(normalizeLook({ nav: 'dock', corners: 'blob', font: 'mono', intro: 'zoom' }), { ...APPLE_LOOK, nav: 'dock', font: 'mono', intro: 'zoom' })
  assert.equal(normalizeLook({ intro: 'apple' }).intro, 'reveal')
  assert.deepEqual(normalizeLook(null), APPLE_LOOK)
  assert.equal(safeBackground('data:image/jpeg;base64,AAAA'), 'data:image/jpeg;base64,AAAA')
  assert.equal(safeBackground('https://x.y/a.jpg'), undefined)
  assert.equal(normalizeBrand({ name: 'Craft', background: 'javascript:alert(1)' }).background, undefined)
})

test('a launcher in Rust, Python or C++ keeps only what it can do', () => {
  assert.equal(normalizeBrand({ name: 'Craft' }).base, 'electron')
  assert.equal(normalizeBrand({ name: 'Craft', base: 'go' }).base, 'electron')
  const b = normalizeBrand({ name: 'Craft', base: 'rust', features: ['packs', 'friends', 'servers', 'forum'] })
  assert.equal(b.base, 'rust')
  assert.deepEqual(b.features, ['packs', 'servers'])
  assert.deepEqual(normalizeBrand({ name: 'Craft', base: 'electron', features: ['friends'] }).features, ['friends'])
  assert.match(brandProblems(normalizeBrand({ name: 'Craft', base: 'cpp', pack: { minecraft: '1.20.1', loader: 'forge' } }))[0], /Forge/)
  assert.match(brandProblems(normalizeBrand({ name: 'Craft', base: 'python', pack: { minecraft: '1.20.1', loader: 'fabric', modrinth: 'fabulously-optimized' } }))[0], /Modrinth/)
  assert.deepEqual(brandProblems(normalizeBrand({ name: 'Craft', base: 'python', pack: { minecraft: '1.20.1', loader: 'quilt' } })), [])
})
