import { randomUUID } from 'node:crypto'
import { resolveSrv } from 'node:dns/promises'
import net from 'node:net'
import { parseAddress, type Server, type ServerStatus } from '../shared/servers'
import { readStore, writeJson } from './store'

/* ---------- the saved list ---------- */

let list: Server[] | undefined
export function listServers(): Server[] {
  list ??= readStore<Server[]>('servers.json', [])
  return list
}
const save = (next: Server[]) => {
  list = next
  writeJson('servers.json', next)
}

export function getServer(id: string): Server {
  const s = listServers().find((x) => x.id === id)
  if (!s) throw new Error('Сервер не найден')
  return s
}

function checked(name: string, address: string) {
  const n = name.trim()
  const a = address.trim()
  if (!n) throw new Error('Введите название сервера')
  if (!parseAddress(a)) throw new Error('Неверный адрес. Пример: play.example.net или 192.168.1.5:25566')
  return { name: n.slice(0, 40), address: a }
}

export function addServer(input: { name: string; address: string }): Server {
  const { name, address } = checked(input.name, input.address)
  if (listServers().length >= 50) throw new Error('Можно сохранить не больше 50 серверов')
  const s: Server = { id: randomUUID(), name, address, created: Date.now() }
  save([...listServers(), s])
  return s
}

export function updateServer(id: string, patch: { name?: string; address?: string }): Server {
  const cur = getServer(id)
  const { name, address } = checked(patch.name ?? cur.name, patch.address ?? cur.address)
  const next: Server = { ...cur, name, address }
  save(listServers().map((s) => (s.id === id ? next : s)))
  return next
}

export const removeServer = (id: string): void => save(listServers().filter((s) => s.id !== id))

/** Remembers which profile the player joined with, so it is offered first next time. */
export function markPlayed(id: string, instanceId: string): void {
  if (!listServers().some((s) => s.id === id)) return
  save(listServers().map((s) => (s.id === id ? { ...s, lastPlayed: Date.now(), lastInstance: instanceId } : s)))
}

/** The address as the game wants it: host and an optional port. The game itself looks up SRV records when no port is given.
 *  `name` and `address` are the server as the player saved it: they are what goes into the game's own server list. */
export function joinTarget(id: string): { ip: string; port?: number; name: string; address: string } {
  const s = getServer(id)
  const t = parseAddress(s.address)
  if (!t) throw new Error('Неверный адрес сервера')
  return { ...(t.explicit ? { ip: t.host, port: t.port } : { ip: t.host }), name: s.name, address: s.address.trim() }
}

/* ---------- status ping (Server List Ping) ---------- */

const varint = (n: number): Buffer => {
  const out: number[] = []
  let v = n >>> 0
  do {
    let b = v & 0x7f
    v >>>= 7
    if (v) b |= 0x80
    out.push(b)
  } while (v)
  return Buffer.from(out)
}
/** Reads a varint at `at`; undefined while the bytes have not all arrived. */
function readVarint(buf: Buffer, at: number): { value: number; end: number } | undefined {
  let value = 0
  for (let i = 0; i < 5; i++) {
    if (at + i >= buf.length) return undefined
    const b = buf[at + i]
    value |= (b & 0x7f) << (7 * i)
    if (!(b & 0x80)) return { value, end: at + i + 1 }
  }
  throw new Error('Некорректный ответ сервера')
}
const packet = (id: number, body: Buffer) => {
  const inner = Buffer.concat([varint(id), body])
  return Buffer.concat([varint(inner.length), inner])
}
const mcString = (s: string) => {
  const b = Buffer.from(s, 'utf8')
  return Buffer.concat([varint(b.length), b])
}

/** Chat component or plain string to one line of text without colour codes. */
function flatten(c: unknown, depth = 0): string {
  if (typeof c === 'string') return c
  if (!c || typeof c !== 'object' || depth > 8) return ''
  const o = c as { text?: unknown; extra?: unknown }
  const own = typeof o.text === 'string' ? o.text : ''
  const extra = Array.isArray(o.extra) ? o.extra.map((e) => flatten(e, depth + 1)).join('') : ''
  return own + extra
}
const cleanMotd = (c: unknown) => flatten(c).replace(/§./g, '').replace(/\s+/g, ' ').trim().slice(0, 140)

