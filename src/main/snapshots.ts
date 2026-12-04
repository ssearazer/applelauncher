import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, cp, link, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Snapshot, SnapshotReason } from '../shared/types'
import { getInstance, instanceDir } from './store'
import { isSupporter } from './supporter'

/*
 * Snapshots of a profile: its mods, their metadata and the config folder, so an update that breaks the pack can be undone.
 * Mod jars are hard-linked (they are replaced by new files on update, never edited), so a snapshot costs almost no disk space.
 * Configs are copied because mods rewrite them in place. Worlds are not part of a snapshot.
 */

/** Snapshots kept per profile: supporters keep three times more. */
const maxSnapshots = () => (isSupporter() ? 30 : 10)
const ITEMS = ['mods', 'config'] as const
const FILES = ['applelauncher-mods.json'] as const

const root = (instanceId: string) => join(instanceDir(instanceId), '.applelauncher', 'snapshots')
const metaOf = (dir: string) => join(dir, 'snapshot.json')
const validId = (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Недопустимый снимок')
  return id
}

async function linkOrCopyTree(from: string, to: string): Promise<{ files: number; bytes: number }> {
  await mkdir(to, { recursive: true })
  let files = 0
  let bytes = 0
  for (const e of await readdir(from, { withFileTypes: true })) {
    const src = join(from, e.name)
    const dst = join(to, e.name)
    if (e.isDirectory()) {
      const r = await linkOrCopyTree(src, dst)
      files += r.files
      bytes += r.bytes
    } else if (e.isFile()) {
      // another drive or a file system without hard links: a plain copy
      await link(src, dst).catch(() => copyFile(src, dst))
      files++
      bytes += (await stat(src)).size
    }
  }
  return { files, bytes }
}

async function countMods(dir: string): Promise<number> {
  if (!existsSync(dir)) return 0
  return (await readdir(dir)).filter((f) => /\.jar(\.disabled)?$/i.test(f)).length
}

export async function listSnapshots(instanceId: string): Promise<Snapshot[]> {
  getInstance(instanceId)
  const dir = root(instanceId)
  if (!existsSync(dir)) return []
  const out: Snapshot[] = []
  for (const id of await readdir(dir)) {
    try {
      out.push(JSON.parse(await readFile(metaOf(join(dir, id)), 'utf8')) as Snapshot)
    } catch {
      // half-written snapshot: ignored (and removed on the next prune)
    }
  }
  return out.sort((a, b) => b.created - a.created)
}

/** Keeps the newest snapshots (and `keep`, the one being restored right now). */
async function prune(instanceId: string, keep?: string): Promise<void> {
  const dir = root(instanceId)
  if (!existsSync(dir)) return
  const valid = new Set((await listSnapshots(instanceId)).slice(0, maxSnapshots()).map((s) => s.id))
  if (keep) valid.add(keep)
  for (const id of await readdir(dir)) if (!valid.has(id)) await rm(join(dir, id), { recursive: true, force: true })
}

export async function createSnapshot(instanceId: string, reason: SnapshotReason, label = '', keep?: string): Promise<Snapshot> {
  const base = instanceDir(getInstance(instanceId).id)
  const id = randomUUID()
  const dir = join(root(instanceId), id)
  const tmp = `${dir}.part`
  await mkdir(tmp, { recursive: true })
  let bytes = 0
  try {
    for (const item of ITEMS) {
      const src = join(base, item)
      if (!existsSync(src)) continue
      if (item === 'mods') bytes += (await linkOrCopyTree(src, join(tmp, item))).bytes
      else await cp(src, join(tmp, item), { recursive: true })
    }
    for (const f of FILES) if (existsSync(join(base, f))) await copyFile(join(base, f), join(tmp, f))
    const snap: Snapshot = { id, created: Date.now(), reason, label: label.slice(0, 80), mods: await countMods(join(base, 'mods')), bytes }
    await writeFile(metaOf(tmp), JSON.stringify(snap, null, 2))
    await rename(tmp, dir)
    await prune(instanceId, keep)
    return snap
  } catch (e) {
    await rm(tmp, { recursive: true, force: true })
    throw e
  }
}

/** Puts mods, mod metadata and configs back as they were in the snapshot. The current state is saved first, so a restore can be undone too. */
export async function restoreSnapshot(instanceId: string, snapshotId: string): Promise<Snapshot> {
  const base = instanceDir(getInstance(instanceId).id)
  const dir = join(root(instanceId), validId(snapshotId))
  if (!existsSync(metaOf(dir))) throw new Error('Снимок не найден')
  const snap = JSON.parse(await readFile(metaOf(dir), 'utf8')) as Snapshot
  const before = await createSnapshot(instanceId, 'restore', snap.label, snap.id)
  for (const item of ITEMS) {
    const target = join(base, item)
    const old = `${target}.restoring`
    if (existsSync(target)) await rename(target, old)
    try {
      if (existsSync(join(dir, item))) {
        if (item === 'mods') await linkOrCopyTree(join(dir, item), target)
        else await cp(join(dir, item), target, { recursive: true })
      }
      await rm(old, { recursive: true, force: true })
    } catch (e) {
      // put the current folder back rather than leave the profile half-restored
      await rm(target, { recursive: true, force: true })
      if (existsSync(old)) await rename(old, target)
      throw e
    }
  }
  for (const f of FILES) {
    if (existsSync(join(dir, f))) await copyFile(join(dir, f), join(base, f))
    else await rm(join(base, f), { force: true })
  }
  return before
}

export async function removeSnapshot(instanceId: string, snapshotId: string): Promise<void> {
  getInstance(instanceId)
  await rm(join(root(instanceId), validId(snapshotId)), { recursive: true, force: true })
}
