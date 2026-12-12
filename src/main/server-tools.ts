/*
 * Server tools (1.7): world rules, player lists, the schedule, worlds, load and playtime of the servers in Hosting.
 * Everything here talks to a running server through its console with the game's own commands (see hosting.vanilla)
 * and reads the server's files when it is stopped.
 */
import { execFile } from 'node:child_process'
import { createWriteStream, existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { dialog, shell, type BrowserWindow } from 'electron'
import yauzl from 'yauzl'
import yazl from 'yazl'
import {
  CORES, WORLD_NAME, WORLD_RULES, compareMc, crossed, gameruleReply, levelType, playerEvent, ruleFromGame, ruleName, ruleToGame, rulesFor,
  type GameEvent, type HostSample, type HostSchedule, type HostedServer, type ListEntry, type PlayerLists, type RuleId, type RulesState, type ServerWorld, type WorldType
} from '../shared/hosting'
import * as hosting from './hosting'
import { getInstance, getInstances, instanceDir, readStore, safeJoin, writeJson } from './store'

const NICK = /^[A-Za-z0-9_]{3,16}$/
function nick(n: string): string {
  if (!NICK.test(n)) throw new Error('Неверный ник')
  return n
}

/* ---------- world rules ---------- */


export async function rules(id: string): Promise<RulesState> {
  const s = hosting.get(id)
  const list = rulesFor(s.minecraft)
  const saved = s.rules ?? {}
  const values: RulesState['values'] = {}
  for (const r of list) values[r.id] = saved[r.id] ?? r.def
  if (!hosting.isRunning(id)) return { live: false, values, ids: list.map((r) => r.id) }
  // ask the game one rule at a time; its answers stay out of the console
  for (const r of list) {
    const name = ruleName(r, s.minecraft)!
    const reply = await hosting.ask(id, hosting.vanilla(id, `gamerule ${name}`), new RegExp(`Gamerule ${name} is currently set to`), 2500, new RegExp(`Gamerule ${name} is currently set to|gamerule ${name}`))
    const g = reply && gameruleReply(reply)
    const v = g ? ruleFromGame(r, g[1]) : undefined
    if (v !== undefined) values[r.id] = v
  }
  return { live: true, values, ids: list.map((r) => r.id) }
}

export async function setRule(id: string, ruleId: RuleId, value: boolean | number): Promise<void> {
  const s = hosting.get(id)
  const r = WORLD_RULES.find((x) => x.id === ruleId)
  const name = r && ruleName(r, s.minecraft)
  if (!r || !name) throw new Error('Это правило не поддерживает версия сервера')
  if (r.kind === 'percent' && (typeof value !== 'number' || value < 0 || value > 100)) throw new Error('Нужно число от 0 до 100')
  hosting.patch(id, { rules: { ...s.rules, [ruleId]: r.kind === 'percent' ? Math.round(Number(value)) : !!value } })
  if (hosting.isRunning(id)) hosting.command(id, hosting.vanilla(id, `gamerule ${name} ${ruleToGame(r, value, s.minecraft)}`))
}

/** the rules the player chose are put back every time the server is ready, so they follow world switches too */
function applyRules(id: string) {
  const s = hosting.get(id)
  for (const r of rulesFor(s.minecraft)) {
    const v = s.rules?.[r.id]
    if (v === undefined) continue
    void hosting.ask(id, hosting.vanilla(id, `gamerule ${ruleName(r, s.minecraft)} ${ruleToGame(r, v, s.minecraft)}`), /Gamerule .* is now set to/, 2000, /Gamerule .* is now set to|^> .*gamerule/)
  }
}

const TIMES = { morning: 0, day: 6000, evening: 12000, night: 18000 } as const
export function setTime(id: string, t: keyof typeof TIMES) {
  if (!(t in TIMES)) throw new Error('Неверное время')
  hosting.command(id, hosting.vanilla(id, `time set ${TIMES[t]}`))
}
export function setWeather(id: string, w: 'clear' | 'rain' | 'thunder') {
  if (!['clear', 'rain', 'thunder'].includes(w)) throw new Error('Неверная погода')
  hosting.command(id, hosting.vanilla(id, `weather ${w}`))
}

/* ---------- player lists ---------- */

type ListKind = 'ops' | 'whitelist' | 'bans'
const FILES: Record<ListKind, string> = { ops: 'ops.json', whitelist: 'whitelist.json', bans: 'banned-players.json' }

async function readList(id: string, kind: ListKind): Promise<Record<string, unknown>[]> {
  const f = join(hosting.serverDir(id), FILES[kind])
  if (!existsSync(f)) return []
  try {
    const v = JSON.parse(await readFile(f, 'utf8'))
    return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && typeof x.name === 'string') : []
  } catch {
    return []
  }
}

