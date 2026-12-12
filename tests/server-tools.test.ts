import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { WORLD_RULES, crossed, eventQuestion, gameruleReply, levelType, parseEventQuestion, ruleFromGame, ruleName, ruleToGame, rulesFor } from '../src/shared/hosting.ts'

const rule = (id: string) => WORLD_RULES.find((r) => r.id === id)!

describe('world rules', () => {
  it('uses snake_case names from 1.21.11 and camelCase before', () => {
    assert.equal(ruleName(rule('keepInventory'), '1.21.11'), 'keep_inventory')
    assert.equal(ruleName(rule('keepInventory'), '1.20.4'), 'keepInventory')
    assert.equal(ruleName(rule('phantoms'), '1.21.11'), 'spawn_phantoms')
  })
  it('hides rules a version lacks', () => {
    assert.equal(ruleName(rule('pvp'), '1.20.4'), undefined)
    assert.equal(ruleName(rule('sleep'), '1.16.5'), undefined)
    assert.deepEqual(rulesFor('1.12.2'), [])
  })
  it('maps fire to a radius on new versions and inverts coordinates', () => {
    assert.equal(ruleToGame(rule('fire'), false, '1.21.11'), '0')
    assert.equal(ruleToGame(rule('fire'), true, '1.21.11'), '128')
    assert.equal(ruleToGame(rule('fire'), false, '1.20.1'), 'false')
    assert.equal(ruleToGame(rule('coords'), true, '1.21.11'), 'false')
    assert.equal(ruleFromGame(rule('coords'), 'true'), false)
    assert.equal(ruleFromGame(rule('fire'), '128'), true)
    assert.equal(ruleFromGame(rule('sleep'), '50'), 50)
  })
  it('reads the game reply, colored or not', () => {
    assert.deepEqual(gameruleReply('[12:00:00 INFO]: \u001b[0mGamerule keep_inventory is currently set to: false'), ['keep_inventory', 'false'])
    assert.equal(gameruleReply('Unknown command'), undefined)
  })
})

describe('schedule', () => {
  it('fires a planned time exactly once, across midnight too', () => {
    const at = (h: number, m: number, d = 12) => new Date(2026, 11, d, h, m, 0)
    assert.equal(crossed('18:00', at(17, 59), at(18, 0)), true)
    assert.equal(crossed('18:00', at(18, 0), at(18, 1)), false)
    assert.equal(crossed('00:00', at(23, 59, 12), at(0, 0, 13)), true)
    assert.equal(crossed('25:00', at(0, 0), at(23, 0)), false)
  })
})

describe('worlds and events', () => {
  it('names the world type by version', () => {
    assert.equal(levelType('flat', '1.21.11'), 'minecraft:flat')
    assert.equal(levelType('large_biomes', '1.16.5'), 'largeBiomes')
  })
  it('round-trips an event through the poll question', () => {
    const at = new Date(2026, 11, 20, 19, 30).getTime()
    const q = eventQuestion({ title: 'Строим замок', at })
    assert.deepEqual(parseEventQuestion(q), { title: 'Строим замок', at })
    assert.equal(parseEventQuestion('Какой мод добавить?'), undefined)
  })
})
