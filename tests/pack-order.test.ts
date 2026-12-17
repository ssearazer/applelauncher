import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanFolder, compareVersions, groupPacks, normalizeFolders, sortPacks } from '../src/shared/pack-order.ts'

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const packs = [
  { id: id(1), name: 'Vanilla 26.3', minecraft: '26.3', lastPlayed: 100 },
  { id: id(2), name: 'pvp', minecraft: '1.21.11', lastPlayed: 300 },
  { id: id(3), name: 'Fabric 26.3', minecraft: '26.3', lastPlayed: 50 },
  { id: id(4), name: 'old', minecraft: '1.21.2', lastPlayed: 200 }
]

test('versions compare by number', () => {
  assert.ok(compareVersions('1.21.11', '1.21.2') > 0)
  assert.ok(compareVersions('26.3', '1.21.11') > 0)
  assert.equal(compareVersions('1.20', '1.20.0'), 0)
})

test('sorting keeps starred packs first', () => {
  assert.deepEqual(sortPacks(packs, 'recent', []).map((p) => p.name), ['pvp', 'old', 'Vanilla 26.3', 'Fabric 26.3'])
  assert.deepEqual(sortPacks(packs, 'name', [id(3)]).map((p) => p.name), ['Fabric 26.3', 'old', 'pvp', 'Vanilla 26.3'])
  assert.deepEqual(sortPacks(packs, 'version', []).map((p) => p.name), ['Fabric 26.3', 'Vanilla 26.3', 'pvp', 'old'])
})

test('folders: cleaned, grouped, loose packs first', () => {
  assert.equal(cleanFolder('  Сервера   и  тесты '), 'Сервера и тесты')
  assert.deepEqual(normalizeFolders({ [id(1)]: ' Тесты ', bad: 'x', [id(2)]: '' }), { [id(1)]: 'Тесты' })
  const g = groupPacks(sortPacks(packs, 'name', []), { [id(1)]: 'Тесты', [id(3)]: 'Тесты', [id(4)]: 'Архив' })
  assert.deepEqual(g.map((x) => [x.folder, x.packs.map((p) => p.name)]), [['', ['pvp']], ['Архив', ['old']], ['Тесты', ['Fabric 26.3', 'Vanilla 26.3']]])
})
