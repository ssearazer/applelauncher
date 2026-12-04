import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarTheme } from '../src/shared/season-auto.ts'

const at = (m: number, d: number, dark = false) => calendarTheme(new Date(2026, m - 1, d), dark)

test('holiday themes around New Year and Halloween', () => {
  assert.equal(at(12, 20).theme, 'newyear')
  assert.equal(at(1, 10).theme, 'newyear')
  assert.equal(at(1, 11).theme, 'winter')
  assert.equal(at(10, 31).theme, 'halloween')
  assert.equal(at(11, 3).theme, 'autumn')
})

test('seasons follow the months and winter keeps dark preference', () => {
  assert.deepEqual(at(2, 1, true), { theme: 'winter-night', season: 'winter' })
  assert.equal(at(4, 1).theme, 'spring')
  assert.equal(at(7, 1).theme, 'summer')
  assert.equal(at(9, 15).theme, 'autumn')
})
