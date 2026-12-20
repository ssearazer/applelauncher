import { MinecraftFolder, Version, launch, createMinecraftProcessWatcher, type ResolvedVersion } from '@xmcl/core'
import { begin as beginSession } from './sessions'
import { autoBackup, startTimer, stopTimer } from './worlds'
import { perfPlan } from './perf'
import { prepareOverlay } from './overlay'
import {
  getVersionList, installTask, installDependenciesTask, installFabric, installQuiltVersion,
  installForgeTask, installNeoForgedTask, getLoaderArtifactListFor, getQuiltLoaderVersionsByMinecraft,
  installJavaRuntimeTask, type JavaRuntimeManifest, type MinecraftVersion
} from '@xmcl/installer'
import type { Task } from '@xmcl/task'
import { Agent, interceptors } from 'undici'
import { execFile, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync, type WriteStream } from 'node:fs'
import { readdir, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { Instance, InstalledVersion, LaunchState, Loader, McVersion } from '../shared/types'
import { ensureFresh } from './accounts'
import { getInstance, getInstances, getSettings, instanceDir, logsDir, gameRoot, updateInstance } from './store'
import { getJson, request } from './net'
import { forgeArtifact, forgeVersionsFor } from '../shared/forge'
import { ensureInServerList } from './serverlist'
import { errorText, neoForgeMatches, splitArgs } from '../shared/pure'
import { javaExecutable, mojangRuntimePlatform } from '../shared/platform'
export { neoForgeMatches, splitArgs }

type Emit = (s: LaunchState) => void
type Log = (line: string) => void

/* ---------- metadata ---------- */

let manifest: { at: number; versions: MinecraftVersion[] } | undefined
async function versionManifest(): Promise<MinecraftVersion[]> {
  if (!manifest || Date.now() - manifest.at > 10 * 60_000) manifest = { at: Date.now(), versions: (await getVersionList()).versions }
  return manifest.versions
}

export async function listMinecraft(): Promise<McVersion[]> {
  return (await versionManifest()).map(({ id, type, releaseTime }) => ({ id, type: type as McVersion['type'], releaseTime }))
}

/** Mojang's description of one version: where its server jar is and which Java it needs. */
export async function versionMeta(mc: string): Promise<{ server?: { url: string; sha1: string }; java: { component: string; majorVersion: number } }> {
  const v = (await versionManifest()).find((x) => x.id === mc)
  if (!v) throw new Error(`Версия Minecraft ${mc} не найдена`)
  const j = await getJson<{ downloads?: { server?: { url: string; sha1: string } }; javaVersion?: { component: string; majorVersion: number } }>(v.url)
  return { server: j.downloads?.server, java: j.javaVersion ?? { component: 'jre-legacy', majorVersion: 8 } }
}

const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge'
let forgeCache: { at: number; xml: string; promos: Record<string, string> } | undefined
/** Forge builds for a game version, from Forge's own maven (kept for 10 minutes). */
async function forgeVersions(mc: string): Promise<string[]> {
  if (!forgeCache || Date.now() - forgeCache.at > 600_000) {
    const [xml, promos] = await Promise.all([
      request(`${FORGE_MAVEN}/maven-metadata.xml`).then((r) => r.text()),
      getJson<{ promos: Record<string, string> }>('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json').then((r) => r.promos, () => ({}))
    ])
    forgeCache = { at: Date.now(), xml, promos }
  }
  return forgeVersionsFor(forgeCache.xml, mc, forgeCache.promos)
}

export async function listLoaderVersions(loader: Loader, mc: string): Promise<string[]> {
  switch (loader) {
    case 'vanilla':
      return []
    case 'fabric':
      return (await getLoaderArtifactListFor(mc)).map((a) => a.loader.version)
    case 'quilt':
      return (await getQuiltLoaderVersionsByMinecraft({ minecraftVersion: mc })).map((a) => a.loader.version)
    case 'forge':
      return forgeVersions(mc)
    case 'neoforge': {
      const r = await getJson<{ versions: string[] }>('https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge')
      return r.versions.filter((v) => neoForgeMatches(v, mc)).reverse()
    }
  }
}

export async function listInstalled(): Promise<InstalledVersion[]> {
  const dir = join(gameRoot(), 'versions')
  if (!existsSync(dir)) return []
  const out: InstalledVersion[] = []
  for (const id of await readdir(dir)) {
    const json = join(dir, id, `${id}.json`)
    if (!existsSync(json)) continue
    let size = (await stat(json)).size
    const jar = join(dir, id, `${id}.jar`)
    if (existsSync(jar)) size += (await stat(jar)).size
    out.push({ id, size, usedBy: getInstances().filter((i) => i.versionId === id || i.minecraft === id).map((i) => i.name) })
  }
  return out
}

export async function removeVersion(id: string): Promise<void> {
  if (!/^[\w.\-+ ]+$/.test(id)) throw new Error('Недопустимый идентификатор версии')
  await rm(join(gameRoot(), 'versions', id), { recursive: true, force: true })
  for (const i of getInstances()) if (i.versionId === id) updateInstance(i.id, { versionId: undefined })
}

/* ---------- cancelling ---------- */

class LaunchCancelled extends Error {
  constructor() {
    super('Запуск отменён')
  }
}
/** The launch that is being prepared right now; `cancel()` flips it and every await of that launch gives up at once. */
let active: { cancelled: boolean; abort: () => void } | undefined

/* ---------- network ---------- */

// @xmcl/file-transfer builds its own undici Agent (nested copy, 10s connect timeout) and ignores setGlobalDispatcher(),
// so every download below gets this dispatcher explicitly. Slow or filtered routes to resources.download.minecraft.net
// (Mojang's asset CDN) need a much longer connect timeout than the default.
// (@xmcl nests its own undici copy, so the types differ although the dispatcher interface is the same at runtime)
type XmclDispatcher = NonNullable<Parameters<typeof installJavaRuntimeTask>[0]['dispatcher']>
const dispatcher = new Agent({ connect: { timeout: 60_000 }, connections: 16 }).compose(
  interceptors.retry({ maxRetries: 3, minTimeout: 1000, maxTimeout: 8000 }),
  interceptors.redirect({ maxRedirections: 5 })
) as unknown as XmclDispatcher

/* ---------- tasks ---------- */

let current: Task<unknown> | undefined
type Extra = Pick<LaunchState, 'files' | 'filesDone'>
// shortcut: reads @xmcl/installer internals (DownloadMultipleTask fields) to list files; recheck on installer upgrades
type Multi = Task<unknown> & { options: { destination: string }[]; progresses: number[]; totals: number[] }
const isMulti = (t: Task<unknown>): t is Multi => Array.isArray((t as Multi).options) && Array.isArray((t as Multi).progresses)
const multiDone = (m: Multi) => m.totals.filter((t, i) => t > 0 && m.progresses[i] >= t).length

async function run<T>(task: Task<T>, onProgress: (done: number, total: number, extra: Extra) => void): Promise<T> {
  current = task as Task<unknown>
  const single = new Map<number, Task<unknown>>()
  const multi = new Set<Multi>()
  let filesDone = 0
  let last = 0
  const forget = (t: Task<unknown>, ok: boolean) => {
    if (multi.delete(t as Multi) && ok) filesDone += multiDone(t as Multi)
    else if (single.delete(t.id) && ok) filesDone++
  }
  task.start({
    onStart(t) {
      if (isMulti(t)) multi.add(t)
      else if (t.from) single.set(t.id, t)
    },
    onSucceed: (t) => forget(t, true),
    onFailed: (t) => forget(t, false),
    onCancelled: (t) => forget(t, false),
    onUpdate() {
      const now = Date.now()
      if (now - last < 120) return
      last = now
      const files = [
        ...[...single.values()].map((t) => ({ name: basename(t.to ?? t.from ?? t.name), done: t.progress, total: t.total })),
        ...[...multi].flatMap((m) => m.options.flatMap((o, i) => (m.totals[i] > 0 && m.progresses[i] < m.totals[i] ? [{ name: basename(o.destination), done: m.progresses[i], total: m.totals[i] }] : [])))
      ]
      onProgress(task.progress, task.total, { files: files.slice(0, 12), filesDone: filesDone + [...multi].reduce((n, m) => n + multiDone(m), 0) })
    }
  })
  try {
    return await task.wait()
  } finally {
    current = undefined
  }
}

/* ---------- java ---------- */

// @xmcl/installer's fetchJavaRuntimeManifest passes `throwOnError` to undici 7, which rejects it
async function javaRuntimeManifest(component: string): Promise<JavaRuntimeManifest> {
  type Entry = { manifest: { url: string }; version: { name: string; released: string } }
  const all = await getJson<Record<string, Record<string, Entry[]>>>('https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json')
  const platform = mojangRuntimePlatform(process.platform, process.arch)
  if (!platform) throw new Error(`Mojang не публикует Java для ${process.platform}-${process.arch}. Установите Java 17/21 и укажите путь к ней в Настройки → Java`)
  // Apple silicon: Mojang has no arm64 build of the old runtimes (Java 8), so those run the Intel one through Rosetta
  const target = all[platform]?.[component]?.[0] ?? (platform === 'mac-os-arm64' ? all['mac-os']?.[component]?.[0] : undefined)
  if (!target) throw new Error(`Mojang не публикует Java «${component}» для ${platform}`)
  const m = await getJson<{ files: JavaRuntimeManifest['files'] }>(target.manifest.url)
  return { files: m.files, target: component, version: target.version }
}

/** Mojang ships the exact runtime each version expects; use it unless the user set a path. */
async function ensureJava(version: ResolvedVersion, inst: Instance, emit: Emit): Promise<string> {
  const custom = inst.javaPath || getSettings().javaPath
  if (custom) {
    if (!existsSync(custom)) throw new Error(`Java не найдена: ${custom}`)
    return custom
  }
  const component = version.javaVersion?.component ?? 'jre-legacy'
  const dest = join(gameRoot(), 'runtime', component)
  const exe = javaExecutable(dest, process.platform)
  if (existsSync(exe)) return exe
  emit({ phase: 'downloading', detail: `Java ${version.javaVersion?.majorVersion ?? 8}` })
  const javaManifest = await javaRuntimeManifest(component)
  await run(installJavaRuntimeTask({ destination: dest, manifest: javaManifest, dispatcher }), (d, t, x) =>
    emit({ phase: 'downloading', detail: `Java ${version.javaVersion?.majorVersion ?? 8}`, progress: t ? d / t : undefined, doneBytes: d, totalBytes: t, ...x })
  )
  return exe
}

/** A Mojang Java runtime by component name (for the server builder), downloaded once into the game folder's runtime/. */
export async function ensureJavaComponent(component: string, onProgress?: (done: number, total: number) => void): Promise<string> {
  if (!/^[a-z0-9-]+$/.test(component)) throw new Error('Недопустимая версия Java')
  const dest = join(gameRoot(), 'runtime', component)
  const exe = javaExecutable(dest, process.platform)
  if (existsSync(exe)) return exe
  const task = installJavaRuntimeTask({ destination: dest, manifest: await javaRuntimeManifest(component), dispatcher })
  let last = 0
  await task.startAndWait({
    onUpdate() {
      const now = Date.now()
      if (now - last < 150) return
      last = now
      onProgress?.(task.progress, task.total)
    }
  })
  return exe
}

/** Timeouts / resets while talking to the Mojang CDN: worth retrying, unlike a bad hash or a 404. */
function isNetworkError(e: unknown): boolean {
  const flat = (x: unknown): unknown[] => (x instanceof AggregateError ? x.errors.flatMap(flat) : [x])
  return flat(e).some((x) => {
    const text = `${(x as { code?: string })?.code ?? ''} ${(x as { cause?: { code?: string } })?.cause?.code ?? ''} ${(x as Error)?.name ?? ''} ${(x as Error)?.message ?? ''}`
    return /TIMEOUT|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|UND_ERR|SocketError|terminated|fetch failed/i.test(text)
  })
}

/* ---------- install ---------- */

/** Installs (or re-checks) vanilla + loader for an instance and returns the resolved version. */
export async function prepare(inst: Instance, emit: Emit, cancelled?: () => boolean): Promise<{ version: ResolvedVersion; java: string }> {
  const stop = () => {
    if (cancelled?.()) throw new LaunchCancelled()
  }
  const root = MinecraftFolder.from(gameRoot())
  const progress = (detail: string) => (d: number, t: number, x: Extra) =>
    emit({ phase: 'downloading', detail, progress: t ? d / t : undefined, doneBytes: d, totalBytes: t, ...x })

  if (!existsSync(root.getVersionJson(inst.minecraft))) {
    const meta = (await versionManifest()).find((v) => v.id === inst.minecraft)
    if (!meta) throw new Error(`Версия ${inst.minecraft} не найдена в каталоге Mojang`)
    await run(installTask(meta, root, { dispatcher }), progress(`Minecraft ${inst.minecraft}`))
  }
  const base = await Version.parse(root, inst.minecraft)
  stop()
  const java = await ensureJava(base, inst, emit)
  stop()

  let versionId = inst.versionId && existsSync(root.getVersionJson(inst.versionId)) ? inst.versionId : undefined
  if (!versionId) {
    const lv = inst.loaderVersion
    if (inst.loader !== 'vanilla' && !lv) throw new Error('Не выбрана версия загрузчика')
    emit({ phase: 'downloading', detail: inst.loader })
    switch (inst.loader) {
      case 'vanilla':
        versionId = inst.minecraft
        break
      case 'fabric':
        versionId = await installFabric({ minecraftVersion: inst.minecraft, version: lv!, minecraft: root })
        break
      case 'quilt':
        versionId = await installQuiltVersion({ minecraftVersion: inst.minecraft, version: lv!, minecraft: root })
        break
      case 'forge': {
        const art = lv && (await forgeVersions(inst.minecraft)).includes(lv) ? forgeArtifact(forgeCache!.xml, inst.minecraft, lv) : undefined
        if (!lv || !art) throw new Error(`Forge ${lv} для Minecraft ${inst.minecraft} не найден`)
        // the installer comes straight from Forge's maven over https, checked against the maven's own sha1;
        // the oldest builds (1.4 and earlier) are a different kind of file, so the library picks those itself
        const legacy = /^1\.[0-4](\.|$)/.test(inst.minecraft)
        const url = `${FORGE_MAVEN}/${art}/forge-${art}-installer.jar`
        const sha1 = legacy ? undefined : await request(`${url}.sha1`).then((r) => r.text()).then((t) => t.trim().slice(0, 40)).catch(() => undefined)
        versionId = await run(installForgeTask({ mcversion: inst.minecraft, version: lv, ...(legacy ? {} : { installer: { path: url, ...(sha1 && /^[0-9a-f]{40}$/.test(sha1) ? { sha1 } : {}) } }) }, root, { java, dispatcher }), progress('Forge'))
        break
      }
      case 'neoforge':
        versionId = await run(installNeoForgedTask('neoforge', lv!, root, { java, dispatcher }), progress('NeoForge'))
        break
    }
    updateInstance(inst.id, { versionId })
  }

  stop()
  emit({ phase: 'verifying', detail: 'Библиотеки и ресурсы' })
  const version = await Version.parse(root, versionId!)
  // installDependencies re-validates libraries and assets by sha1 and re-downloads only what is missing or broken.
  // On flaky networks (e.g. connect timeouts to resources.download.minecraft.net) hundreds of parallel requests fail at once,
  // so keep concurrency low and re-run the pass a few times: each retry only fetches the files that are still missing.
  const attempts = 5
  for (let i = 1; ; i++) {
    stop()
    try {
      await run(
        installDependenciesTask(version, { assetsDownloadConcurrency: 8, librariesDownloadConcurrency: 8, dispatcher }),
        (d, t, x) =>
          emit({ phase: 'verifying', detail: i > 1 ? `Библиотеки и ресурсы (попытка ${i}/${attempts})` : 'Библиотеки и ресурсы', progress: t ? d / t : undefined, doneBytes: d, totalBytes: t, ...x })
      )
      break
    } catch (err) {
      if (i >= attempts || !isNetworkError(err)) throw err
      emit({ phase: 'downloading', detail: `Сеть нестабильна, повтор ${i + 1}/${attempts}…` })
      await new Promise((r) => setTimeout(r, 1500 * i))
    }
  }
  return { version, java }
}

/* ---------- launch ---------- */

let proc: ChildProcess | undefined
let logFile: WriteStream | undefined
export const isRunning = () => !!proc

/** True while a background download (for example an AI modpack's game files) is running. */
let prefetching = false

/**
 * Downloads the game, the loader, Java and every library and asset of an instance without launching it, so the first
 * Play is instant. Reports through `emit` only: the launcher's own launch state stays untouched.
 */
export async function prefetch(inst: Instance, emit: Emit): Promise<void> {
  if (proc || current || prefetching) throw new Error('Игра сейчас занята другой задачей')
  prefetching = true
  try {
    await prepare(inst, emit)
  } finally {
    prefetching = false
  }
}
export const cancelPrefetch = async (): Promise<void> => {
  if (prefetching) await current?.cancel()
}


export async function start(id: string, emit: Emit, log: Log, hooks: { started(): void; exited(crashed?: boolean): void }, server?: { ip: string; port?: number; name: string; address: string }): Promise<void> {
  if (proc) throw new Error('Minecraft уже запущен')
  if (prefetching) throw new Error('Идёт скачивание игры для ИИ-сборки. Подождите, пока оно закончится')
  const inst = getInstance(id)
  const s = getSettings()
  const base = { instanceId: id }
  const me = { cancelled: false, abort: () => undefined as void }
  // rejects the moment the player presses Cancel, so even the account check (no download to stop yet) ends at once
  const aborted = new Promise<never>((_, reject) => {
    me.abort = () => reject(new LaunchCancelled())
  })
  aborted.catch(() => undefined)
  active = me
  // after a cancel the abandoned work may still report progress: that must not overwrite the idle state
  const e: Emit = (st) => {
    if (!me.cancelled) emit({ ...base, ...st })
  }
  try {
    e({ phase: 'preparing', detail: 'Проверка аккаунта' })
    const account = await Promise.race([ensureFresh(s.selectedAccount), aborted])
    const { version, java } = await Promise.race([prepare(inst, e, () => me.cancelled), aborted])
    // supporters: worlds played since their last copy are zipped before the game can touch them
    e({ phase: 'preparing', detail: 'Бэкап миров' })
    await Promise.race([autoBackup(inst.id, log), aborted])
    // supporters: the FPS counter is added to the profile (or taken away when switched off)
    await Promise.race([prepareOverlay(inst, s.fpsOverlay, log), aborted])

    e({ phase: 'launching' })
    // quick play does not add the server to the game's list; do it here so it is in "Multiplayer" once the player leaves it
    if (server) {
      try {
        ensureInServerList(instanceDir(inst.id), server)
      } catch (err) {
        log(`Не удалось добавить сервер в список игры: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    const perf = await perfPlan(inst, s.perf, s.memory, inst.jvmArgs || s.jvmArgs)
    if (perf.note) log(perf.note)
    logFile = createWriteStream(join(logsDir(), 'latest-game.log'))
    proc = await launch({
      gamePath: instanceDir(inst.id),
      resourcePath: gameRoot(),
      javaPath: java,
      version,
      gameProfile: { id: account.id, name: account.name },
      accessToken: account.token,
      userType: (account.offline ? 'legacy' : 'msa') as 'mojang',
      properties: {},
      launcherName: 'AppleLauncher',
      launcherBrand: 'AppleLauncher',
      maxMemory: perf.memory,
      minMemory: perf.minMemory,
      resolution: { width: s.width, height: s.height, fullscreen: s.fullscreen },
      // joins the server right after the game starts
      ...(server ? { server: { ip: server.ip, ...(server.port ? { port: server.port } : {}) } } : {}),
      extraJVMArgs: perf.jvmArgs,
      extraExecOption: { detached: false }
    })
    if (me.cancelled) {
      // cancelled while the process was being spawned
      proc.kill()
      throw new LaunchCancelled()
    }
    const startedAt = Date.now()
    updateInstance(inst.id, { lastPlayed: startedAt, launches: (inst.launches ?? 0) + 1 })
    // the session record (time, server, memory) for the year recap and the session graph
    const endSession = beginSession(inst, proc.pid, server?.address)
    // time in the game is counted by the launcher: added once, when the game ends for any reason
    let counted = false
    const countPlaytime = () => {
      if (counted) return
      counted = true
      endSession()
      try {
        updateInstance(inst.id, { playtime: (getInstance(inst.id).playtime ?? 0) + (Date.now() - startedAt) })
      } catch {
        // the profile was deleted while playing
      }
    }
    const onData = (chunk: Buffer) => {
      const text = chunk.toString()
      logFile?.write(text)
      for (const line of text.split(/\r?\n/)) if (line) log(line)
    }
    proc.stdout?.on('data', onData)
    proc.stderr?.on('data', onData)
    const watcher = createMinecraftProcessWatcher(proc)
    watcher.on('minecraft-window-ready', () => e({ phase: 'running' }))
    watcher.on('error', (err) => {
      proc = undefined
      stopTimer()
      countPlaytime()
      e({ phase: 'error', error: String(err?.message ?? err) })
      hooks.exited(true)
    })
    watcher.on('minecraft-exit', ({ code, crashReport }: { code: number; crashReport?: string }) => {
      proc = undefined
      stopTimer()
      countPlaytime()
      logFile?.end()
      if (code !== 0) e({ phase: 'error', error: crashReport ? `Игра завершилась с ошибкой (код ${code}). Подробности в журнале.` : `Игра завершилась с кодом ${code}` })
      else e({ phase: 'idle' })
      hooks.exited(code !== 0)
    })
    hooks.started()
    startTimer(inst.id, log)
    e({ phase: 'running', detail: 'Загрузка игры' })
  } catch (err) {
    proc = undefined
    if (me.cancelled || err instanceof LaunchCancelled) {
      log('[AppleLauncher] Запуск отменён')
      emit({ ...base, phase: 'idle' })
      return
    }
    const message = errorText(err)
    log(`[AppleLauncher] ${message}`)
    e({ phase: 'error', error: message })
  } finally {
    if (active === me) active = undefined
  }
}

/**
 * Asks Minecraft to close like the window's X button would, so the world is saved first.
 * On Windows `taskkill` without /F posts WM_CLOSE; elsewhere SIGTERM runs the JVM's shutdown hooks. If the game is still alive after 15 s it is killed.
 */
export function closeGame(): Promise<void> {
  const p = proc
  if (!p || p.exitCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    const force = setTimeout(() => p.kill(), 15_000)
    const giveUp = setTimeout(resolve, 20_000)
    p.once('exit', () => {
      clearTimeout(force)
      clearTimeout(giveUp)
      resolve()
    })
    if (process.platform === 'win32' && p.pid) execFile('taskkill', ['/PID', String(p.pid), '/T'], () => undefined)
    else p.kill('SIGTERM')
  })
}

export async function cancel(): Promise<void> {
  const a = active
  if (a && !a.cancelled) {
    a.cancelled = true
    a.abort()
  }
  await current?.cancel()
  proc?.kill()
}

/** Re-checks every library, asset and the version json/jar for an instance. */
export async function verify(id: string, emit: Emit): Promise<void> {
  const inst = getInstance(id)
  await prepare(inst, (st) => emit({ ...st, instanceId: id }))
  emit({ phase: 'idle', instanceId: id, detail: 'Файлы проверены' })
}
