// Cloud copy of the launcher (supporters): settings, saved servers and the profiles with their mods.
// Worlds, screenshots, keys and paths of this computer never leave it.
// Pure module (no Electron or DOM), so tests can run it in plain Node.
import { parseSharedPack, type SharedPack } from './pack-share.ts'
import { parseAddress } from './servers.ts'

export const CLOUD_VERSION = 1
/** what the server keeps at most for one account */
export const CLOUD_MAX_BYTES = 250_000

/**
 * settings that mean the same on any computer; paths, keys, the code and the history stay local.
 * Java arguments never travel: a copy that carried -javaagent or -XX:OnError would run code on every computer it is restored to.
 */
export const CLOUD_SETTINGS = [
  'theme', 'transparency', 'backdrop', 'animations', 'season', 'scale', 'memory', 'perf', 'width', 'height', 'fullscreen',
  'closeOnLaunch', 'checkUpdates', 'language', 'home', 'recentEnabled', 'betaUpdates', 'heroStyle', 'cape', 'worldBackups', 'worldBackupEvery', 'sounds',
  'splash', 'autoSeason', 'fpsOverlay'
] as const
export type CloudSettingKey = (typeof CLOUD_SETTINGS)[number]

export interface CloudServer { name: string; address: string }
export interface CloudData {
  v: number
  settings: Partial<Record<CloudSettingKey, unknown>>
  servers: CloudServer[]
  packs: SharedPack[]
}

export function pickCloudSettings(s: Record<string, unknown>): CloudData['settings'] {
  const out: CloudData['settings'] = {}
  for (const k of CLOUD_SETTINGS) {
    // the own picture lives in a file on this computer only
    if (k === 'heroStyle' && s[k] === 'custom') continue
    if (s[k] !== undefined) out[k] = s[k]
  }
  return out
}

const size = (d: unknown) => Buffer.byteLength(JSON.stringify(d))

/** Builds the copy; when it is too big, the profiles with the most mods are left out first. */
export function buildCloud(settings: Record<string, unknown>, servers: CloudServer[], packs: SharedPack[], max = CLOUD_MAX_BYTES): { data: CloudData; left: string[] } {
  const data: CloudData = { v: CLOUD_VERSION, settings: pickCloudSettings(settings), servers: servers.map((x) => ({ name: x.name, address: x.address })), packs: [...packs] }
  const left: string[] = []
  while (size(data) > max && data.packs.length) {
    const i = data.packs.reduce((b, p, j) => (p.mods.length > data.packs[b].mods.length ? j : b), 0)
    left.push(data.packs[i].name)
    data.packs.splice(i, 1)
  }
  return { data, left }
}

/** Reads a copy from the server; anything broken is dropped rather than trusted. */
export function parseCloud(raw: unknown): CloudData | undefined {
  const d = raw as Partial<CloudData> | null
  if (!d || typeof d !== 'object' || d.v !== CLOUD_VERSION) return undefined
  const settings: CloudData['settings'] = {}
  if (d.settings && typeof d.settings === 'object') {
    for (const k of CLOUD_SETTINGS) if (k in d.settings) settings[k] = (d.settings as Record<string, unknown>)[k]
  }
  const servers: CloudServer[] = []
  for (const x of Array.isArray(d.servers) ? d.servers.slice(0, 50) : []) {
    if (x && typeof x.name === 'string' && typeof x.address === 'string' && x.name.trim() && parseAddress(x.address.trim())) servers.push({ name: x.name.trim().slice(0, 40), address: x.address.trim() })
  }
  const packs: SharedPack[] = []
  for (const p of Array.isArray(d.packs) ? d.packs.slice(0, 200) : []) {
    try {
      packs.push(parseSharedPack(p))
    } catch {
      /* a broken profile is skipped */
    }
  }
  return { v: CLOUD_VERSION, settings, servers, packs }
}

/** the same profile on another computer: same name, game version and loader */
export const packKey = (p: { name: string; minecraft: string; loader: string }) => `${p.name.trim().toLowerCase()}|${p.minecraft}|${p.loader}`
/** the same server: same address, case and spaces ignored */
export const serverKey = (s: { address: string }) => s.address.trim().toLowerCase()
