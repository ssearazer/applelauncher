/**
 * Playit.gg: a free tunnel that gives a hosted server a public address (xxx.joinmc.link) without router setup.
 * The official agent (playitd) is downloaded from playit's GitHub release; the player links it to their own
 * playit account once in the browser; the tunnel for the server's port is then made through playit's API.
 */
import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { chmod, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { app, safeStorage, shell } from 'electron'
import { download, getJson, USER_AGENT } from './net'
import { readStore, writeJson } from './store'

const VERSION = 'v2.1.0'
const API = 'https://api.playit.gg'
const FILE = 'playit.json'
const dir = () => join(app.getPath('userData'), 'playit')
const exe = () => join(dir(), process.platform === 'win32' ? 'playitd.exe' : 'playitd')
const secretFile = () => join(dir(), 'agent.secret')

interface Saved {
  secret?: string
  enc?: boolean
}
const saved = () => readStore<Saved>(FILE, {})
function secret(): string | undefined {
  const s = saved()
  if (!s.secret) return undefined
  try {
    return s.enc ? safeStorage.decryptString(Buffer.from(s.secret, 'base64')) : s.secret
  } catch {
    return undefined
  }
}
function keep(key: string) {
  const enc = safeStorage.isEncryptionAvailable()
  writeJson(FILE, { secret: enc ? safeStorage.encryptString(key).toString('base64') : key, enc })
}
export const linked = () => !!secret()

/* ---------- the agent binary ---------- */

/** the release asset for this computer: playitd itself (on macOS inside a tarball) */
function asset(): string {
  const a = process.arch
  if (process.platform === 'win32') return `playitd-windows-${a === 'ia32' ? 'x86' : 'x86_64'}-signed.exe`
  if (process.platform === 'darwin') return 'playit-macos-universal.tar.gz'
  return `playit-linux-${a === 'arm64' ? 'aarch64' : a === 'arm' ? 'armv7' : a === 'ia32' ? 'i686' : 'amd64'}`
}
interface Release {
  assets: { name: string; browser_download_url: string; digest?: string }[]
}
async function ensureBinary(onBytes?: (n: number) => void) {
  if (existsSync(exe())) return
  await mkdir(dir(), { recursive: true })
  const rel = await getJson<Release>(`https://api.github.com/repos/playit-cloud/playit-agent/releases/tags/${VERSION}`)
  const a = rel.assets.find((x) => x.name === asset())
  if (!a) throw new Error('Playit не выпускается для этой системы')
  const sha256 = a.digest?.startsWith('sha256:') ? a.digest.slice(7) : undefined
  if (process.platform === 'darwin') {
    const tgz = join(dir(), a.name)
    await download(a.browser_download_url, tgz, { sha256 }, onBytes)
    await promisify(execFile)('tar', ['-xzf', tgz, '-C', dir()])
    const { rename } = await import('node:fs/promises')
    await rename(join(dir(), 'playit-macos-universal', 'playitd'), exe())
    await rm(join(dir(), 'playit-macos-universal'), { recursive: true, force: true })
    await rm(tgz, { force: true })
  } else await download(a.browser_download_url, exe(), { sha256 }, onBytes)
  if (process.platform !== 'win32') await chmod(exe(), 0o755)
}

/* ---------- playit's API ---------- */

type Result<T> = { status: 'success'; data: T } | { status: 'fail'; data: unknown } | { status: 'error'; data: { type: string; message?: unknown } }
async function call<T>(path: string, body: unknown, key = secret()): Promise<T> {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT, ...(key ? { Authorization: `Agent-Key ${key}` } : {}) },
    body: JSON.stringify(body)
  })
  const r = (await res.json().catch(() => null)) as Result<T> | null
  if (r?.status === 'success') return r.data
  const why = r ? (typeof r.data === 'string' ? r.data : JSON.stringify(r.data)) : `HTTP ${res.status}`
  throw new Error(`Playit: ${why}`)
}

let linking: { cancel: boolean } | undefined
/**
 * Links this launcher to the player's playit account: opens the claim page in the browser and waits
 * (up to 10 minutes) until the player approves it there.
 */
