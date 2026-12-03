import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { ensureInServerList, listServerAddresses } from '../src/main/serverlist.ts'

const dir = () => mkdtempSync(join(tmpdir(), 'servers-'))

test('creates servers.dat when the game has none', () => {
  const d = dir()
  assert.equal(ensureInServerList(d, { name: 'My server', address: 'play.example.net' }), true)
  assert.deepEqual(listServerAddresses(d), ['play.example.net'])
})

test('does not add the same server twice, whatever the spelling', () => {
  const d = dir()
  ensureInServerList(d, { name: 'A', address: 'Play.Example.net' })
  assert.equal(ensureInServerList(d, { name: 'A', address: 'play.example.net:25565' }), false)
  assert.equal(ensureInServerList(d, { name: 'B', address: 'play.example.net:25566' }), true)
  assert.deepEqual(listServerAddresses(d), ['Play.Example.net', 'play.example.net:25566'])
})

// a servers.dat as the game writes it: root "" { servers: [ { ip, name, icon, acceptTextures: 1b, hidden: 0b } ] }
function gameFile(): Buffer {
  const s = (v: string) => { const b = Buffer.from(v, 'utf8'); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]) }
  const named = (id: number, name: string) => Buffer.concat([Buffer.from([id]), s(name)])
  const entry = Buffer.concat([
    named(8, 'ip'), s('mc.hypixel.net'),
    named(8, 'name'), s('Hypixel'),
    named(8, 'icon'), s('iVBORw0KGgo='),
    named(1, 'acceptTextures'), Buffer.from([1]),
    named(1, 'hidden'), Buffer.from([0]),
    Buffer.from([0])
  ])
  const n = Buffer.alloc(4); n.writeInt32BE(1)
  return Buffer.concat([Buffer.from([10]), s(''), named(9, 'servers'), Buffer.from([10]), n, entry, Buffer.from([0])])
}

test("keeps the player's own entries and their extra fields untouched", () => {
  const d = dir()
  const original = gameFile()
  writeFileSync(join(d, 'servers.dat'), original)
  assert.equal(ensureInServerList(d, { name: 'Mine', address: 'my.server.org' }), true)
  assert.deepEqual(listServerAddresses(d), ['mc.hypixel.net', 'my.server.org'])
  const after = readFileSync(join(d, 'servers.dat'))
  // the old entry's bytes are still there, byte for byte
  assert.ok(after.includes(original.subarray(original.indexOf(Buffer.from('iVBOR')) - 8, original.length - 1)))
})

test('writes names the game can read back (emoji as surrogate pairs, not 4-byte UTF-8)', () => {
  const d = dir()
  ensureInServerList(d, { name: 'Мой сервер 🍎', address: 'apple.example.net' })
  const raw = readFileSync(join(d, 'servers.dat'))
  assert.equal(raw.includes(Buffer.from('🍎', 'utf8')), false)
  assert.ok(raw.includes(Buffer.from([0xed, 0xa0, 0xbc, 0xed, 0xbd, 0x8e])))
})

test('an unreadable file is never overwritten', () => {
  const d = dir()
  writeFileSync(join(d, 'servers.dat'), Buffer.from([1, 2, 3, 4, 5]))
  assert.throws(() => ensureInServerList(d, { name: 'x', address: 'a.b.c' }))
  assert.deepEqual([...readFileSync(join(d, 'servers.dat'))], [1, 2, 3, 4, 5])
})
