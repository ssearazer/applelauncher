import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hoursText, playStats } from '../src/shared/stats.ts'

const H = 3_600_000
const now = new Date(2026, 11, 17, 20, 0).getTime()
const at = (d: number, h = 18) => new Date(2026, 11, d, h).getTime()
const list = [
  { at: at(17), dur: 2 * H, instanceId: 'a', name: 'pvp' },
  { at: at(16), dur: H, instanceId: 'b', name: 'Fabric' },
  { at: at(15), dur: 3 * H, instanceId: 'a', name: 'pvp new' },
  { at: new Date(2026, 10, 20).getTime(), dur: 5 * H, instanceId: 'b', name: 'Fabric' }
]

test('stats per pack, month, streak', () => {
  const s = playStats(list, now)
  assert.equal(s.total, 11 * H)
  assert.deepEqual(s.packs.map((p) => [p.id, p.name, p.ms / H]), [['b', 'Fabric', 6], ['a', 'pvp', 5]])
  assert.equal(s.longest?.dur, 5 * H)
  assert.equal(s.month.ms, 6 * H)
  assert.equal(s.month.prev, 5 * H)
  assert.equal(s.month.top, 'pvp')  // the newest name of that pack
  assert.equal(s.month.days, 3)
  assert.equal(s.streak, 3)
  assert.equal(s.weekdays.reduce((a, b) => a + b), 11 * H)
})

test('hours text', () => {
  assert.equal(hoursText(200 * 60000), '3 ч 20 мин')
  assert.equal(hoursText(45 * 60000, 'en'), '45 min')
  assert.equal(hoursText(10), '< 1 мин')
})
