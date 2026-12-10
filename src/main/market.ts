import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MarketItem, ShareImportResult } from '../shared/types'
import { decodeShareCode, encodeShareCode, type SharedPack } from '../shared/pack-share'
import * as instances from './instances'
import { installMod, listMods, removeMod } from './mods'
import { createSnapshot } from './snapshots'
import * as siteAccount from './site-account'
import { getInstance, getInstances, instanceDir, updateInstance } from './store'

/*
 * The players' marketplace on applelauncher.site: packs published by players as share codes.
 * A pack installed from it remembers its id and revision; when the author publishes a new revision the launcher offers
 * to update the profile in place: changed mods are swapped, new ones added, dropped ones removed, a snapshot is taken first.
 * Publishing a pack "by link only" is the way to keep friends on the same pack.
 */

export type MarketQuery = { q?: string; sort?: 'popular' | 'likes' | 'new' | 'updated'; loader?: string; mc?: string; tag?: string; page?: number }
export interface MarketPage { items: MarketItem[]; total: number; page: number; pages: number; tags: string[]; versions: string[] }

const qs = (o: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const browse = (q: MarketQuery) => siteAccount.api<MarketPage>(`market${qs(q)}`, undefined, true)
export const item = (id: number) => siteAccount.api<MarketItem & { modlist: string[]; can: { edit: boolean; mod: boolean } }>(`market/i/${id}`)
export const mine = () => siteAccount.api<{ items: MarketItem[] }>('market/mine')
export const like = (id: number, on: boolean) => siteAccount.api<MarketItem>('market/like', { id, on })
export const remove = (id: number) => siteAccount.api<{ ok: true }>('market/remove', { id })

/* ---------- which mods a marketplace profile got from its pack (to know what an update may remove) ---------- */

const sideFile = (instanceId: string) => join(instanceDir(instanceId), 'applelauncher-market.json')
async function packMods(instanceId: string): Promise<string[]> {
  try {
    const v = JSON.parse(await readFile(sideFile(instanceId), 'utf8')) as { mods?: unknown }
    return Array.isArray(v.mods) ? v.mods.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
const savePackMods = (instanceId: string, pack: SharedPack) => writeFile(sideFile(instanceId), JSON.stringify({ mods: pack.mods.map((m) => `${m.source}:${m.projectId}`) }))

async function fetchPack(id: number): Promise<{ rev: number; pack: SharedPack }> {
  const r = await siteAccount.api<{ id: number; rev: number; code: string }>(`market/code/${id}`, undefined, true)
  return { rev: r.rev, pack: decodeShareCode(r.code) }
}

/** Installs a marketplace pack as a new profile. */
export async function install(id: number, onProgress: (p: number, detail?: string) => void): Promise<ShareImportResult> {
  const { rev, pack } = await fetchPack(id)
  const r = await instances.importShared(pack, onProgress)
  updateInstance(r.instance.id, { market: { id, rev } })
  await savePackMods(r.instance.id, pack).catch(() => undefined)
  return { ...r, instance: getInstance(r.instance.id) }
}

/** Profiles from the marketplace whose author published something newer. */
export async function updates(): Promise<{ instanceId: string; id: number; rev: number; title: string }[]> {
  const linked = getInstances().filter((i) => i.market)
  if (!linked.length) return []
  const ids = [...new Set(linked.map((i) => i.market!.id))].slice(0, 100)
  const r = await siteAccount.api<{ revs: Record<string, { rev: number; title: string }> }>(`market/revs?ids=${ids.join(',')}`, undefined, true)
  return linked.flatMap((i) => {
    const now = r.revs[String(i.market!.id)]
    return now && now.rev > i.market!.rev ? [{ instanceId: i.id, id: i.market!.id, rev: now.rev, title: now.title }] : []
  })
}

/** Brings a marketplace profile to the newest revision of its pack. Worlds, settings and the player's own extra mods stay. */
export async function update(instanceId: string, onProgress: (p: number, detail?: string) => void): Promise<{ added: number; changed: number; removed: number; failed: string[] }> {
  const inst = getInstance(instanceId)
  if (!inst.market) throw new Error('Эта сборка установлена не из маркетплейса')
  const { rev, pack } = await fetchPack(inst.market.id)
  if (pack.minecraft !== inst.minecraft || pack.loader !== inst.loader) throw new Error(`Автор перевёл сборку на ${pack.loader} ${pack.minecraft}. Установите её заново из маркетплейса`)
  await createSnapshot(instanceId, 'update', 'Перед обновлением сборки')
  const have = await listMods(instanceId)
  const before = new Set(await packMods(instanceId))
  const now = new Set(pack.mods.map((m) => `${m.source}:${m.projectId}`))
  let added = 0
  let changed = 0
  let removed = 0
  const failed: string[] = []
  const seen = new Set<string>()
  for (const [i, m] of pack.mods.entries()) {
    onProgress(i / Math.max(1, pack.mods.length), m.title)
    const cur = have.find((x) => x.source === m.source && x.projectId === m.projectId)
    if (cur?.versionId === m.versionId) continue
    try {
      await installMod(instanceId, m.projectId, seen, { source: m.source, versionId: m.versionId, replace: true })
      if (cur) changed++
      else added++
    } catch {
      failed.push(m.title)
    }
  }
  // only mods that came with the previous revision are taken away; the player's own additions stay
  for (const f of have) {
    const key = `${f.source}:${f.projectId}`
    if (f.projectId && before.has(key) && !now.has(key)) {
      await removeMod(instanceId, f.file).catch(() => undefined)
      removed++
    }
  }
  updateInstance(instanceId, { market: { id: inst.market.id, rev } })
  await savePackMods(instanceId, pack).catch(() => undefined)
  onProgress(1)
  return { added, changed, removed, failed }
}

/** Publishes a profile (or a new revision of it) to the marketplace. */
export async function publish(instanceId: string, input: { id?: number; title: string; about: string; tags: string[]; unlisted: boolean }): Promise<MarketItem> {
  const { pack, skipped } = await instances.sharedPackOf(instanceId)
  if (skipped.length && !pack.mods.length) throw new Error('Лаунчер не узнал ни одного мода этой сборки: опубликовать можно моды с Modrinth и CurseForge')
  const code = encodeShareCode(pack)
  if (code.length > 290_000) throw new Error('Сборка слишком большая для маркетплейса')
  const r = await siteAccount.api<MarketItem>('market/publish', { ...input, code })
  // the author's own profile follows its published pack, so their next "Publish" updates the same entry
  updateInstance(instanceId, { market: { id: r.id, rev: r.rev } })
  await savePackMods(instanceId, pack).catch(() => undefined)
  return r
}
