import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseAddress } from '../shared/servers.ts'

/**
 * Adds a server to the game's own multiplayer list (<instance>/servers.dat).
 *
 * The launcher joins a server straight from its "Servers" page (quick play), and the game does not put such a server into
 * its list on its own. Without this the player leaves the server and finds nothing in "Multiplayer".
 * servers.dat is an uncompressed NBT file; everything in it that is not ours is kept byte for byte.
 */

/* ---------- a small NBT reader / writer ---------- */

type Tag =
  | { t: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 11 | 12; raw: Buffer } // numbers and arrays are kept as the bytes they were read from
  | { t: 8; raw: Buffer } // string bytes in "modified UTF-8", without the length
  | { t: 9; elem: number; items: Tag[] }
  | { t: 10; entries: { name: Buffer; tag: Tag }[] }

const FIXED: Record<number, number> = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 4, 6: 8 }
const MAX_DEPTH = 64

class Reader {
  pos = 0
  readonly buf: Buffer
  constructor(buf: Buffer) {
    this.buf = buf
  }
  need(n: number) {
    if (n < 0 || this.pos + n > this.buf.length) throw new Error('NBT: unexpected end')
  }
  take(n: number): Buffer {
    this.need(n)
    const b = this.buf.subarray(this.pos, this.pos + n)
    this.pos += n
    return b
  }
  u8() {
    return this.take(1)[0]
  }
  u16() {
    return this.take(2).readUInt16BE()
  }
  i32() {
    return this.take(4).readInt32BE()
  }
}

function readPayload(r: Reader, t: number, depth: number): Tag {
  if (depth > MAX_DEPTH) throw new Error('NBT: too deep')
  if (FIXED[t]) return { t: t as 1, raw: r.take(FIXED[t]) }
  switch (t) {
    case 7:
    case 11:
    case 12: {
      const start = r.pos
      const len = r.i32()
      r.take(len * (t === 7 ? 1 : t === 11 ? 4 : 8))
      return { t, raw: r.buf.subarray(start, r.pos) }
    }
    case 8:
      return { t: 8, raw: r.take(r.u16()) }
    case 9: {
      const elem = r.u8()
      const n = r.i32()
      if (n < 0 || (elem === 0 && n > 0)) throw new Error('NBT: bad list')
      const items: Tag[] = []
      for (let i = 0; i < n; i++) items.push(readPayload(r, elem, depth + 1))
      return { t: 9, elem, items }
    }
    case 10: {
      const entries: { name: Buffer; tag: Tag }[] = []
      for (;;) {
        const id = r.u8()
        if (id === 0) break
        const name = r.take(r.u16())
        entries.push({ name, tag: readPayload(r, id, depth + 1) })
      }
      return { t: 10, entries }
    }
    default:
      throw new Error(`NBT: unknown tag ${t}`)
  }
}

const tagId = (tag: Tag) => tag.t

function writePayload(out: Buffer[], tag: Tag): void {
  switch (tag.t) {
    case 8: {
      const len = Buffer.alloc(2)
      len.writeUInt16BE(tag.raw.length)
      out.push(len, tag.raw)
      return
    }
    case 9: {
      const head = Buffer.alloc(5)
      head.writeUInt8(tag.elem, 0)
      head.writeInt32BE(tag.items.length, 1)
      out.push(head)
      for (const it of tag.items) writePayload(out, it)
      return
    }
    case 10:
      for (const e of tag.entries) {
        const head = Buffer.alloc(3)
        head.writeUInt8(tagId(e.tag), 0)
        head.writeUInt16BE(e.name.length, 1)
        out.push(head, e.name)
        writePayload(out, e.tag)
      }
      out.push(Buffer.from([0]))
      return
    default:
      out.push(tag.raw)
  }
}

/** Java's "modified UTF-8": every UTF-16 unit is encoded on its own, U+0000 is C0 80. The game rejects a plain 4-byte UTF-8 emoji. */
function encodeMutf8(s: string): Buffer {
  const bytes: number[] = []
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c !== 0 && c < 0x80) bytes.push(c)
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
  }
  return Buffer.from(bytes)
}

