/**
 * Supporter codes. A code is 12 bytes of data signed with the developer's Ed25519 key, written as "ALS1-" + base64url.
 * The launcher only holds the public key, so it can check a code but nobody can make one without the private key.
 * Data: version (1 byte) | id (8 bytes) | expiry in days since 2026-01-01, 0 = never (2 bytes) | tier (1 byte).
 * Pure parsing here; the signature is checked in the main process (main/supporter.ts) with node:crypto.
 */

export const CODE_PREFIX = 'ALS1-'
export const PAYLOAD_BYTES = 12
export const SIGNATURE_BYTES = 64
/** Day 0 of the expiry counter. */
export const EPOCH = Date.UTC(2026, 0, 1)
const DAY = 86_400_000

export interface ParsedCode {
  /** 16 hex characters, used to revoke a code */
  id: string
  tier: number
  /** ms timestamp, 0 = never expires */
  expires: number
  payload: Uint8Array
  signature: Uint8Array
}

const b64urlDecode = (s: string): Uint8Array | undefined => {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return undefined
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  try {
    const bin = atob(b64)
    return Uint8Array.from(bin, (c) => c.charCodeAt(0))
  } catch {
    return undefined
  }
}

export const b64urlEncode = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Splits a pasted code (spaces and line breaks ignored) into its data and signature. Undefined when it is not a code. */
export function parseCode(input: string): ParsedCode | undefined {
  const s = input.replace(/\s+/g, '')
  if (!s.toUpperCase().startsWith(CODE_PREFIX)) return undefined
  const raw = b64urlDecode(s.slice(CODE_PREFIX.length))
  if (!raw || raw.length !== PAYLOAD_BYTES + SIGNATURE_BYTES) return undefined
  const payload = raw.slice(0, PAYLOAD_BYTES)
  if (payload[0] !== 1) return undefined
  const id = [...payload.slice(1, 9)].map((x) => x.toString(16).padStart(2, '0')).join('')
  const days = (payload[9] << 8) | payload[10]
  return { id, tier: payload[11], expires: days ? EPOCH + days * DAY : 0, payload, signature: raw.slice(PAYLOAD_BYTES) }
}

/** The 12 data bytes of a new code (the generator signs them). `days` from now, 0 = never. */
export function makePayload(id: Uint8Array, validDays: number, now = Date.now(), tier = 1): Uint8Array {
  if (id.length !== 8) throw new Error('id must be 8 bytes')
  const expDay = validDays > 0 ? Math.min(0xffff, Math.ceil((now - EPOCH) / DAY) + Math.floor(validDays)) : 0
  return Uint8Array.from([1, ...id, expDay >> 8, expDay & 0xff, tier])
}

export function joinCode(payload: Uint8Array, signature: Uint8Array): string {
  const all = new Uint8Array(payload.length + signature.length)
  all.set(payload)
  all.set(signature, payload.length)
  return CODE_PREFIX + b64urlEncode(all)
}

export type SupporterState =
  | { active: true; id: string; expires: number }
  | { active: false; reason: 'none' | 'invalid' | 'expired' | 'revoked'; expires?: number }

/** What the launcher shows for a stored code, once its signature has been checked. */
export function codeState(parsed: ParsedCode | undefined, signatureOk: boolean, revoked: ReadonlySet<string>, now = Date.now()): SupporterState {
  if (!parsed || !signatureOk) return { active: false, reason: 'invalid' }
  if (revoked.has(parsed.id)) return { active: false, reason: 'revoked' }
  if (parsed.expires && parsed.expires < now) return { active: false, reason: 'expired', expires: parsed.expires }
  return { active: true, id: parsed.id, expires: parsed.expires }
}