export async function lists(id: string): Promise<PlayerLists> {
  const [ops, wl, bans] = await Promise.all((['ops', 'whitelist', 'bans'] as const).map((k) => readList(id, k)))
  const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
  const props = await hosting.properties(id)
  return {
    ops: ops.map((o) => ({ name: String(o.name), level: typeof o.level === 'number' ? o.level : undefined })),
    whitelist: wl.map((o) => ({ name: String(o.name) })),
    bans: bans.map((o) => ({ name: String(o.name), reason: str(o.reason), source: str(o.source), created: str(o.created) })),
    whitelistOn: props['white-list'] === 'true'
  }
}

const ADD: Record<ListKind, string> = { ops: 'op', whitelist: 'whitelist add', bans: 'ban' }
const REMOVE: Record<ListKind, string> = { ops: 'deop', whitelist: 'whitelist remove', bans: 'pardon' }

/** while the server runs the game changes its own lists; when it is stopped, a name can still be taken off a list */
export async function listAdd(id: string, kind: ListKind, name: string): Promise<PlayerLists> {
  if (!hosting.isRunning(id)) throw new Error('Добавлять можно, пока сервер запущен: игра сама узнаёт данные игрока')
  hosting.command(id, hosting.vanilla(id, `${ADD[kind]} ${nick(name)}`))
  await new Promise((r) => setTimeout(r, 700))
  return lists(id)
}
export async function listRemove(id: string, kind: ListKind, name: string): Promise<PlayerLists> {
  nick(name)
  if (hosting.isRunning(id)) {
    hosting.command(id, hosting.vanilla(id, `${REMOVE[kind]} ${name}`))
    await new Promise((r) => setTimeout(r, 700))
  } else {
    const f = join(hosting.serverDir(id), FILES[kind])
    const rest = (await readList(id, kind)).filter((o) => String(o.name).toLowerCase() !== name.toLowerCase())
    if (existsSync(f)) await writeFile(f, JSON.stringify(rest, null, 2))
  }
  return lists(id)
}
export async function setWhitelist(id: string, on: boolean): Promise<PlayerLists> {
  await hosting.setProperties(id, { 'white-list': String(on) })
  if (hosting.isRunning(id)) hosting.command(id, hosting.vanilla(id, `whitelist ${on ? 'on' : 'off'}`))
  return lists(id)
}

/* ---------- schedule ---------- */

export function setSchedule(id: string, sc: HostSchedule): HostedServer {
  return hosting.patch(id, { schedule: sc })
}

const emptySince = new Map<string, number>()
const lastAuto = new Map<string, number>()
const restartWarned = new Map<string, number>()

