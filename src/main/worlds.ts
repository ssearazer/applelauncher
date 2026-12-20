import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { pipeline } from 'node:stream/promises'
import yauzl from 'yauzl'
import yazl from 'yazl'
import type { CloudWorld, WorldBackup, WorldInfo } from '../shared/types'
import * as siteAccount from './site-account'
import { gameRoot, getInstance, getSettings, instanceDir, safeJoin } from './store'
import { isSupporter } from './supporter'

/*
 * World backups (supporters): before each launch every world that changed since its last copy is zipped into
 * <game folder>/world-backups/<profile>/<world>/. A copy can be put back with one click; the world as it was right
 * before that is saved first, so a restore can be undone too.
 */

const KEEP_AUTO = 5
// copies made on a timer while playing: their own, shorter list, so they never push out the ones made before launch
const KEEP_TIMER = 6
const KEEP_MANUAL = 10
const NAME = /^(\d{13})-(auto|manual|restore|timer)\.zip$/

const savesDir = (instanceId: string) => join(instanceDir(instanceId), 'saves')
const backupsDir = (instanceId: string, world?: string) => join(gameRoot(), 'world-backups', instanceId, ...(world ? [world] : []))

async function files(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...(await files(p)))
    else if (e.isFile() && e.name !== 'session.lock') out.push(p)
  }
  return out
}

async function backupsOf(instanceId: string, world: string): Promise<WorldBackup[]> {
  const dir = backupsDir(instanceId, world)
  if (!existsSync(dir)) return []
  const out: WorldBackup[] = []
  for (const f of await readdir(dir)) {
    const m = NAME.exec(f)
    if (!m) continue
    const st = await stat(join(dir, f)).catch(() => undefined)
    if (st) out.push({ id: f, time: Number(m[1]), reason: m[2] as WorldBackup['reason'], size: st.size })
  }
  return out.sort((a, b) => b.time - a.time)
}

export async function listWorlds(instanceId: string): Promise<WorldInfo[]> {
  getInstance(instanceId)
  const saves = savesDir(instanceId)
  const names = new Set<string>()
  if (existsSync(saves)) for (const e of await readdir(saves, { withFileTypes: true })) if (e.isDirectory() && existsSync(join(saves, e.name, 'level.dat'))) names.add(e.name)
  // a world deleted in the game still has its copies here
  if (existsSync(backupsDir(instanceId))) for (const e of await readdir(backupsDir(instanceId), { withFileTypes: true })) if (e.isDirectory()) names.add(e.name)
  const out: WorldInfo[] = []
  for (const name of names) {
    const level = await stat(join(saves, name, 'level.dat')).catch(() => undefined)
    out.push({ name, exists: !!level, played: level?.mtimeMs ?? 0, backups: await backupsOf(instanceId, name) })
  }
  return out.sort((a, b) => b.played - a.played)
}

async function zipWorld(instanceId: string, world: string, reason: WorldBackup['reason']): Promise<WorldBackup> {
  const src = safeJoin(savesDir(instanceId), world)
  const dir = backupsDir(instanceId, world)
  await mkdir(dir, { recursive: true })
  const id = `${Date.now()}-${reason}.zip`
  const target = join(dir, id)
  const zip = new yazl.ZipFile()
  for (const p of await files(src)) zip.addFile(p, relative(src, p).replaceAll('\\', '/'))
  zip.end()
  try {
    await pipeline(zip.outputStream, createWriteStream(`${target}.part`))
    await rename(`${target}.part`, target)
  } catch (e) {
    await rm(`${target}.part`, { force: true })
    throw e
  }
  await prune(instanceId, world)
  return { id, time: Number(id.slice(0, 13)), reason, size: (await stat(target)).size }
}

async function prune(instanceId: string, world: string) {
  const list = await backupsOf(instanceId, world)
  const extra = [
    ...list.filter((b) => b.reason === 'auto' || b.reason === 'restore').slice(KEEP_AUTO),
    ...list.filter((b) => b.reason === 'timer').slice(KEEP_TIMER),
    ...list.filter((b) => b.reason === 'manual').slice(KEEP_MANUAL)
  ]
  for (const b of extra) await rm(join(backupsDir(instanceId, world), b.id), { force: true })
}

