import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCloud, packKey, parseCloud, pickCloudSettings } from '../src/shared/cloud.ts'
import type { SharedPack } from '../src/shared/pack-share.ts'

const pack = (name: string, mods: number): SharedPack => ({
  format: 'applepack', version: 1, name, minecraft: '1.21.4', loader: 'fabric',
  mods: Array.from({ length: mods }, (_, i) => ({ source: 'modrinth' as const, projectId: `p${i}`, versionId: `v${i}`, title: `Mod ${i}` }))
})

test('only settings that make sense on another computer go to the cloud', () => {
  const s = pickCloudSettings({ theme: 'dark', memory: 4096, jvmArgs: '-javaagent:evil.jar', javaPath: 'C:/java', aiKey: 'sk-or-secret', supporterCode: 'ALS1-x', gameDir: 'D:/mc', heroStyle: 'aurora' })
  assert.deepEqual(s, { theme: 'dark', memory: 4096, heroStyle: 'aurora' })
  assert.equal(pickCloudSettings({ heroStyle: 'custom' }).heroStyle, undefined)
})

test('a copy that is too big drops the biggest profiles first', () => {
  const { data, left } = buildCloud({}, [], [pack('Small', 2), pack('Huge', 400), pack('Mid', 20)], 8_000)
  assert.deepEqual(left, ['Huge'])
  assert.deepEqual(data.packs.map((p) => p.name), ['Small', 'Mid'])
})

test('a copy from the server is checked before use', () => {
  const raw = {
    v: 1,
    settings: { theme: 'dark', aiKey: 'injected', javaPath: 'C:/evil.exe', jvmArgs: '-XX:OnError=calc.exe' },
    servers: [{ name: 'Good', address: 'play.example.net' }, { name: 'Bad', address: 'not an address!' }, { name: 1, address: 'x' }],
    packs: [pack('Ok', 1), { format: 'applepack', version: 1, name: 'Broken', minecraft: '1.21', loader: 'nope', mods: [] }]
  }
  const d = parseCloud(raw)!
  assert.deepEqual(d.settings, { theme: 'dark' })
  assert.deepEqual(d.servers.map((s) => s.name), ['Good'])
  assert.deepEqual(d.packs.map((p) => p.name), ['Ok'])
  assert.equal(parseCloud({ v: 2 }), undefined)
  assert.equal(parseCloud(null), undefined)
})

test('the same profile is recognised by name, version and loader', () => {
  assert.equal(packKey({ name: ' My Pack ', minecraft: '1.21.4', loader: 'fabric' }), packKey({ name: 'my pack', minecraft: '1.21.4', loader: 'fabric' }))
  assert.notEqual(packKey({ name: 'A', minecraft: '1.21.4', loader: 'fabric' }), packKey({ name: 'A', minecraft: '1.21.4', loader: 'forge' }))
})