function minus(hhmm: string, min: number): string {
  const [h, m] = hhmm.split(':').map(Number)
  const t = (((h * 60 + m - min) % 1440) + 1440) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
const say = (id: string, text: string) => hosting.isRunning(id) && hosting.command(id, hosting.vanilla(id, `say ${text}`))

async function autoBackup(id: string, keep: number) {
  const b = await hosting.backup(id)
  const list = [...(hosting.get(id).autoBackups ?? []), b.id]
  const extra = list.length > keep ? list.slice(0, list.length - keep) : []
  for (const old of extra) await hosting.removeBackup(id, old).catch(() => undefined)
  hosting.patch(id, { autoBackups: list.slice(extra.length) })
}

let prev = new Date()
async function tick() {
  const now = new Date()
  const from = prev
  prev = now
  for (const s of hosting.list()) {
    const sc = s.schedule
    const st = hosting.status(s.id)
    const on = st.state === 'running'
    // one-off events: start the server 10 minutes before, if asked
    for (const e of events().filter((x) => x.serverId === s.id && x.autostart)) {
      if (st.state === 'stopped' && e.at - 10 * 60_000 > from.getTime() && e.at - 10 * 60_000 <= now.getTime()) void hosting.start(s.id).catch(() => undefined)
    }
    if (!sc) continue
    try {
      if (sc.start?.on && st.state === 'stopped' && sc.start.days.includes(now.getDay()) && crossed(sc.start.time, from, now)) await hosting.start(s.id)
      if (sc.stop?.on && on && crossed(sc.stop.time, from, now)) {
        say(s.id, 'Сервер выключается по расписанию')
        setTimeout(() => void hosting.stop(s.id), 5000)
      }
      if (sc.restart?.on && on) {
        if (crossed(minus(sc.restart.time, 5), from, now)) {
          say(s.id, 'Через 5 минут перезапуск сервера')
          restartWarned.set(s.id, now.getTime())
        }
        if (crossed(sc.restart.time, from, now)) {
          say(s.id, 'Перезапуск сервера')
          setTimeout(() => void hosting.restart(s.id), 3000)
        }
      }
      if (sc.idle?.on && on) {
        if (st.players.length) emptySince.delete(s.id)
        else {
          const since = emptySince.get(s.id) ?? now.getTime()
          emptySince.set(s.id, since)
          if (now.getTime() - since >= sc.idle.minutes * 60_000) {
            emptySince.delete(s.id)
            void hosting.stop(s.id)
          }
        }
      }
      if (sc.backup?.on && on) {
        const last = lastAuto.get(s.id) ?? st.startedAt ?? now.getTime()
        if (now.getTime() - last >= sc.backup.hours * 3_600_000) {
          lastAuto.set(s.id, now.getTime())
          void autoBackup(s.id, Math.max(1, sc.backup.keep)).catch(() => undefined)
        }
      }
    } catch {
      // a failed planned action is retried at its next time; the console shows why
    }
  }
}

/* ---------- worlds ---------- */

async function size(dir: string): Promise<{ bytes: number; modified: number }> {
  let bytes = 0
  let modified = 0
  for (const e of await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => [])) {
    if (!e.isFile()) continue
    const st = await stat(join(e.parentPath, e.name)).catch(() => undefined)
    if (st) {
      bytes += st.size
      modified = Math.max(modified, st.mtimeMs)
    }
  }
  return { bytes, modified }
}
/** Paper and Purpur keep the Nether and the End next to the world as <name>_nether and <name>_the_end */
const dims = (name: string) => [name, `${name}_nether`, `${name}_the_end`]
async function currentWorld(id: string) {
  return (await hosting.properties(id))['level-name'] || 'world'
}

export async function worlds(id: string): Promise<ServerWorld[]> {
  const dir = hosting.serverDir(id)
  const cur = await currentWorld(id)
  const names = new Set<string>()
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && existsSync(join(dir, e.name, 'level.dat'))) names.add(e.name)
  for (const n of [...names]) if (/_(nether|the_end)$/.test(n) && names.has(n.replace(/_(nether|the_end)$/, ''))) names.delete(n)
  const out: ServerWorld[] = []
  for (const name of names) {
    let bytes = 0
    let modified = 0
    for (const d of dims(name)) {
      if (!existsSync(join(dir, d))) continue
      const z = await size(join(dir, d))
      bytes += z.bytes
      modified = Math.max(modified, z.modified)
    }
    out.push({ name, current: name === cur, size: bytes, modified })
  }
  // the current world is listed even before its first start (it is created then)
  if (!names.has(cur)) out.push({ name: cur, current: true, size: 0, modified: 0 })
  return out.sort((a, b) => Number(b.current) - Number(a.current) || b.modified - a.modified)
}

function needStopped(id: string) {
  if (hosting.status(id).state !== 'stopped') throw new Error('Сначала остановите сервер')
}
function worldDir(id: string, name: string) {
  if (!WORLD_NAME.test(name)) throw new Error('Неверное имя мира')
  return safeJoin(hosting.serverDir(id), name)
}