/** Before a launch: a copy of each world played since its last copy. Never stops the game from starting. */
export async function autoBackup(instanceId: string, log: (s: string) => void): Promise<void> {
  if (!isSupporter() || !getSettings().worldBackups) return
  for (const w of await listWorlds(instanceId).catch(() => [])) {
    if (!w.exists || (w.backups[0] && w.backups[0].time >= w.played)) continue
    try {
      await zipWorld(instanceId, w.name, 'auto')
    } catch (e) {
      log(`Не удалось сохранить копию мира «${w.name}»: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
}

/*
 * 2.1: copies on a timer while the game runs. Only worlds changed since their last copy are zipped; a world that is
 * being saved at that moment is simply copied again next time. Never touches the game.
 */
let timer: NodeJS.Timeout | undefined
let running = false
export function startTimer(instanceId: string, log: (s: string) => void): void {
  stopTimer()
  const every = getSettings().worldBackupEvery
  if (!every || !isSupporter() || !getSettings().worldBackups) return
  timer = setInterval(() => {
    if (running) return
    running = true
    void (async () => {
      for (const w of await listWorlds(instanceId).catch(() => [])) {
        if (!w.exists || (w.backups[0] && w.backups[0].time >= w.played)) continue
        await zipWorld(instanceId, w.name, 'timer').catch((e: unknown) => log(`Не удалось сохранить копию мира «${w.name}»: ${e instanceof Error ? e.message : String(e)}`))
      }
    })().finally(() => (running = false))
  }, every * 60_000)
  timer.unref?.()
}
export function stopTimer(): void {
  if (timer) clearInterval(timer)
  timer = undefined
}

export async function backupNow(instanceId: string, world: string): Promise<WorldBackup> {
  if (!isSupporter()) throw new Error('Бэкапы миров доступны поддерживающим проект')
  getInstance(instanceId)
  if (!existsSync(join(safeJoin(savesDir(instanceId), world), 'level.dat'))) throw new Error('Мир не найден')
  return zipWorld(instanceId, world, 'manual')
}

/** Puts a copy back. The current world is zipped first (reason «restore»), so this can be undone. */
export async function restore(instanceId: string, world: string, backupId: string): Promise<void> {
  if (!isSupporter()) throw new Error('Бэкапы миров доступны поддерживающим проект')
  if (!NAME.test(backupId)) throw new Error('Неверная копия')
  const file = safeJoin(backupsDir(instanceId, world), backupId)
  if (!existsSync(file)) throw new Error('Копия не найдена')
  const dest = safeJoin(savesDir(instanceId), world)
  if (existsSync(join(dest, 'level.dat'))) await zipWorld(instanceId, world, 'restore')
  const tmp = `${dest}.restoring`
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
  await rm(dest, { recursive: true, force: true })
  await rename(tmp, dest)
}

export async function removeBackup(instanceId: string, world: string, backupId: string): Promise<void> {
  if (!NAME.test(backupId)) throw new Error('Неверная копия')
  await rm(safeJoin(backupsDir(instanceId, world), backupId), { force: true })
}

/* ---------- worlds in the cloud (supporters, up to 5 worlds of 50 MB each zipped) ---------- */

const CLOUD_MAX = 50 * 1024 * 1024

export async function cloudList(): Promise<{ worlds: CloudWorld[]; slots: number }> {
  return siteAccount.api<{ worlds: CloudWorld[]; slots: number }>('cloud/worlds')
}

/** Zips the world (the copy also stays here as a manual backup) and puts it in the cloud under this build's name. */
export async function cloudUpload(instanceId: string, world: string): Promise<CloudWorld> {
  if (!isSupporter()) throw new Error('Миры в облаке доступны поддерживающим проект')
  const inst = getInstance(instanceId)
  if (!existsSync(join(safeJoin(savesDir(instanceId), world), 'level.dat'))) throw new Error('Мир не найден')
  const copy = await zipWorld(instanceId, world, 'manual')
  if (copy.size > CLOUD_MAX) throw new Error(`Мир весит ${Math.ceil(copy.size / 1048576)} МБ в архиве, а в облако помещается до 50 МБ`)
  const bytes = await readFile(join(backupsDir(instanceId, world), copy.id))
  const q = new URLSearchParams({ pack: inst.name, world })
  const r = await siteAccount.apiRaw(`cloud/worlds/upload?${q}`, { method: 'POST', body: bytes }, 600_000)
  return (await r.json()) as CloudWorld
}

/** Downloads a cloud copy into this build: saved as a backup of that world, then put back like any backup (the current world is kept as a copy first). */
export async function cloudRestore(instanceId: string, id: string, world: string): Promise<void> {
  if (!isSupporter()) throw new Error('Миры в облаке доступны поддерживающим проект')
  getInstance(instanceId)
  const name = world.replace(/[\\/:*?"<>|]/g, '_').trim() || 'World'
  const r = await siteAccount.apiRaw(`cloud/worlds/file?id=${encodeURIComponent(id)}`, {}, 600_000)
  const bytes = new Uint8Array(await r.arrayBuffer())
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('Облако вернуло повреждённый архив')
  const dir = backupsDir(instanceId, name)
  await mkdir(dir, { recursive: true })
  const backupId = `${Date.now()}-manual.zip`
  await writeFile(join(dir, backupId), bytes)
  await restore(instanceId, name, backupId)
}

export async function cloudRemove(id: string): Promise<void> {
  await siteAccount.api('cloud/worlds/remove', { id })
}