export async function link(onUrl?: (url: string) => void) {
  if (linking) linking.cancel = true
  const me = (linking = { cancel: false })
  const code = randomBytes(5).toString('hex')
  const url = `https://playit.gg/claim/${code}`
  onUrl?.(url)
  void shell.openExternal(url)
  const end = Date.now() + 10 * 60_000
  try {
    while (Date.now() < end) {
      if (me.cancel) throw new Error('Привязка Playit отменена')
      const state = await call<string>('/claim/setup', { code, agent_type: 'self-managed', version: 'AppleLauncher' }, '').catch(() => 'WaitingForUserVisit')
      if (state === 'UserRejected') throw new Error('Привязка отклонена на playit.gg')
      if (state === 'UserAccepted') {
        const { secret_key } = await call<{ secret_key: string }>('/claim/exchange', { code }, '')
        keep(secret_key)
        return true
      }
      await new Promise((r) => setTimeout(r, 2000))
    }
    throw new Error('Время на подтверждение Playit вышло')
  } finally {
    if (linking === me) linking = undefined
  }
}
export function cancelLink() {
  if (linking) linking.cancel = true
}
export async function unlink() {
  await stopAgent()
  writeJson(FILE, {})
  await rm(secretFile(), { force: true })
}

interface Tunnel {
  id: string
  local_port: number
  proto: string
  tunnel_type?: string | null
  assigned_domain: string
  custom_domain?: string | null
}
interface RunData {
  agent_id: string
  tunnels: Tunnel[]
  pending: { id: string }[]
}
const rundata = () => call<RunData>('/agents/rundata', {})
const addressOf = (t: Tunnel) => t.custom_domain || t.assigned_domain

/** the public address for a local port: an existing Minecraft tunnel of this agent, or a new one */
export async function tunnel(port: number, name: string): Promise<string> {
  if (!linked()) throw new Error('Сначала включите доступ через интернет (Playit)')
  const find = (d: RunData) => d.tunnels.find((t) => t.local_port === port && t.proto !== 'udp' && (t.tunnel_type ?? 'minecraft-java') === 'minecraft-java')
  let d = await rundata()
  let t = find(d)
  if (!t) {
    // a failed create may still have made the tunnel (or the player made one on playit.gg): look again below
    await call('/tunnels/create', {
      name: name.slice(0, 40),
      tunnel_type: 'minecraft-java',
      port_type: 'tcp',
      port_count: 1,
      origin: { type: 'agent', data: { agent_id: d.agent_id, local_ip: '127.0.0.1', local_port: port } },
      enabled: true,
      alloc: null,
      firewall_id: null,
      proxy_protocol: null
    }).catch(async (e: Error) => {
      if (!find(await rundata())) throw e
    })
    // the address is given out within a few seconds
    for (let i = 0; i < 20 && !t; i++) {
      await new Promise((r) => setTimeout(r, 1500))
      d = await rundata()
      t = find(d)
    }
  }
  if (!t) throw new Error('Playit ещё готовит туннель, попробуйте через минуту')
  return addressOf(t)
}

/* ---------- the running agent ---------- */

let agent: ChildProcess | undefined
export const agentRunning = () => !!agent && agent.exitCode === null
export async function startAgent(onBytes?: (n: number) => void) {
  const key = secret()
  if (!key) throw new Error('Playit не привязан')
  if (agentRunning()) return
  await ensureBinary(onBytes)
  await writeFile(secretFile(), key, { mode: 0o600 })
  const socket = process.platform === 'win32' ? '\\\\.\\pipe\\applelauncher-playitd' : join(dir(), 'playitd.sock')
  const p = spawn(exe(), ['--secret-path', secretFile(), '--socket-path', socket, '--log-path', join(dir(), 'playitd.log')], { cwd: dir(), windowsHide: true, stdio: 'ignore' })
  agent = p
  p.on('exit', () => {
    if (agent === p) agent = undefined
  })
  p.on('error', () => {
    if (agent === p) agent = undefined
  })
}
export async function stopAgent() {
  const p = agent
  agent = undefined
  if (!p || p.exitCode !== null) return
  p.kill()
  await new Promise<void>((r) => {
    const t = setTimeout(() => {
      p.kill('SIGKILL')
      r()
    }, 5000)
    p.once('exit', () => {
      clearTimeout(t)
      r()
    })
  })
}