export async function useWorld(id: string, name: string): Promise<void> {
  needStopped(id)
  if (!existsSync(join(worldDir(id, name), 'level.dat'))) throw new Error('Мир не найден')
  if ((await worlds(id)).some((w) => w.current && w.size > 0)) await hosting.backup(id)
  await hosting.setProperties(id, { 'level-name': name })
}

export async function newWorld(id: string, p: { name: string; seed: string; type: WorldType }): Promise<void> {
  needStopped(id)
  if (existsSync(worldDir(id, p.name))) throw new Error('Мир с таким именем уже есть')
  await hosting.setProperties(id, { 'level-name': p.name, 'level-seed': p.seed.trim().slice(0, 64), 'level-type': levelType(p.type, hosting.get(id).minecraft) })
}

export async function removeWorld(id: string, name: string): Promise<void> {
  if (name === (await currentWorld(id))) throw new Error('Текущий мир удалить нельзя: сначала выберите другой')
  for (const d of dims(name)) {
    const p = worldDir(id, d)
    if (existsSync(p)) await shell.trashItem(p)
  }
}

async function zipDirs(root: string, names: string[], target: string) {
  const zip = new yazl.ZipFile()
  for (const n of names) {
    const base = join(root, n)
    if (!existsSync(base)) continue
    for (const e of await readdir(base, { withFileTypes: true, recursive: true })) {
      if (!e.isFile() || e.name === 'session.lock') continue
      const full = join(e.parentPath, e.name)
      zip.addFile(full, relative(root, full).replaceAll('\\', '/'))
    }
  }
  zip.end()
  await pipeline(zip.outputStream, createWriteStream(`${target}.part`))
  await rename(`${target}.part`, target)
}

export async function exportWorld(win: BrowserWindow | null, id: string, name: string): Promise<boolean> {
  worldDir(id, name)
  const opts = { defaultPath: `${name}.zip`, filters: [{ name: 'ZIP', extensions: ['zip'] }] }
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (r.canceled || !r.filePath) return false
  const live = hosting.isRunning(id) && name === (await currentWorld(id))
  if (live) {
    hosting.command(id, hosting.vanilla(id, 'save-off'))
    hosting.command(id, hosting.vanilla(id, 'save-all flush'))
    await new Promise((res) => setTimeout(res, 3000))
  }
  try {
    await zipDirs(hosting.serverDir(id), dims(name), r.filePath)
  } finally {
    if (live && hosting.isRunning(id)) hosting.command(id, hosting.vanilla(id, 'save-on'))
  }
  return true
}

function freeName(id: string, want: string): string {
  const base = (want.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'world').slice(0, 32)
  let name = WORLD_NAME.test(base) ? base : 'world'
  for (let i = 2; existsSync(join(hosting.serverDir(id), name)); i++) name = `${base.slice(0, 30)} ${i}`
  return name
}

async function importFolder(id: string, src: string, want: string): Promise<string> {
  if (!existsSync(join(src, 'level.dat'))) throw new Error('В папке нет level.dat: это не мир Minecraft')
  const name = freeName(id, want)
  await cp(src, join(hosting.serverDir(id), name), { recursive: true, filter: (p) => !p.endsWith('session.lock') })
  return name
}

async function importZip(id: string, file: string, want: string): Promise<string> {
  const zip = await new Promise<yauzl.ZipFile>((res, rej) => yauzl.open(file, { lazyEntries: true }, (e, z) => (e || !z ? rej(e ?? new Error('Не удалось открыть архив')) : res(z))))
  const entries: yauzl.Entry[] = []
  await new Promise<void>((res, rej) => {
    zip.on('entry', (e: yauzl.Entry) => {
      entries.push(e)
      zip.readEntry()
    })
    zip.on('end', res)
    zip.on('error', rej)
    zip.readEntry()
  })
  // the world is where level.dat is closest to the top of the archive
  const level = entries.filter((e) => /(^|\/)level\.dat$/.test(e.fileName)).sort((a, b) => a.fileName.length - b.fileName.length)[0]
  if (!level) {
    zip.close()
    throw new Error('В архиве нет level.dat: это не мир Minecraft')
  }
  const prefix = level.fileName.slice(0, -'level.dat'.length)
  const name = freeName(id, want || prefix.split('/').filter(Boolean).pop() || 'world')
  const target = join(hosting.serverDir(id), name)
  let total = 0
  try {
    for (const e of entries) {
      if (!e.fileName.startsWith(prefix) || e.fileName.endsWith('/')) continue
      const rel = e.fileName.slice(prefix.length)
      if (!rel || rel.endsWith('session.lock')) continue
      total += e.uncompressedSize
      if (total > 8 * 1024 ** 3) throw new Error('Мир в архиве больше 8 ГБ')
      const out = safeJoin(target, rel)
      await mkdir(dirname(out), { recursive: true })
      const stream = await new Promise<NodeJS.ReadableStream>((res, rej) => zip.openReadStream(e, (err, st) => (err || !st ? rej(err) : res(st))))
      await pipeline(stream, createWriteStream(out))
    }
  } catch (e) {
    await rm(target, { recursive: true, force: true })
    throw e
  } finally {
    zip.close()
  }
  return name
}