function decodeMutf8(b: Buffer): string {
  let s = ''
  for (let i = 0; i < b.length; ) {
    const c = b[i]
    if (c < 0x80) {
      s += String.fromCharCode(c)
      i += 1
    } else if ((c & 0xe0) === 0xc0 && i + 1 < b.length) {
      s += String.fromCharCode(((c & 0x1f) << 6) | (b[i + 1] & 0x3f))
      i += 2
    } else if ((c & 0xf0) === 0xe0 && i + 2 < b.length) {
      s += String.fromCharCode(((c & 0x0f) << 12) | ((b[i + 1] & 0x3f) << 6) | (b[i + 2] & 0x3f))
      i += 3
    } else {
      s += '\ufffd'
      i += 1
    }
  }
  return s
}

const str = (s: string): Tag => ({ t: 8, raw: encodeMutf8(s) })
const key = (s: string) => Buffer.from(s, 'latin1')
const field = (c: { entries: { name: Buffer; tag: Tag }[] }, name: string) => c.entries.find((e) => e.name.equals(key(name)))?.tag

/* ---------- the list ---------- */

/** "Play.Example.net" and "play.example.net:25565" are the same server. */
function sameAddress(a: string, b: string): boolean {
  const norm = (s: string) => {
    const p = parseAddress(s)
    return p ? `${p.host.toLowerCase()}:${p.port}` : s.trim().toLowerCase()
  }
  return norm(a) === norm(b)
}

/** Writes through a temporary file so the game never meets a half-written list. */
function writeAtomic(file: string, data: Buffer): void {
  const tmp = `${file}.tmp-${process.pid}`
  writeFileSync(tmp, data)
  renameSync(tmp, file)
}

/**
 * Makes sure `<gameDir>/servers.dat` contains the server. Returns true when an entry was added.
 * An unreadable file is left untouched (never overwritten), so a player's own list can not be lost.
 */
export function ensureInServerList(gameDir: string, server: { name: string; address: string }): boolean {
  const file = join(gameDir, 'servers.dat')
  let root: { entries: { name: Buffer; tag: Tag }[] }
  let rootName: Buffer = Buffer.alloc(0)
  if (existsSync(file)) {
    const buf = readFileSync(file)
    if (buf.length) {
      const r = new Reader(buf)
      if (r.u8() !== 10) throw new Error('servers.dat: not a compound')
      rootName = Buffer.from(r.take(r.u16()))
      const tag = readPayload(r, 10, 0)
      if (tag.t !== 10) throw new Error('servers.dat: not a compound')
      root = tag
    } else root = { entries: [] }
  } else root = { entries: [] }

  let list = field(root, 'servers')
  if (list && list.t !== 9) throw new Error('servers.dat: "servers" is not a list')
  if (!list) {
    list = { t: 9, elem: 10, items: [] }
    root.entries.push({ name: key('servers'), tag: list })
  }
  for (const item of list.items) {
    if (item.t !== 10) continue
    const ip = field(item, 'ip')
    if (ip?.t === 8 && sameAddress(decodeMutf8(ip.raw), server.address)) return false
  }
  if (list.items.length === 0) list.elem = 10
  if (list.elem !== 10) throw new Error('servers.dat: unexpected list type')
  list.items.push({ t: 10, entries: [{ name: key('ip'), tag: str(server.address.trim()) }, { name: key('name'), tag: str(server.name) }] })

  const out: Buffer[] = []
  const head = Buffer.alloc(3)
  head.writeUInt8(10, 0)
  head.writeUInt16BE(rootName.length, 1)
  out.push(head, rootName)
  writePayload(out, { t: 10, entries: root.entries })
  mkdirSync(dirname(file), { recursive: true })
  writeAtomic(file, Buffer.concat(out))
  return true
}

/** Names of the servers in the list (used by the tests). */
export function listServerAddresses(gameDir: string): string[] {
  const file = join(gameDir, 'servers.dat')
  if (!existsSync(file)) return []
  const r = new Reader(readFileSync(file))
  r.u8()
  r.take(r.u16())
  const root = readPayload(r, 10, 0)
  if (root.t !== 10) return []
  const list = field(root, 'servers')
  if (list?.t !== 9) return []
  return list.items.flatMap((i) => {
    if (i.t !== 10) return []
    const ip = field(i, 'ip')
    return ip?.t === 8 ? [decodeMutf8(ip.raw)] : []
  })
}
