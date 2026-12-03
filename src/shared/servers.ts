/** A server the player saved: name plus address. Which profile to join with is chosen at the moment of joining. */
export interface Server {
  id: string
  name: string
  /** as typed by the player: host, host:port, ipv4 or [ipv6]:port */
  address: string
  created: number
  lastPlayed?: number
  /** profile used the last time, offered first next time */
  lastInstance?: string
}

/** Answer of a status ping. `online: false` carries the reason in `error`. */
export interface ServerStatus {
  online: boolean
  /** milliseconds */
  ping?: number
  players?: { online: number; max: number }
  /** the server's own name for its version, e.g. "Paper 1.21.1" */
  version?: string
  motd?: string
  /** data:image/png;base64,… */
  icon?: string
  error?: string
}

export const DEFAULT_PORT = 25565

const HOST = /^(?=.{1,253}$)[A-Za-z0-9_](?:[A-Za-z0-9_-]{0,62})(?:\.[A-Za-z0-9_](?:[A-Za-z0-9_-]{0,62}))*$/

/** Splits "play.example.net:25566" into host and port; undefined when it is not an address. `explicit` tells whether the port was typed. */
export function parseAddress(input: string): { host: string; port: number; explicit: boolean } | undefined {
  const s = input.trim()
  let host: string
  let portText: string | undefined
  const v6 = /^\[([0-9A-Fa-f:.]+)\](?::(\d{1,5}))?$/.exec(s)
  if (v6) {
    host = v6[1]
    portText = v6[2]
    if (!host.includes(':')) return undefined
  } else {
    const m = /^([^:\s]+)(?::(\d{1,5}))?$/.exec(s)
    if (!m || !HOST.test(m[1])) return undefined
    host = m[1]
    portText = m[2]
  }
  const port = portText === undefined ? DEFAULT_PORT : Number(portText)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined
  return { host, port, explicit: portText !== undefined }
}

/** The game version inside a server's version string ("Paper 1.21.1" -> "1.21.1"); undefined when there is none. */
export function gameVersionOf(serverVersion: string | undefined): string | undefined {
  if (!serverVersion) return undefined
  const m = /\b(\d{1,2}\.\d{1,2}(?:\.\d{1,2})?)\b/.exec(serverVersion)
  return m?.[1]
}

/** True when a profile's Minecraft version fits what the server says (same major.minor, and the same patch when both have one). */
export function versionFits(profile: string, serverVersion: string | undefined): boolean {
  const v = gameVersionOf(serverVersion)
  if (!v) return false
  const [a, b, c = '0'] = profile.split('.')
  const [x, y, z = '0'] = v.split('.')
  return a === x && b === y && c === z
}
