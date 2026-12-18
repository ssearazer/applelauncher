import { app, desktopCapturer } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import type { LaunchState } from '../shared/types'
import { getInstances } from './store'
import * as siteAccount from './site-account'

/*
 * Playing from the phone (applelauncher.site/remote).
 * A small helper (remote-agent/agent.cs) runs on the PC from Windows start-up and keeps a socket open to the site.
 * The phone's command reaches the helper, which runs `AppleLauncher.exe --remote=<cmd>:<id>:<pack>`: a closed launcher
 * starts, a running one gets the line through its single-instance hand-off. This module carries the command out and
 * tells the site how it went: the launcher's packs, the game's state and a picture of the game window.
 */

const AGENT = 'AppleLauncherRemote.exe'
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
const RUN_NAME = 'AppleLauncherRemote'
const DEV_SITE = !app.isPackaged ? process.env.AL_SITE : undefined

interface Config { ws: string; token: string; exe: string; args?: string; pc: number }

export const supported = () => process.platform === 'win32'
const dir = () => join(app.getPath('userData'), 'remote')
const configFile = () => join(dir(), 'remote.json')
const bundled = () => (app.isPackaged ? join(process.resourcesPath, 'remote', AGENT) : join(app.getAppPath(), 'build', 'remote', AGENT))

function config(): Config | undefined {
  try {
    return JSON.parse(readFileSync(configFile(), 'utf8')) as Config
  } catch {
    return undefined
  }
}
export const enabled = () => supported() && !!config()

/** where the helper connects: the site's own address, or a local copy while developing */
function socketUrl(): string {
  if (DEV_SITE && process.env.AL_REMOTE_WS) return process.env.AL_REMOTE_WS
  return `${(DEV_SITE || siteAccount.SITE).replace(/^http/, 'ws')}/api/acc/remote/ws`
}

const run = (file: string, args: string[]) => new Promise<void>((resolve) => execFile(file, args, { windowsHide: true }, () => resolve()))
const stopAgent = () => run('taskkill', ['/IM', AGENT, '/F'])
function startAgent() {
  const exe = join(dir(), AGENT)
  if (!existsSync(exe)) return
  // own working folder: an inherited one (the launcher's install folder) would keep that folder busy and break the next install
  spawn(exe, [], { cwd: dir(), detached: true, stdio: 'ignore', windowsHide: true }).unref()
}

/** puts the bundled helper into the user's folder (an update of the launcher can then replace its own files freely) */
async function installAgent(): Promise<void> {
  const from = bundled()
  if (!existsSync(from)) throw new Error('Помощник для запуска с телефона не найден в установке лаунчера. Переустановите AppleLauncher')
  const to = join(dir(), AGENT)
  const same = existsSync(to) && (await readFile(from)).equals(await readFile(to))
  if (same) return
  await stopAgent()
  await mkdir(dir(), { recursive: true })
  await copyFile(from, to)
}

/** turns it on: a key for this PC from the site, the helper copied, started now and with Windows */
export async function enable(): Promise<void> {
  if (!supported()) throw new Error('Запуск с телефона пока работает только на Windows')
  if (!siteAccount.signedIn()) throw new Error('Войдите в аккаунт applelauncher.site в настройках лаунчера')
  const old = config()
  const { pc, token } = await siteAccount.api<{ pc: number; token: string }>('remote/register', { name: hostname().slice(0, 60), pc: old?.pc })
  await installAgent()
  // in development the launcher is electron.exe with the app folder in front of the arguments
  const cfg: Config = { ws: socketUrl(), token, exe: process.execPath, pc, ...(app.isPackaged ? {} : { args: `"${app.getAppPath()}" ` }) }
  await writeFile(configFile(), JSON.stringify(cfg), 'utf8')
  await run('reg', ['add', RUN_KEY, '/v', RUN_NAME, '/t', 'REG_SZ', '/d', `"${join(dir(), AGENT)}"`, '/f'])
  await stopAgent() // an old helper still holds the old key
  startAgent()
  lastPacks = ''
  void report({})
  startHeartbeat()
}

/** turns it off everywhere: the site forgets the PC, the helper stops and no longer starts with Windows */
export async function disable(): Promise<void> {
  const cfg = config()
  if (cfg) await siteAccount.api('remote/unlink', { pc: cfg.pc }).catch(() => undefined)
  await stopAgent()
  await run('reg', ['delete', RUN_KEY, '/v', RUN_NAME, '/f'])
  await rm(configFile(), { force: true })
  stopHeartbeat()
}

export const decline = () => siteAccount.api('remote/decline', {})

/* ---------- telling the site how things are ---------- */

let lastPacks = ''
let game: 'idle' | 'launching' | 'running' | 'error' = 'idle'
let gamePack = ''
let heartbeat: NodeJS.Timeout | undefined

async function report(extra: Record<string, unknown>, launcher = true): Promise<void> {
  const cfg = config()
  if (!cfg || !siteAccount.signedIn()) return
  const packs = getInstances()
    .map((i) => ({ id: i.id, name: i.name, minecraft: i.minecraft, loader: i.loader, last: i.lastPlayed ?? 0 }))
    .sort((a, b) => b.last - a.last)
  const json = JSON.stringify(packs)
  const body: Record<string, unknown> = { pc: cfg.pc, launcher, game, instance: gamePack, ...extra }
  if (json !== lastPacks) body.instances = packs
  try {
    await siteAccount.api('remote/state', body)
    if (body.instances) lastPacks = json
  } catch (e) {
    // the PC was unlinked from the phone: forget it here too
    if (/Не найдено/.test(String((e as Error).message))) await disable()
  }
}
function startHeartbeat() {
  heartbeat ??= setInterval(() => void report({}), 2 * 60_000)
}
function stopHeartbeat() {
  if (heartbeat) clearInterval(heartbeat)
  heartbeat = undefined
}