/** a world from a folder or a .zip the player picked or dropped */
export async function importWorld(win: BrowserWindow | null, id: string, path?: string): Promise<string | undefined> {
  let src = path
  if (!src) {
    const opts = { properties: ['openFile' as const, 'openDirectory' as const], filters: [{ name: 'Мир (папка или ZIP)', extensions: ['zip'] }] }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return undefined
    src = r.filePaths[0]
  }
  const st = await stat(src).catch(() => undefined)
  if (!st) throw new Error('Файл не найден')
  const want = src.split(/[\\/]/).pop()!.replace(/\.zip$/i, '')
  return st.isDirectory() ? importFolder(id, src, want) : importZip(id, src, want)
}

export interface SingleWorld { instance: string; instanceName: string; world: string; modified: number }
/** worlds of single player from the launcher's profiles */
export async function singleplayerWorlds(): Promise<SingleWorld[]> {
  const out: SingleWorld[] = []
  for (const i of getInstances()) {
    const saves = join(instanceDir(i.id), 'saves')
    for (const e of await readdir(saves, { withFileTypes: true }).catch(() => [])) {
      const lvl = await stat(join(saves, e.name, 'level.dat')).catch(() => undefined)
      if (e.isDirectory() && lvl) out.push({ instance: i.id, instanceName: i.name, world: e.name, modified: lvl.mtimeMs })
    }
  }
  return out.sort((a, b) => b.modified - a.modified)
}
export async function importSingle(id: string, instance: string, world: string): Promise<string> {
  const src = safeJoin(join(instanceDir(getInstance(instance).id), 'saves'), world)
  return importFolder(id, src, world)
}

/* ---------- load: TPS, CPU, memory; playtime ---------- */

const samples = new Map<string, HostSample[]>()
const cpuPrev = new Map<string, { at: number; sec: number }>()
export const loadHistory = (id: string): HostSample[] => samples.get(id) ?? []

