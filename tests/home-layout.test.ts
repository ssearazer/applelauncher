import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_QUICK, defaultHome, normalizeHome, sameHome } from '../src/shared/home-layout.ts'
import { gameVersionOf, parseAddress, versionFits } from '../src/shared/servers.ts'

test('normalizeHome falls back to the classic layout for anything unusable', () => {
  assert.deepEqual(normalizeHome(undefined), defaultHome())
  assert.deepEqual(normalizeHome('nope'), defaultHome())
  assert.deepEqual(normalizeHome(null), defaultHome())
  assert.deepEqual(defaultHome().sections, ['hero', 'packs'])
})

test('normalizeHome drops unknown and repeated ids and keeps the launch card', () => {
  const h = normalizeHome({ sections: ['packs', 'servers', 'packs', 'bogus', 42], quick: ['mods', 'mods', 'x'], primary: 'fly', secondary: 'servers' })
  assert.deepEqual(h.sections, ['hero', 'packs', 'servers'])
  assert.deepEqual(h.quick, ['mods'])
  assert.equal(h.primary, 'play')
  assert.equal(h.secondary, 'servers')
})

test('normalizeHome keeps the order the player chose, even with the launch card in the middle', () => {
  const h = normalizeHome({ sections: ['news', 'hero', 'stats'], quick: [], primary: 'lastServer', secondary: 'none' })
  assert.deepEqual(h.sections, ['news', 'hero', 'stats'])
  assert.deepEqual(h.quick, [])
  assert.equal(h.primary, 'lastServer')
  assert.equal(h.secondary, 'none')
})

test('a missing quick list gets the default buttons, an empty one stays empty', () => {
  assert.deepEqual(normalizeHome({ sections: ['hero'] }).quick, DEFAULT_QUICK)
  assert.deepEqual(normalizeHome({ sections: ['hero'], quick: [] }).quick, [])
})

test('sameHome compares layouts by content', () => {
  assert.ok(sameHome(defaultHome(), normalizeHome(defaultHome())))
  assert.ok(!sameHome(defaultHome(), normalizeHome({ sections: ['hero', 'packs', 'news'] })))
})

test('parseAddress understands hosts, ports and ipv6', () => {
  assert.deepEqual(parseAddress('play.example.net'), { host: 'play.example.net', port: 25565, explicit: false })
  assert.deepEqual(parseAddress(' 192.168.1.5:25566 '), { host: '192.168.1.5', port: 25566, explicit: true })
  assert.deepEqual(parseAddress('[::1]:25570'), { host: '::1', port: 25570, explicit: true })
  assert.deepEqual(parseAddress('localhost'), { host: 'localhost', port: 25565, explicit: false })
})

test('parseAddress refuses what is not an address', () => {
  for (const bad of ['', ' ', 'a b', 'host:0', 'host:70000', 'host:abc', '-bad.com', 'ho$t', 'http://x.com', 'a..b', '[abc]', ':25565']) assert.equal(parseAddress(bad), undefined, bad)
})

test('gameVersionOf and versionFits read the version out of a server version string', () => {
  assert.equal(gameVersionOf('Paper 1.21.1'), '1.21.1')
  assert.equal(gameVersionOf('1.20.4'), '1.20.4')
  assert.equal(gameVersionOf('Velocity 1.7.2-1.21.4'), '1.7.2')
  assert.equal(gameVersionOf('BungeeCord'), undefined)
  assert.equal(gameVersionOf(undefined), undefined)
  assert.ok(versionFits('1.21.1', 'Paper 1.21.1'))
  assert.ok(versionFits('1.21', 'Spigot 1.21.0'))
  assert.ok(!versionFits('1.20.4', 'Paper 1.21.1'))
  assert.ok(!versionFits('1.21.1', undefined))
})
