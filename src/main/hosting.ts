import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { networkInterfaces, totalmem } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { createInterface } from 'node:readline'
import { pipeline } from 'node:stream/promises'
import yauzl from 'yauzl'
import yazl from 'yazl'
import {
  CORES, compareMc, isReadyLine, parseProperties, patchProperties, playerEvent,
  type CoreBuild, type CoreId, type CreateInput, type HostAddon, type HostBackup, type HostInfo, type HostStatus, type HostedServer
} from '../shared/hosting'
import { neoForgeMatches } from '../shared/pure'
import { SHARE_FORMAT, SHARE_VERSION, type SharedPack } from '../shared/pack-share'
import { ensureJavaComponent, listLoaderVersions, listMinecraft, versionMeta } from './minecraft'
import { MODRINTH, type MrVersion } from './mods'
import { download, fileHash, getJson, postJson } from './net'
import * as playit from './playit'
import { gameRoot, readStore, safeJoin, writeJson } from './store'

/*
 * The server builder: Minecraft servers that run on this computer. Each lives in <game folder>/hosting/<id>/ with its
 * core jar, worlds, mods/plugins and backups/. Cores come straight from their official APIs; Java from Mojang.
 */

const FILE = 'hosting.json'
const MAX_LINES = 1500
const all = () => readStore<HostedServer[]>(FILE, [])
const save = (list: HostedServer[]) => writeJson(FILE, list)
export const serverDir = (id: string) => safeJoin(join(gameRoot(), 'hosting'), id)
export const list = (): HostedServer[] => all()
export function get(id: string): HostedServer {
  const s = all().find((x) => x.id === id)
  if (!s) throw new Error('Сервер не найден')
  return s
}
export function patch(id: string, p: Partial<HostedServer>): HostedServer {
  const list = all()
  const i = list.findIndex((x) => x.id === id)
  if (i < 0) throw new Error('Сервер не найден')
  list[i] = { ...list[i], ...p }
  save(list)
  return list[i]
}

/* ---------- events ---------- */

type Sink = { log: (id: string, line: string) => void; status: (s: HostStatus) => void }
let sink: Sink = { log: () => undefined, status: () => undefined }
export const bind = (s: Sink) => (sink = s)

interface Run { proc: ChildProcessWithoutNullStreams; status: HostStatus; exited: Promise<void> }
const running = new Map<string, Run>()
const logs = new Map<string, string[]>()

function line(id: string, text: string) {
  const buf = logs.get(id) ?? []
  buf.push(text)
  if (buf.length > MAX_LINES) buf.splice(0, buf.length - MAX_LINES)
  logs.set(id, buf)
  sink.log(id, text)
}
export const log = (id: string): string[] => logs.get(id) ?? []

/* hooks for the server tools (world rules, schedule, load, playtime): every console line, start, ready, stop */
type Hooks = { line?: (id: string, l: string) => void; ready?: (id: string) => void; started?: (id: string) => void; stopped?: (id: string) => void }
const hooks: Hooks[] = []
export const hook = (h: Hooks) => void hooks.push(h)
const fire = <K extends keyof Hooks>(k: K, ...a: Parameters<NonNullable<Hooks[K]>>) => {
  for (const h of hooks) {
    try {
      ;(h[k] as ((...x: unknown[]) => void) | undefined)?.(...a)
    } catch {
      // a tool must never break the server's own console handling
    }
  }
}
export const isRunning = (id: string) => running.get(id)?.status.state === 'running'
export const pid = (id: string) => running.get(id)?.proc.pid
export const statusPatch = (id: string, p: Partial<HostStatus>) => {
  const r = running.get(id)
  if (r) setStatus(r, p)
}
/** the game's own command: plugin cores (Paper, Purpur, Mohist) let plugins like EssentialsX replace /xp, /give, /gamerule… */
export const vanilla = (id: string, cmd: string) => (CORES[get(id).core].pluginLoaders.length ? `minecraft:${cmd}` : cmd)
/* replies to the launcher's own background questions (load every 30 s, rule values) stay out of the console */
const swallow = new Map<string, { re: RegExp; until: number }[]>()
function swallowed(id: string, l: string): boolean {
  const list = (swallow.get(id) ?? []).filter((x) => x.until > Date.now())
  swallow.set(id, list)
  const plain = l.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
  return list.some((x) => x.re.test(plain))
}
/** sends a command and resolves with the first console line that matches, or undefined after `ms`;
 *  with `quiet`, the command and every line matching `quiet` for the next few seconds are not shown in the console */
