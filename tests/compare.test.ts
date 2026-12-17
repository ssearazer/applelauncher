import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareMods } from '../src/shared/compare.ts'

test('mods compared by project, then by title', () => {
  const a = [{ file: 'sodium-1.jar', title: 'Sodium', projectId: 'AANobbMI', source: 'modrinth' }, { file: 'x.jar', title: 'My Mod' }, { file: 'iris.jar', title: 'Iris', projectId: 'YL57xq9U', source: 'modrinth' }]
  const b = [{ file: 'sodium-2.jar', title: 'Sodium', projectId: 'AANobbMI', source: 'modrinth' }, { file: 'y.jar', title: 'my-mod' }, { file: 'jade.jar', title: 'Jade', projectId: 'nvQzSEkH', source: 'modrinth' }]
  const r = compareMods(a, b)
  assert.deepEqual(r.onlyA.map((m) => m.title), ['Iris'])
  assert.deepEqual(r.onlyB.map((m) => m.title), ['Jade'])
  assert.deepEqual(r.both.map((m) => m.title), ['My Mod', 'Sodium'])
})