/** on start-up: a newer bundled helper replaces the old one, the helper runs, the site hears from us */
export async function startup(): Promise<void> {
  if (!enabled()) return
  try {
    const cfg = config()!
    // the launcher may have moved (reinstalled elsewhere): the helper must start the right file
    if (app.isPackaged && cfg.exe !== process.execPath) await writeFile(configFile(), JSON.stringify({ ...cfg, exe: process.execPath }), 'utf8')
    await installAgent()
    startAgent()
  } catch (e) {
    console.error('[remote]', (e as Error).message)
  }
  void report({})
  startHeartbeat()
}

/** the launcher is closing: the phone shows it as closed at once */
export async function shutdown(): Promise<void> {
  if (!enabled()) return
  await Promise.race([report({}, false), new Promise((r) => setTimeout(r, 1500))])
}

/* ---------- carrying out a command ---------- */

export interface Command { cmd: 'open' | 'launch' | 'stop' | 'shot'; id: string; pack: string }
export function parseArg(argv: string[]): Command | undefined {
  const a = argv.find((x) => x.startsWith('--remote='))
  const m = a && /^--remote=(open|launch|stop|shot):([\w.-]{1,40}):([\w.-]{0,80})$/.exec(a)
  return m ? { cmd: m[1] as Command['cmd'], id: m[2], pack: m[3] } : undefined
}

export interface Hooks {
  show(): void
  launch(pack: string): void
  close(): Promise<void>
  playing(): string | undefined
}

let pendingShot: { cmd?: string } | undefined
let menuSeen = false

export async function handle(c: Command, hooks: Hooks): Promise<void> {
  if (!enabled()) return
  const done = (phase: 'got' | 'done' | 'error', error?: string) => report({ cmd: { id: c.id, phase, error } })
  try {
    if (c.cmd === 'open') {
      hooks.show()
      return void (await done('done'))
    }
    if (c.cmd === 'stop') {
      if (!hooks.playing()) return void (await done('error', 'Игра не запущена'))
      await hooks.close()
      return void (await done('done'))
    }
    if (c.cmd === 'shot') {
      if (!hooks.playing()) return void (await done('error', 'Игра не запущена'))
      await done('got')
      await sendShot()
      return void (await done('done'))
    }
    // launch
    if (hooks.playing()) return void (await done('error', 'Игра уже запущена'))
    const inst = getInstances().find((i) => i.id === c.pack)
    if (!inst) return void (await done('error', 'Такой сборки на компьютере нет'))
    await done('got')
    gamePack = inst.name
    menuSeen = false
    pendingShot = { cmd: c.id }
    hooks.launch(inst.id)
  } catch (e) {
    await done('error', (e as Error).message).catch(() => undefined)
  }
}

/** follows the game's start so the phone can show it; the first picture is taken once the title screen is up */
export function noteLaunch(s: LaunchState, name?: string): void {
  if (!enabled()) return
  const next = s.phase === 'running' ? 'running' : s.phase === 'error' ? 'error' : s.phase === 'idle' ? 'idle' : 'launching'
  if (name) gamePack = name
  if (next === game && next !== 'error') return
  game = next
  void report({ detail: s.phase === 'error' ? s.error ?? '' : '' })
  if (next === 'running' && pendingShot) void firstShot()
  if (next === 'idle' || next === 'error') pendingShot = undefined
}

/** the game log tells when the title screen is ready (the sound engine starts right before it) */
export function noteLog(line: string): void {
  if (!menuSeen && /Sound engine started|OpenAL initialized/i.test(line)) menuSeen = true
}

async function firstShot(): Promise<void> {
  const want = pendingShot
  // up to two minutes for the window and the title screen
  for (let t = 0; t < 120 && pendingShot === want && game === 'running'; t += 2) {
    if (menuSeen && (await gameWindow())) break
    await new Promise((r) => setTimeout(r, 2000))
  }
  if (pendingShot !== want || game !== 'running') return
  pendingShot = undefined
  await new Promise((r) => setTimeout(r, 4000)) // the menu fades in
  await sendShot().catch((e) => console.error('[remote] shot', (e as Error).message))
  if (want?.cmd) void report({ cmd: { id: want.cmd, phase: 'done' } })
}

async function gameWindow() {
  const list = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1280, height: 720 } })
  return list.find((w) => /^Minecraft/i.test(w.name))
}

/** a picture of the game window only (never the whole screen), sent to the phone */
async function sendShot(): Promise<void> {
  const cfg = config()
  if (!cfg) return
  const w = await gameWindow()
  if (!w || w.thumbnail.isEmpty()) throw new Error('Окно игры не найдено. Возможно, компьютер заблокирован')
  const jpeg = w.thumbnail.toJPEG(78)
  await siteAccount.api('remote/shot', { pc: cfg.pc, jpeg: jpeg.toString('base64') })
}

/** size of the helper in the installation, for the settings page */
export async function info(): Promise<{ supported: boolean; enabled: boolean; installed: boolean }> {
  const installed = supported() && (await stat(bundled()).then(() => true, () => false))
  return { supported: supported(), enabled: enabled(), installed }
}