export function ask(id: string, cmd: string, match: RegExp, ms = 3000, quiet?: RegExp): Promise<string | undefined> {
  const r = running.get(id)
  if (!r) return Promise.resolve(undefined)
  return new Promise((res) => {
    const h: Hooks = {
      line: (sid, l) => {
        if (sid === id && match.test(l.replace(/\u001b\[[0-9;]*[A-Za-z]/g, ''))) {
          clearTimeout(timer)
          hooks.splice(hooks.indexOf(h), 1)
          res(l.replace(/\u001b\[[0-9;]*[A-Za-z]/g, ''))
        }
      }
    }
    const timer = setTimeout(() => {
      const i = hooks.indexOf(h)
      if (i >= 0) hooks.splice(i, 1)
      res(undefined)
    }, ms)
    hooks.push(h)
    if (quiet) swallow.set(id, [...(swallow.get(id) ?? []), { re: quiet, until: Date.now() + ms + 1500 }])
    else line(id, `> ${cmd}`)
    r.proc.stdin.write(cmd.replace(/[\r\n]/g, ' ') + '\n')
  })
}
export const status = (id: string): HostStatus => running.get(id)?.status ?? { id, state: 'stopped', players: [] }
export const statuses = (): HostStatus[] => all().map((s) => status(s.id))

/* ---------- versions and builds ---------- */

const cache = new Map<string, { at: number; value: Promise<unknown> }>()
function memo<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.value as Promise<T>
  const value = fn().catch((e) => {
    cache.delete(key)
    throw e
  })
  cache.set(key, { at: Date.now(), value })
  return value
}
const PAPER = 'https://fill.papermc.io/v3/projects/paper'
const PURPUR = 'https://api.purpurmc.org/v2/purpur'
const FABRIC = 'https://meta.fabricmc.net/v2'
const MOHIST = 'https://api.mohistmc.com/project'
const release = (v: string) => /^\d+(\.\d+)+$|^\d{2}\.\d+$/.test(v)
const newestFirst = (l: string[]) => [...new Set(l.filter(release))].sort((a, b) => compareMc(b, a))

/** Minecraft releases a core has server builds for, newest first. */
export function coreVersions(core: CoreId): Promise<string[]> {
  return memo(`v:${core}`, async () => {
    const releases = async () => (await listMinecraft()).filter((v) => v.type === 'release').map((v) => v.id)
    switch (core) {
      case 'vanilla':
        return releases()
      case 'paper':
        return newestFirst(Object.values((await getJson<{ versions: Record<string, string[]> }>(PAPER)).versions).flat())
      case 'purpur':
        return newestFirst((await getJson<{ versions: string[] }>(PURPUR)).versions)
      case 'fabric':
        return newestFirst((await getJson<{ version: string; stable: boolean }[]>(`${FABRIC}/versions/game`)).filter((v) => v.stable).map((v) => v.version))
      case 'forge': {
        const promos = (await getJson<{ promos: Record<string, string> }>('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json')).promos
        return newestFirst(Object.keys(promos).map((k) => k.replace(/-(latest|recommended)$/, '')))
      }
      case 'neoforge': {
        const r = await getJson<{ versions: string[] }>('https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge')
        return (await releases()).filter((mc) => r.versions.some((v) => neoForgeMatches(v, mc)))
      }
      case 'mohist':
      case 'youer':
        return newestFirst((await getJson<{ name: string }[]>(`${MOHIST}/${core}/versions`)).map((v) => v.name))
    }
  })
}

interface MohistBuild { id: number; file_sha256: string }

/** Builds of a core for one version, newest first ([] for vanilla, which has one jar per version). */
export function coreBuilds(core: CoreId, mc: string): Promise<CoreBuild[]> {
  if (!release(mc)) throw new Error('Недопустимая версия')
  return memo(`b:${core}:${mc}`, async (): Promise<CoreBuild[]> => {
    switch (core) {
      case 'vanilla':
        return []
      case 'paper':
        return (await getJson<{ id: number; channel: string }[]>(`${PAPER}/versions/${mc}/builds`))
          .sort((a, b) => b.id - a.id)
          .map((b) => ({ id: String(b.id), label: `#${b.id}`, stable: b.channel === 'STABLE' }))
      case 'purpur':
        return (await getJson<{ builds: { all: string[] } }>(`${PURPUR}/${mc}`)).builds.all
          .slice()
          .reverse()
          .slice(0, 50)
          .map((b) => ({ id: b, label: `#${b}`, stable: true }))
      case 'fabric':
        return (await getJson<{ loader: { version: string; stable: boolean } }[]>(`${FABRIC}/versions/loader/${mc}`)).slice(0, 40).map((l) => ({ id: l.loader.version, label: l.loader.version, stable: l.loader.stable }))
      case 'forge':
      case 'neoforge':
        return (await listLoaderVersions(core, mc)).slice(0, 60).map((v) => ({ id: v, label: v, stable: !/beta|alpha/i.test(v) }))
      case 'mohist':
      case 'youer':
        return (await getJson<MohistBuild[]>(`${MOHIST}/${core}/${mc}/builds`)).slice(0, 40).map((b) => ({ id: String(b.id), label: `#${b.id}`, stable: true }))
    }
  })
}

/** Where the core comes from: a ready server jar, or an installer that has to run once. */
async function coreSource(core: CoreId, mc: string, build: string): Promise<{ url: string; sha1?: string; sha256?: string; installer?: boolean }> {
  switch (core) {
    case 'vanilla': {
      const m = await versionMeta(mc)
      if (!m.server) throw new Error(`Для ${mc} Mojang не выпускала сервер`)
      return { url: m.server.url, sha1: m.server.sha1 }
    }
    case 'paper': {
      const b = await getJson<{ downloads: Record<string, { url: string; checksums: { sha256: string } }> }>(`${PAPER}/versions/${mc}/builds/${build}`)
      const d = b.downloads['server:default']
      if (!d) throw new Error('В этой сборке Paper нет сервера')
      return { url: d.url, sha256: d.checksums.sha256 }
    }
    case 'purpur':
      return { url: `${PURPUR}/${mc}/${build}/download` }
    case 'fabric': {
      const installers = await getJson<{ version: string; stable: boolean }[]>(`${FABRIC}/versions/installer`)
      const inst = (installers.find((i) => i.stable) ?? installers[0]).version
      return { url: `${FABRIC}/versions/loader/${mc}/${build}/${inst}/server/jar` }
    }
    case 'forge':
      return { url: `https://maven.minecraftforge.net/net/minecraftforge/forge/${mc}-${build}/forge-${mc}-${build}-installer.jar`, installer: true }
    case 'neoforge':
      return { url: `https://maven.neoforged.net/releases/net/neoforged/neoforge/${build}/neoforge-${build}-installer.jar`, installer: true }
    case 'mohist':
    case 'youer': {
      const b = (await getJson<MohistBuild[]>(`${MOHIST}/${core}/${mc}/builds`)).find((x) => String(x.id) === build)
      return { url: `${MOHIST}/${core}/${mc}/builds/${build}/download`, sha256: b?.file_sha256 }
    }
  }
}

/* ---------- create ---------- */

type Progress = (p: number | undefined, detail?: string) => void

function runJava(id: string, java: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(java, args, { cwd, windowsHide: true })
    for (const s of [p.stdout, p.stderr]) createInterface({ input: s }).on('line', (l) => line(id, l))
    p.on('error', reject)
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Установщик завершился с кодом ${code}`))))
  })
}

export async function create(input: CreateInput, progress: Progress): Promise<HostedServer> {
  const id = randomUUID()
  const dir = serverDir(id)
  await mkdir(dir, { recursive: true })
  try {
    progress(undefined, 'Версия Minecraft')
    const meta = await versionMeta(input.minecraft)
    const builds = await coreBuilds(input.core, input.minecraft)
    const build = input.build || (builds.find((b) => b.stable) ?? builds[0])?.id || ''
    if (input.core !== 'vanilla' && !build) throw new Error(`У ${CORES[input.core].name} нет сборки для ${input.minecraft}`)

    progress(0, `Java ${meta.java.majorVersion}`)
    const java = await ensureJavaComponent(meta.java.component, (d, t) => progress(t ? (d / t) * 0.5 : undefined, `Java ${meta.java.majorVersion}`))

    const src = await coreSource(input.core, input.minecraft, build)
    // Fabric's launcher fetches the vanilla jar as server.jar, so it needs a name of its own
    const jar = src.installer ? 'installer.jar' : input.core === 'fabric' ? 'fabric-server.jar' : 'server.jar'
    let got = 0
    progress(0.5, `${CORES[input.core].name} ${input.minecraft}`)
    await download(src.url, join(dir, jar), { sha1: src.sha1, sha256: src.sha256 }, (n) => {
      got += n
      progress(0.5 + Math.min(0.3, (got / 60e6) * 0.3), `${CORES[input.core].name} ${input.minecraft}`)
    })
    if (src.installer) {
      progress(undefined, 'Установка ядра')
      line(id, `— установка ${CORES[input.core].name} ${build} —`)
      await runJava(id, java, ['-jar', jar, '--installServer'], dir)
      await rm(join(dir, jar), { force: true })
      await rm(join(dir, `${jar}.log`), { force: true })
    }
    // accepted in the creation window (the server refuses to start without it)
    await writeFile(join(dir, 'eula.txt'), '# https://aka.ms/MinecraftEULA\neula=true\n')
    await writeFile(
      join(dir, 'server.properties'),
      patchProperties('', { 'server-port': String(input.port), motd: (input.motd || input.name).replace(/[\r\n]/g, ' '), 'max-players': String(input.maxPlayers ?? 20) })
    )
    const server: HostedServer = { id, name: input.name, core: input.core, minecraft: input.minecraft, build, memory: input.memory, port: input.port, createdAt: Date.now(), java: meta.java.component }
    save([...all(), server])
    const starter = input.starter ?? []
    for (const [i, slug] of starter.entries()) {
      progress(0.85 + (i / starter.length) * 0.15, slug)
      try {
        await installAddon(id, slug, CORES[input.core].kind === 'mods' ? 'mods' : 'plugins')
      } catch (e) {
        line(id, `[AppleLauncher] ${slug}: ${(e as Error).message}`)
      }
    }
    return server
  } catch (e) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
    throw e
  }
}

/* ---------- run ---------- */

const ARGS = /^libraries[\\/]net[\\/](minecraftforge[\\/]forge|neoforged[\\/]neoforge)[\\/][^\\/]+[\\/](win|unix)_args\.txt$/

/** How to start the core: Forge/NeoForge 1.17+ leave an @args file, everything else is a plain jar. */
async function launchTarget(dir: string): Promise<string[]> {
  for (const base of ['libraries/net/minecraftforge/forge', 'libraries/net/neoforged/neoforge']) {
    const root = join(dir, base)
    if (!existsSync(root)) continue
    for (const v of await readdir(root)) {
      const f = `${base}/${v}/${process.platform === 'win32' ? 'win' : 'unix'}_args.txt`
      if (ARGS.test(f) && existsSync(join(dir, f))) return [`@${f}`]
    }
  }
  for (const jar of ['fabric-server.jar', 'server.jar']) if (existsSync(join(dir, jar))) return ['-jar', jar]
  const jar = (await readdir(dir)).find((f) => /^(forge|minecraftforge-universal)-.*\.jar$/.test(f) && !f.includes('installer'))
  if (jar) return ['-jar', jar]
  throw new Error('Не найден файл ядра сервера')
}

function setStatus(r: Run, p: Partial<HostStatus>) {
  r.status = { ...r.status, ...p }
  sink.status(r.status)
}

export async function start(id: string): Promise<void> {
  if (running.has(id)) return
  const s = get(id)
  const dir = serverDir(id)
  const java = await ensureJavaComponent(s.java)
  const target = await launchTarget(dir)
  const args = [`-Xms${Math.min(1024, s.memory)}M`, `-Xmx${s.memory}M`, '-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', '-Dsun.stdout.encoding=UTF-8', '-Dsun.stderr.encoding=UTF-8', '-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200', ...target, 'nogui']
  line(id, `[AppleLauncher] Запуск: ${CORES[s.core].name} ${s.minecraft}, ${Math.round(s.memory / 102.4) / 10} ГБ`)
  const proc = spawn(java, args, { cwd: dir, windowsHide: true })
  let done!: () => void
  const r: Run = { proc, status: { id, state: 'starting', players: [], startedAt: Date.now() }, exited: new Promise((res) => (done = res)) }
  running.set(id, r)
  sink.status(r.status)
  fire('started', id)
  const players = new Set<string>()
  const onLine = (l: string) => {
    const hide = swallowed(id, l)
    if (!hide) line(id, l)
    fire('line', id, l)
    if (r.status.state === 'starting' && isReadyLine(l)) {
      setStatus(r, { state: 'running' })
      fire('ready', id)
    }
    const ev = playerEvent(l)
    if (ev.join) players.add(ev.join)
    if (ev.leave) players.delete(ev.leave)
    if (ev.join || ev.leave) setStatus(r, { players: [...players] })
  }
  for (const st of [proc.stdout, proc.stderr]) createInterface({ input: st }).on('line', onLine)
  const finish = (text: string) => {
    if (running.get(id) !== r) return
    running.delete(id)
    line(id, text)
    sink.status({ id, state: 'stopped', players: [] })
    fire('stopped', id)
    done()
    void agentNeeded()
  }
  if (s.playit) void openToInternet(id).catch((e: Error) => line(id, `[Playit] ${e.message}`))
  proc.on('error', (e) => finish(`[AppleLauncher] Не удалось запустить Java: ${e.message}`))
  proc.on('exit', (code) => finish(`[AppleLauncher] Сервер остановлен${code ? ` (код ${code})` : ''}`))
}

/* ---------- Playit: the public address ---------- */

/** brings up the Playit agent and this server's tunnel; the address is kept on the server */
export async function openToInternet(id: string): Promise<string> {
  const s = get(id)
  await playit.startAgent()
  const address = await playit.tunnel(s.port, s.name)
  if (address !== s.address) patch(id, { address })
  line(id, `[Playit] Адрес для друзей: ${address}`)
  return address
}
/** the agent runs only while a server open to the internet is running */
async function agentNeeded() {
  if (![...running.keys()].some((id) => all().find((s) => s.id === id)?.playit)) await playit.stopAgent()
}
export async function setPlayit(id: string, on: boolean): Promise<HostedServer> {
  patch(id, { playit: on })
  if (on && running.has(id)) await openToInternet(id)
  if (!on) await agentNeeded()
  return get(id)
}

export async function stop(id: string): Promise<void> {
  const r = running.get(id)
  if (!r) return
  if (r.status.state !== 'stopping') {
    setStatus(r, { state: 'stopping' })
    r.proc.stdin.write('stop\n')
    // a server stuck on shutdown is ended after a minute
    const kill = setTimeout(() => r.proc.kill(), 60_000)
    void r.exited.then(() => clearTimeout(kill))
  }
  await r.exited
}

export async function restart(id: string): Promise<void> {
  await stop(id)
  await start(id)
}

export function command(id: string, text: string): void {
  const r = running.get(id)
  if (!r) throw new Error('Сервер не запущен')
  line(id, `> ${text}`)
  r.proc.stdin.write(text.replace(/[\r\n]/g, ' ') + '\n')
}

/** On quit: every server gets the stop command, and at most 25 seconds to save. */
export async function stopAll(): Promise<void> {
  if (!running.size) return
  const ids = [...running.keys()]
  await Promise.race([Promise.all(ids.map(stop)), new Promise((r) => setTimeout(r, 25_000))])
  for (const id of ids) running.get(id)?.proc.kill()
  await playit.stopAgent()
}

/* ---------- settings ---------- */

export async function update(id: string, p: { name?: string; memory?: number; port?: number }): Promise<HostedServer> {
  if (p.port !== undefined) await setProperties(id, { 'server-port': String(p.port) })
  return patch(id, p)
}

export async function properties(id: string): Promise<Record<string, string>> {
  const f = join(serverDir(id), 'server.properties')
  return existsSync(f) ? parseProperties(await readFile(f, 'utf8')) : {}
}

export async function setProperties(id: string, p: Record<string, string>): Promise<Record<string, string>> {
  const f = join(serverDir(id), 'server.properties')
  const clean = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.replace(/[\r\n]/g, ' ')]))
  const text = existsSync(f) ? await readFile(f, 'utf8') : ''
  await writeFile(f, patchProperties(text, clean))
  if (clean['server-port'] && Number(clean['server-port']) !== get(id).port) patch(id, { port: Number(clean['server-port']) })
  return properties(id)
}

export async function remove(id: string): Promise<void> {
  if (running.has(id)) throw new Error('Сначала остановите сервер')
  get(id)
  await rm(serverDir(id), { recursive: true, force: true })
  save(all().filter((s) => s.id !== id))
  logs.delete(id)
}

export function info(): HostInfo {
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((n) => n && n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'))
  return { totalMemory: Math.round(totalmem() / 1048576), lanIp: lan?.address ?? '127.0.0.1' }
}

/* ---------- mods and plugins ---------- */

export type AddonKind = 'mods' | 'plugins'
export interface AddonHit { id: string; slug: string; title: string; description: string; icon?: string; downloads: number; author: string }
const MANIFEST = '.applelauncher-addons.json'

const loadersFor = (s: HostedServer, kind: AddonKind) => (kind === 'mods' ? CORES[s.core].modLoaders : CORES[s.core].pluginLoaders)

export async function searchAddons(id: string, kind: AddonKind, query: string, offset: number, category?: string): Promise<{ hits: AddonHit[]; total: number }> {
  const s = get(id)
  const loaders = loadersFor(s, kind)
  if (!loaders.length) throw new Error(kind === 'mods' ? 'Это ядро не поддерживает моды' : 'Это ядро не поддерживает плагины')
  const facets: string[][] = [[`project_type:${kind === 'mods' ? 'mod' : 'plugin'}`], loaders.map((l) => `categories:${l}`), [`versions:${s.minecraft}`]]
  if (kind === 'mods') facets.push(['server_side:required', 'server_side:optional'])
  if (category && /^[a-z0-9-]{1,40}$/.test(category)) facets.push([`categories:${category}`])
  const q = new URLSearchParams({ query, limit: '24', offset: String(offset), index: query ? 'relevance' : 'downloads', facets: JSON.stringify(facets) })
  const r = await getJson<{ hits: { project_id: string; slug: string; title: string; description: string; icon_url?: string | null; downloads: number; author: string }[]; total_hits: number }>(`${MODRINTH}/search?${q}`)
  return { total: r.total_hits, hits: r.hits.map((h) => ({ id: h.project_id, slug: h.slug, title: h.title, description: h.description, icon: h.icon_url ?? undefined, downloads: h.downloads, author: h.author })) }
}

async function manifest(dir: string): Promise<Record<string, string>> {
  try {
    return JSON.parse(await readFile(join(dir, MANIFEST), 'utf8')) as Record<string, string>
  } catch {
    return {}
  }
}

/** Installs the newest fitting file of a Modrinth project (by id or slug), with its required dependencies. Returns project ids now installed. */
export async function installAddon(id: string, project: string, kind: AddonKind, depth = 0): Promise<string[]> {
  if (!/^[\w-]{1,64}$/.test(project)) throw new Error('Неверный проект')
  const s = get(id)
  const dir = serverDir(id)
  const q = new URLSearchParams({ loaders: JSON.stringify(loadersFor(s, kind)), game_versions: JSON.stringify([s.minecraft]) })
  const v = (await getJson<MrVersion[]>(`${MODRINTH}/project/${project}/version?${q}`))[0]
  if (!v) throw new Error(`нет версии для ${CORES[s.core].name} ${s.minecraft}`)
  const file = v.files.find((f) => f.primary) ?? v.files[0]
  const name = file.filename.replace(/[\\/]/g, '_')
  const known = await manifest(dir)
  if (Object.values(known).includes(v.project_id) && depth > 0) return []
  await download(file.url, safeJoin(join(dir, kind), name), { sha512: file.hashes.sha512, sha1: file.hashes.sha1 })
  await writeFile(join(dir, MANIFEST), JSON.stringify({ ...(await manifest(dir)), [`${kind}/${name}`]: v.project_id }, null, 2))
  const out = [v.project_id]
  if (depth < 2) {
    for (const d of v.dependencies ?? []) {
      if (d.dependency_type !== 'required' || !d.project_id) continue
      out.push(...(await installAddon(id, d.project_id, kind, depth + 1).catch(() => [])))
    }
  }
  return out
}

export async function listAddons(id: string): Promise<(HostAddon & { project?: string })[]> {
  const dir = serverDir(id)
  const known = await manifest(dir)
  const out: (HostAddon & { project?: string })[] = []
  for (const kind of ['mods', 'plugins'] as const) {
    const d = join(dir, kind)
    if (!existsSync(d)) continue
    for (const f of await readdir(d)) {
      if (!/\.jar(\.disabled)?$/.test(f)) continue
      const st = await stat(join(d, f))
      out.push({ file: f, size: st.size, enabled: !f.endsWith('.disabled'), kind, project: known[`${kind}/${f.replace(/\.disabled$/, '')}`] })
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file))
}

export async function toggleAddon(id: string, kind: AddonKind, file: string): Promise<void> {
  const p = safeJoin(join(serverDir(id), kind), file)
  await rename(p, file.endsWith('.disabled') ? p.slice(0, -'.disabled'.length) : `${p}.disabled`)
}

export async function removeAddon(id: string, kind: AddonKind, file: string): Promise<void> {
  await rm(safeJoin(join(serverDir(id), kind), file), { force: true })
}

/* ---------- backups ---------- */

const BACKUP = /^(\d{13})\.zip$/
const backupsDir = (id: string) => join(serverDir(id), 'backups')

async function worlds(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(dir, { withFileTypes: true })) if (e.isDirectory() && existsSync(join(dir, e.name, 'level.dat'))) out.push(e.name)
  return out
}
async function files(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...(await files(p)))
    else if (e.isFile() && e.name !== 'session.lock') out.push(p)
  }
  return out
}

export async function backups(id: string): Promise<HostBackup[]> {
  const dir = backupsDir(id)
  if (!existsSync(dir)) return []
  const out: HostBackup[] = []
  for (const f of await readdir(dir)) {
    const m = BACKUP.exec(f)
    if (m) out.push({ id: f, time: Number(m[1]), size: (await stat(join(dir, f))).size })
  }
  return out.sort((a, b) => b.time - a.time)
}

export async function backup(id: string): Promise<HostBackup> {
  const dir = serverDir(id)
  const live = running.get(id)?.status.state === 'running'
  if (live) {
    command(id, 'save-off')
    command(id, 'save-all flush')
    await new Promise((r) => setTimeout(r, 3000))
  }
  try {
    const list = await worlds(dir)
    if (!list.length) throw new Error('Мир ещё не создан: запустите сервер хотя бы раз')
    await mkdir(backupsDir(id), { recursive: true })
    const name = `${Date.now()}.zip`
    const target = join(backupsDir(id), name)
    const zip = new yazl.ZipFile()
    for (const w of list) for (const p of await files(join(dir, w))) zip.addFile(p, relative(dir, p).replaceAll('\\', '/'))
    zip.end()
    try {
      await pipeline(zip.outputStream, createWriteStream(`${target}.part`))
      await rename(`${target}.part`, target)
    } catch (e) {
      await rm(`${target}.part`, { force: true })
      throw e
    }
    return { id: name, time: Number(name.slice(0, 13)), size: (await stat(target)).size }
  } finally {
    if (live && running.has(id)) command(id, 'save-on')
  }
}

export async function restoreBackup(id: string, backupId: string): Promise<void> {
  if (running.has(id)) throw new Error('Сначала остановите сервер')
  if (!BACKUP.test(backupId)) throw new Error('Неверная копия')
  const dir = serverDir(id)
  const file = safeJoin(backupsDir(id), backupId)
  const tmp = join(dir, '.restoring')
  await rm(tmp, { recursive: true, force: true })
  await mkdir(tmp, { recursive: true })
  const zip = await new Promise<yauzl.ZipFile>((res, rej) => yauzl.open(file, { lazyEntries: true }, (e, z) => (e ? rej(e) : res(z!))))
  await new Promise<void>((resolve, reject) => {
    zip.on('entry', (entry: yauzl.Entry) => {
      if (entry.fileName.endsWith('/')) return zip.readEntry()
      let out: string
      try {
        out = safeJoin(tmp, entry.fileName)
      } catch (e) {
        return reject(e)
      }
      zip.openReadStream(entry, (err, stream) => {
        if (err || !stream) return reject(err)
        mkdir(dirname(out), { recursive: true })
          .then(() => pipeline(stream, createWriteStream(out)))
          .then(() => zip.readEntry(), reject)
      })
    })
    zip.on('end', resolve)
    zip.on('error', reject)
    zip.readEntry()
  }).finally(() => zip.close())
  for (const w of await readdir(tmp)) {
    await rm(join(dir, w), { recursive: true, force: true })
    await rename(join(tmp, w), join(dir, w))
  }
  await rm(tmp, { recursive: true, force: true })
}

export async function removeBackup(id: string, backupId: string): Promise<void> {
  if (!BACKUP.test(backupId)) throw new Error('Неверная копия')
  await rm(safeJoin(backupsDir(id), backupId), { force: true })
}

/* ---------- the client pack for this server ---------- */

/** the loader the game needs to join: mod and hybrid cores need theirs, plugin cores play on vanilla */
const CLIENT_LOADER: Record<CoreId, { loader: SharedPack['loader']; exact: boolean }> = {
  vanilla: { loader: 'vanilla', exact: false },
  paper: { loader: 'vanilla', exact: false },
  purpur: { loader: 'vanilla', exact: false },
  fabric: { loader: 'fabric', exact: true },
  forge: { loader: 'forge', exact: true },
  neoforge: { loader: 'neoforge', exact: true },
  mohist: { loader: 'forge', exact: false },
  youer: { loader: 'neoforge', exact: false }
}

/**
 * The pack a player needs to join this server: its Minecraft and loader, and every Modrinth mod in `mods/`
 * that is not server-only. Mods Modrinth does not know are left out (`skipped`).
 */
export async function clientPack(id: string): Promise<{ pack: SharedPack; skipped: string[] }> {
  const s = get(id)
  const { loader, exact } = CLIENT_LOADER[s.core]
  const pack: SharedPack = { format: SHARE_FORMAT, version: SHARE_VERSION, name: s.name.slice(0, 64), minecraft: s.minecraft, loader, ...(exact && s.build ? { loaderVersion: s.build } : {}), mods: [] }
  const skipped: string[] = []
  if (loader === 'vanilla') return { pack, skipped }
  const modsDir = join(serverDir(id), 'mods')
  const jars = existsSync(modsDir) ? (await readdir(modsDir)).filter((f) => f.endsWith('.jar')) : []
  if (!jars.length) return { pack, skipped }
  const hashes = new Map<string, string>()
  for (const f of jars) hashes.set(await fileHash(join(modsDir, f), 'sha1'), f)
  const versions = await postJson<Record<string, { id: string; project_id: string }>>(`${MODRINTH}/version_files`, { hashes: [...hashes.keys()], algorithm: 'sha1' })
  const projects = Object.values(versions).length
    ? await getJson<{ id: string; title: string; client_side: string }[]>(`${MODRINTH}/projects?ids=${encodeURIComponent(JSON.stringify([...new Set(Object.values(versions).map((v) => v.project_id))]))}`)
    : []
  const byId = new Map(projects.map((p) => [p.id, p]))
  for (const [hash, file] of hashes) {
    const v = versions[hash]
    const p = v && byId.get(v.project_id)
    if (!v || !p) skipped.push(file)
    else if (p.client_side !== 'unsupported') pack.mods.push({ source: 'modrinth', projectId: v.project_id, versionId: v.id, title: p.title })
  }
  return { pack, skipped }
}
