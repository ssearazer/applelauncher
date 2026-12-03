import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RECENT_MAX, existing, launchedAt, moveSelection, normalizeFavorites, normalizeRecent, pushRecent, removeRecent, searchByName, toggleFavorite } from '../src/shared/library.ts'

test('pushRecent puts the launch first and never repeats a profile', () => {
  let r = pushRecent([], 'a', 1)
  r = pushRecent(r, 'b', 2)
  r = pushRecent(r, 'a', 3)
  r = pushRecent(r, 'a', 4)
  r = pushRecent(r, 'a', 5)
  assert.deepEqual(r, [{ id: 'a', at: 5 }, { id: 'b', at: 2 }])
})

test('pushRecent keeps at most five entries', () => {
  let r: { id: string; at: number }[] = []
  for (let i = 0; i < 9; i++) r = pushRecent(r, `p${i}`, i)
  assert.equal(r.length, RECENT_MAX)
  assert.deepEqual(r.map((x) => x.id), ['p8', 'p7', 'p6', 'p5', 'p4'])
})

test('removeRecent takes only that profile out', () => {
  assert.deepEqual(removeRecent([{ id: 'a', at: 2 }, { id: 'b', at: 1 }], 'a'), [{ id: 'b', at: 1 }])
})

test('toggleFavorite pins at the end and unpins without touching the order', () => {
  let f = toggleFavorite([], 'mc')
  f = toggleFavorite(f, 'discord')
  f = toggleFavorite(f, 'x')
  assert.deepEqual(f, ['mc', 'discord', 'x'])
  assert.deepEqual(toggleFavorite(f, 'discord'), ['mc', 'x'])
})

test('existing drops deleted profiles and duplicates, keeping the order', () => {
  assert.deepEqual(existing(['b', 'gone', 'a', 'b'], new Set(['a', 'b']), (x) => x), ['b', 'a'])
})

test('normalizeRecent and normalizeFavorites repair anything from disk', () => {
  assert.deepEqual(normalizeRecent('x'), [])
  assert.deepEqual(normalizeRecent([{ id: 'a', at: 1 }, { id: 'a', at: 5 }, { id: 3 }, null, { id: 'b', at: 2 }]), [{ id: 'a', at: 5 }, { id: 'b', at: 2 }])
  assert.deepEqual(normalizeFavorites(['a', 1, 'a', 'b']), ['a', 'b'])
  assert.deepEqual(normalizeFavorites(undefined), [])
})

test('searchByName ignores case and ranks names that start with the query first', () => {
  const items = [{ name: 'Discord' }, { name: 'Minecraft' }, { name: 'My mine pack' }, { name: 'Steam' }]
  assert.deepEqual(searchByName(items, 'mine').map((i) => i.name), ['Minecraft', 'My mine pack'])
  assert.deepEqual(searchByName(items, 'CORD').map((i) => i.name), ['Discord'])
  assert.deepEqual(searchByName(items, '   '), [])
  assert.deepEqual(searchByName(items, 'zzz'), [])
})

test('moveSelection wraps around', () => {
  assert.equal(moveSelection(0, -1, 3), 2)
  assert.equal(moveSelection(2, 1, 3), 0)
  assert.equal(moveSelection(0, 1, 0), 0)
})

test('launchedAt says today, yesterday or the date', () => {
  const now = new Date(2026, 11, 3, 18, 0).getTime()
  assert.equal(launchedAt(new Date(2026, 11, 3, 14, 30).getTime(), now, 'ru'), 'Сегодня в 14:30')
  assert.equal(launchedAt(new Date(2026, 11, 2, 9, 5).getTime(), now, 'ru'), 'Вчера в 09:05')
  assert.equal(launchedAt(new Date(2026, 11, 3, 14, 30).getTime(), now, 'en'), 'Today at 14:30')
  assert.match(launchedAt(new Date(2026, 10, 20, 9, 5).getTime(), now, 'ru'), /20 нояб/)
})
