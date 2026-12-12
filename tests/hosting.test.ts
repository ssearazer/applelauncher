import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareMc, isReadyLine, memoryFor, parseProperties, patchProperties, playerEvent, recommend, starterSet } from '../src/shared/hosting.ts'

test('compareMc orders old, new and year-numbered versions', () => {
  assert.ok(compareMc('1.20.1', '1.21') < 0)
  assert.ok(compareMc('1.21.11', '1.21.4') > 0)
  assert.ok(compareMc('26.1', '1.21.11') > 0)
  assert.equal(compareMc('1.21', '1.21.0'), 0)
})

test('plugins pick Paper, with Purpur as the alternative', () => {
  const p = recommend({ minecraft: '1.21.4', content: 'plugins', players: 5 }, {})
  assert.equal(p.core, 'paper')
  assert.deepEqual(p.alternatives.slice(0, 1), ['purpur'])
})

test('a core with no build for the version is skipped', () => {
  const p = recommend({ minecraft: '1.21.4', content: 'plugins', players: 5 }, { paper: ['1.21.3'], purpur: ['1.21.4'] })
  assert.equal(p.core, 'purpur')
})

test('mods: light ones get Fabric, big ones NeoForge on new versions and Forge on old ones', () => {
  assert.equal(recommend({ minecraft: '1.21.1', content: 'mods', players: 5 }, {}).core, 'fabric')
  assert.equal(recommend({ minecraft: '1.21.1', content: 'mods', modStyle: 'content', players: 5 }, {}).core, 'neoforge')
  assert.equal(recommend({ minecraft: '1.20.1', content: 'mods', modStyle: 'content', players: 5 }, {}).core, 'forge')
  assert.equal(recommend({ minecraft: '1.20.1', content: 'mods', modStyle: 'neoforge', players: 5 }, { neoforge: ['1.21.1'] }).core, 'fabric')
})

test('mods and plugins: a hybrid where one exists, Paper with a warning where none does', () => {
  const sup = { mohist: ['1.20.1', '1.21.1'], youer: ['1.21.1'] }
  assert.equal(recommend({ minecraft: '1.20.1', content: 'both', players: 5 }, sup).core, 'mohist')
  assert.equal(recommend({ minecraft: '1.21.1', content: 'both', players: 5 }, sup).core, 'youer')
  const none = recommend({ minecraft: '1.21.4', content: 'both', players: 5 }, sup)
  assert.equal(none.core, 'paper')
  assert.equal(none.fallback, true)
})

test('memory grows with players and stays within half the RAM', () => {
  assert.equal(memoryFor('vanilla', 5), 2048)
  assert.equal(memoryFor('plugins', 20), 4096)
  assert.equal(memoryFor('mods', 40, 8192), 4096)
})

test('server.properties: patched in place, comments and unknown keys kept', () => {
  const text = '#Minecraft server properties\nmotd=A Minecraft Server\nserver-port=25565\nfoo=bar\n'
  const out = patchProperties(text, { 'server-port': '25570', pvp: 'false' })
  assert.equal(out, '#Minecraft server properties\nmotd=A Minecraft Server\nserver-port=25570\nfoo=bar\npvp=false\n')
  assert.deepEqual(parseProperties(out), { motd: 'A Minecraft Server', 'server-port': '25570', foo: 'bar', pvp: 'false' })
  assert.equal(patchProperties('', { motd: 'Hi' }), 'motd=Hi\n')
})

test('console lines: joins, leaves and the ready line', () => {
  assert.deepEqual(playerEvent('[14:05:40 INFO]: Steve joined the game'), { join: 'Steve' })
  assert.deepEqual(playerEvent('[14:05:40] [Server thread/INFO]: Alex_2 left the game'), { leave: 'Alex_2' })
  assert.deepEqual(playerEvent('[14:05:40 INFO]: <Steve> Bob joined the game'), {})
  assert.deepEqual(playerEvent('[14:05:40 INFO]: <Bob> ]: Steve joined the game'), {})
  assert.deepEqual(playerEvent('[14:05:40] [Server thread/INFO] [minecraft/MinecraftServer]: Steve joined the game'), { join: 'Steve' })
  // Paper with EssentialsX colors the line
  assert.deepEqual(playerEvent('[11:11:08 INFO]: \u001b[38;5;11mriffeds joined the game\u001b[0m'), { join: 'riffeds' })
  assert.deepEqual(playerEvent('[11:11:40 INFO]: \u001b[38;5;11mriffeds left the game\u001b[0m'), { leave: 'riffeds' })
  assert.ok(isReadyLine('[14:02:18 INFO]: Done (6.912s)! For help, type "help"'))
  assert.ok(!isReadyLine('Loading libraries'))
})

test('Fabric servers get Fabric API by default', () => {
  assert.ok(starterSet('fabric').some((s) => s.slug === 'fabric-api' && s.picked))
  assert.deepEqual(starterSet('vanilla'), [])
})