async function target(host: string, port: number, explicit: boolean): Promise<{ host: string; port: number }> {
  if (explicit || net.isIP(host)) return { host, port }
  try {
    const srv = await resolveSrv(`_minecraft._tcp.${host}`)
    if (srv[0]) return { host: srv[0].name, port: srv[0].port }
  } catch {
    // no SRV record: the plain address is the answer
  }
  return { host, port }
}

const TIMEOUT = 5000

export async function ping(address: string): Promise<ServerStatus> {
  const parsed = parseAddress(address)
  if (!parsed) return { online: false, error: 'Неверный адрес' }
  const to = await target(parsed.host, parsed.port, parsed.explicit)
  return new Promise<ServerStatus>((resolve) => {
    const socket = net.connect({ host: to.host, port: to.port })
    let buf: Buffer = Buffer.alloc(0)
    let status: ServerStatus | undefined
    let sentAt = 0
    let done = false
    const finish = (r: ServerStatus) => {
      if (done) return
      done = true
      clearTimeout(timer)
      socket.destroy()
      resolve(r)
    }
    const timer = setTimeout(() => finish(status ?? { online: false, error: 'Сервер не отвечает' }), TIMEOUT)
    socket.setNoDelay(true)
    socket.on('error', (e: NodeJS.ErrnoException) => finish(status ?? { online: false, error: e.code === 'ENOTFOUND' ? 'Адрес не найден' : e.code === 'ECONNREFUSED' ? 'Сервер выключен' : 'Нет соединения' }))
    socket.on('close', () => finish(status ?? { online: false, error: 'Соединение закрыто' }))
    socket.on('connect', () => {
      const port = Buffer.alloc(2)
      port.writeUInt16BE(parsed.port)
      socket.write(Buffer.concat([packet(0x00, Buffer.concat([varint(767), mcString(parsed.host), port, varint(1)])), packet(0x00, Buffer.alloc(0))]))
      sentAt = Date.now()
    })
    socket.on('data', (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk])
      if (buf.length > 1_000_000) return finish({ online: false, error: 'Слишком большой ответ' })
      try {
        for (;;) {
          const len = readVarint(buf, 0)
          if (!len || buf.length < len.end + len.value) return
          const body = buf.subarray(len.end, len.end + len.value)
          buf = buf.subarray(len.end + len.value)
          const id = readVarint(body, 0)
          if (!id) return finish(status ?? { online: false, error: 'Некорректный ответ сервера' })
          if (id.value === 0x00 && !status) {
            const sl = readVarint(body, id.end)
            if (!sl) return
            const json = JSON.parse(body.subarray(sl.end, sl.end + sl.value).toString('utf8')) as {
              version?: { name?: unknown }
              players?: { online?: unknown; max?: unknown }
              description?: unknown
              favicon?: unknown
            }
            const icon = typeof json.favicon === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(json.favicon) && json.favicon.length < 120_000 ? json.favicon : undefined
            status = {
              online: true,
              ping: Date.now() - sentAt,
              players: { online: Number(json.players?.online) || 0, max: Number(json.players?.max) || 0 },
              version: typeof json.version?.name === 'string' ? json.version.name.replace(/§./g, '').slice(0, 40) : undefined,
              motd: cleanMotd(json.description),
              icon
            }
            // a real round trip gives a better latency than the time to the first answer
            const payload = Buffer.alloc(8)
            payload.writeBigInt64BE(BigInt(Date.now()))
            sentAt = Date.now()
            socket.write(packet(0x01, payload))
            setTimeout(() => finish(status!), 1500)
          } else if (id.value === 0x01 && status) {
            return finish({ ...status, ping: Date.now() - sentAt })
          }
        }
      } catch {
        finish(status ?? { online: false, error: 'Некорректный ответ сервера' })
      }
    })
  })
}