function procStats(pid: number): Promise<{ cpuSec: number; memMb: number } | undefined> {
  return new Promise((res) => {
    if (process.platform === 'win32') {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p=Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if($p){"$($p.CPU) $($p.WorkingSet64)"}`], { windowsHide: true, timeout: 8000 }, (e, out) => {
        const [c, m] = String(out).trim().split(/\s+/).map((x) => Number(x.replace(',', '.')))
        res(e || !Number.isFinite(c) || !Number.isFinite(m) ? undefined : { cpuSec: c, memMb: m / 1048576 })
      })
    } else {
      execFile('ps', ['-o', 'cputime=,rss=', '-p', String(pid)], { timeout: 5000 }, (e, out) => {
        const [t, rss] = String(out).trim().split(/\s+/)
        const parts = (t ?? '').split(/[-:]/).map(Number).reverse()
        const sec = (parts[0] ?? 0) + (parts[1] ?? 0) * 60 + (parts[2] ?? 0) * 3600 + (parts[3] ?? 0) * 86400
        res(e || !rss ? undefined : { cpuSec: sec, memMb: Number(rss) / 1024 })
      })
    }
  })
}

async function tps(id: string): Promise<number | undefined> {
  const s = hosting.get(id)
  if (CORES[s.core].pluginLoaders.length) {
    const r = await hosting.ask(id, 'tps', /TPS from last/, 4000, /TPS from last|^> tps$/)
    const m = r && /TPS from last[^:]*:\s*\*?([\d.]+)/.exec(r)
    return m ? Math.min(20, Number(m[1])) : undefined
  }
  if (compareMc(s.minecraft, '1.20.3') < 0) return undefined
  const r = await hosting.ask(id, 'tick query', /Average time per tick/, 4000, /Target tick rate|Average time per tick|Percentiles|Sample:|The game is running normally|tick query/)
  const m = r && /Average time per tick: ([\d.]+)ms/.exec(r)
  return m ? Math.min(20, Math.round((1000 / Math.max(50, Number(m[1]))) * 10) / 10) : undefined
}

async function sample(id: string) {
  const p = hosting.pid(id)
  if (!p || !hosting.isRunning(id)) return
  const [t, ps] = await Promise.all([tps(id).catch(() => undefined), procStats(p)])
  let cpu: number | undefined
  if (ps) {
    const before = cpuPrev.get(id)
    cpuPrev.set(id, { at: Date.now(), sec: ps.cpuSec })
    if (before) cpu = Math.max(0, Math.min(100, Math.round(((ps.cpuSec - before.sec) / ((Date.now() - before.at) / 1000) / cpus().length) * 1000) / 10))
  }
  const mem = ps ? Math.round(ps.memMb) : undefined
  const list = [...(samples.get(id) ?? []), { at: Date.now(), tps: t, cpu, mem, players: hosting.status(id).players.length }].slice(-60)
  samples.set(id, list)
  hosting.statusPatch(id, { tps: t, cpu, mem })
}

const sessions = new Map<string, Map<string, number>>()
function addPlaytime(id: string, name: string, since: number) {
  const min = Math.round((Date.now() - since) / 60_000)
  if (min <= 0) return
  const s = hosting.get(id)
  hosting.patch(id, { playtime: { ...s.playtime, [name]: (s.playtime?.[name] ?? 0) + min } })
}
function onLine(id: string, l: string) {
  const ev = playerEvent(l)
  if (!ev.join && !ev.leave) return
  const m = sessions.get(id) ?? new Map<string, number>()
  sessions.set(id, m)
  if (ev.join) m.set(ev.join, Date.now())
  if (ev.leave && m.has(ev.leave)) {
    addPlaytime(id, ev.leave, m.get(ev.leave)!)
    m.delete(ev.leave)
  }
}
function onStopped(id: string) {
  for (const [name, since] of sessions.get(id) ?? []) addPlaytime(id, name, since)
  sessions.delete(id)
  samples.delete(id)
  cpuPrev.delete(id)
  emptySince.delete(id)
  lastAuto.delete(id)
}

/* ---------- "play together": reminders ---------- */

export interface StoredEvent extends GameEvent { key: string; chat: number; serverId?: string; autostart?: boolean; reminded?: boolean }
const EVENTS = 'events.json'
const events = () => readStore<StoredEvent[]>(EVENTS, []).filter((e) => e.at > Date.now() - 6 * 3_600_000)
export function remember(e: StoredEvent) {
  writeJson(EVENTS, [...events().filter((x) => x.key !== e.key), e])
}
export function forget(key: string) {
  writeJson(EVENTS, events().filter((x) => x.key !== key))
}
let notifyEvent: (e: StoredEvent) => void = () => undefined
function remind() {
  const list = events()
  let changed = false
  for (const e of list) {
    if (!e.reminded && e.at - Date.now() <= 10 * 60_000 && e.at > Date.now() - 30 * 60_000) {
      e.reminded = true
      changed = true
      notifyEvent(e)
    }
  }
  if (changed) writeJson(EVENTS, list)
}

/* ---------- start ---------- */

export function init(o: { notify: (e: StoredEvent) => void }) {
  notifyEvent = o.notify
  hosting.hook({ ready: applyRules, line: onLine, stopped: onStopped })
  setInterval(() => {
    void tick()
    remind()
    for (const s of hosting.list()) if (hosting.isRunning(s.id)) void sample(s.id)
  }, 30_000)
}

export type { HostedServer }
