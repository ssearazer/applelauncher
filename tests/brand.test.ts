import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brandId, brandProblems, exeName, modrinthId, normalizeBrand, safeCss } from '../src/shared/brand.ts'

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
  assert.equal(b.accent, '#0a84ff')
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
