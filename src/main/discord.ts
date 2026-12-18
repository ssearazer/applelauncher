import { brand } from './brand'
import { connect, type Socket } from 'node:net'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getSettings } from './store'

/*
 * Discord Rich Presence: "Playing AppleLauncher — <pack>" on the player's Discord profile while the game runs.
 * It talks to the Discord app on this computer over its local IPC pipe; nothing goes over the network from here.
 * The id of the Discord application (public, not a secret) comes from MAIN_VITE_DISCORD_APP_ID at build time or
 * APPLELAUNCHER_DISCORD_APP_ID at run time; without one the feature stays off.
 */

const APP_ID = (process.env.APPLELAUNCHER_DISCORD_APP_ID || import.meta.env?.MAIN_VITE_DISCORD_APP_ID || '').trim()
export const available = () => /^\d{15,22}$/.test(APP_ID)

const OP = { handshake: 0, frame: 1, close: 2 }

function pipes(): string[] {
  const ids = Array.from({ length: 10 }, (_, i) => i)
  if (process.platform === 'win32') return ids.map((i) => `\\\\?\\pipe\\discord-ipc-${i}`)
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || tmpdir()
  // Flatpak and Snap builds of Discord put the pipe in their own folder
  return ids.flatMap((i) => [join(base, `discord-ipc-${i}`), join(base, 'app/com.discordapp.Discord', `discord-ipc-${i}`), join(base, 'snap.discord', `discord-ipc-${i}`)])
}

function frame(op: number, data: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(data))
  const head = Buffer.alloc(8)
  head.writeInt32LE(op, 0)
  head.writeInt32LE(json.length, 4)
  return Buffer.concat([head, json])
}

let sock: Socket | undefined
let ready = false
let connecting: Promise<void> | undefined
let wanted: Record<string, unknown> | null = null

function tryPipe(path: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = connect(path)
    s.once('connect', () => resolve(s))
    s.once('error', reject)
  })
}

async function open(): Promise<void> {
  for (const p of pipes()) {
    const s = await tryPipe(p).catch(() => undefined)
    if (!s) continue
    sock = s
    s.on('data', (buf: Buffer) => {
      // the first answer after the handshake is READY; then the activity can be sent
      if (!ready && buf.length > 8 && buf.subarray(8).toString().includes('"READY"')) {
        ready = true
        push()
      }
    })
    const drop = () => {
      sock = undefined
      ready = false
    }
    s.on('close', drop)
    s.on('error', drop)
    s.write(frame(OP.handshake, { v: 1, client_id: APP_ID }))
    return
  }
}

function push(): void {
  if (!sock || !ready) return
  sock.write(frame(OP.frame, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, ...(wanted ? { activity: wanted } : {}) }, nonce: randomUUID() }))
}

/** Shows what the player plays, or clears it with undefined. Errors (no Discord running) are ignored. */
export function setActivity(a: { pack: string; minecraft: string; loader: string; server?: string; since: number } | undefined): void {
  // Discord shows AppleLauncher's app name and picture: a launcher made in the builder stays out of it
  if (brand) return
  if (!available()) return
  if (!getSettings().discordRpc) a = undefined
  const loader = a && a.loader !== 'vanilla' ? ` · ${a.loader[0].toUpperCase()}${a.loader.slice(1)}` : ''
  wanted = a
    ? {
        details: a.pack.slice(0, 120),
        state: (a.server ? `На сервере ${a.server}` : `Minecraft ${a.minecraft}${loader}`).slice(0, 120),
        timestamps: { start: Math.floor(a.since / 1000) },
        assets: { large_image: 'https://applelauncher.site/assets/icon-512.png', large_text: 'AppleLauncher' },
        buttons: [{ label: 'AppleLauncher', url: 'https://applelauncher.site' }]
      }
    : null
  if (sock && ready) return push()
  if (!wanted) return
  connecting ??= open().finally(() => (connecting = undefined))
}

let current: Parameters<typeof setActivity>[0]
/** the game started, changed server or stopped */
export function game(a: Parameters<typeof setActivity>[0]): void {
  current = a
  setActivity(a)
}
export const server = (address: string | null) => current && game({ ...current, server: address ?? undefined })
/** the setting was switched */
export const refresh = () => setActivity(current)
