import assert from 'node:assert/strict'
import { generateKeyPairSync, sign, verify } from 'node:crypto'
import { test } from 'node:test'
import { EPOCH, codeState, joinCode, makePayload, parseCode } from '../src/shared/supporter.ts'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const make = (days: number, now = Date.now(), id = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])) => {
  const payload = makePayload(id, days, now)
  return joinCode(payload, sign(null, payload, privateKey))
}
const check = (code: string, revoked = new Set<string>(), now = Date.now()) => {
  const p = parseCode(code)
  const ok = !!p && verify(null, p.payload, publicKey, p.signature)
  return codeState(p, ok, revoked, now)
}

test('a signed code is accepted and keeps its id and expiry', () => {
  const now = Date.UTC(2026, 11, 4)
  const code = make(30, now)
  assert.match(code, /^ALS1-[A-Za-z0-9_-]+$/)
  const p = parseCode(code)!
  assert.equal(p.id, '0102030405060708')
  assert.ok(p.expires > now + 29 * 86_400_000 && p.expires <= now + 31 * 86_400_000)
  assert.deepEqual(check(code, new Set(), now), { active: true, id: '0102030405060708', expires: p.expires })
})

test('a code without expiry never ends; spaces and line breaks are ignored', () => {
  const code = make(0)
  assert.equal(parseCode(code)!.expires, 0)
  const pasted = `  ${code.slice(0, 40)}\n${code.slice(40)} `
  assert.equal(check(pasted).active, true)
})

test('expired, revoked, tampered and foreign codes are refused', () => {
  const now = Date.UTC(2026, 11, 4)
  assert.equal((check(make(10, now), new Set(), now + 20 * 86_400_000) as { reason: string }).reason, 'expired')
  assert.equal((check(make(0), new Set(['0102030405060708'])) as { reason: string }).reason, 'revoked')
  const code = make(0)
  const flipped = code.slice(0, 10) + (code[10] === 'A' ? 'B' : 'A') + code.slice(11)
  assert.equal((check(flipped) as { reason: string }).reason, 'invalid')
  const other = generateKeyPairSync('ed25519').privateKey
  const payload = makePayload(Uint8Array.from([9, 9, 9, 9, 9, 9, 9, 9]), 0)
  assert.equal((check(joinCode(payload, sign(null, payload, other))) as { reason: string }).reason, 'invalid')
  assert.equal(parseCode('hello'), undefined)
  assert.equal(parseCode('ALS1-abc'), undefined)
})

test('expiry counter starts on 1 January 2026', () => {
  assert.equal(EPOCH, Date.UTC(2026, 0, 1))
})
