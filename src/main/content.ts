import { existsSync } from 'node:fs'
import { mkdir, readdir, rm, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { ContentFile, ContentKind, Instance, ModrinthHit } from '../shared/types'
import { MODRINTH, installMod, listMods, type MrVersion } from './mods'
import { download, getJson } from './net'
import { getInstance, instanceDir, safeJoin } from './store'

/*
 * Resource packs, shader packs and data packs from Modrinth. Resource and shader packs go to the profile's own folders;
 * a data pack goes into one world. Shaders need a shader mod: Iris on Fabric, Quilt and NeoForge, Oculus on Forge;
 * it is added (with what it needs) together with the first shader pack.
 */

const FOLDER: Record<Exclude<ContentKind, 'datapack'>, string> = { resourcepack: 'resourcepacks', shader: 'shaderpacks' }

function folder(inst: Instance, kind: ContentKind, world?: string): string {
  if (kind !== 'datapack') return join(instanceDir(inst.id), FOLDER[kind])
  if (!world) throw new Error('Выберите мир для датапака')
  const w = safeJoin(join(instanceDir(inst.id), 'saves'), world)
  if (!existsSync(w)) throw new Error('Мир не найден')
  return join(w, 'datapacks')
}

/** The worlds of a profile, newest first: data packs are put into one of them. */
export async function worlds(instanceId: string): Promise<string[]> {
  const dir = join(instanceDir(getInstance(instanceId).id), 'saves')
  if (!existsSync(dir)) return []
  const names = (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)
  const times = await Promise.all(names.map(async (n) => (await stat(join(dir, n))).mtimeMs))
  return names.map((n, i) => [n, times[i]] as const).sort((a, b) => b[1] - a[1]).map(([n]) => n)
}

export async function search(kind: ContentKind, query: string, instanceId: string, offset = 0): Promise<{ hits: ModrinthHit[]; total: number }> {
  const inst = getInstance(instanceId)
  const facets = [[`project_type:${kind}`], [`versions:${inst.minecraft}`]]
  const q = new URLSearchParams({ query, limit: '24', offset: String(offset), index: query ? 'relevance' : 'downloads', facets: JSON.stringify(facets) })
  const r = await getJson<{ hits: Omit<ModrinthHit, 'compatible' | 'source'>[]; total_hits: number }>(`${MODRINTH}/search?${q}`)
  return { total: r.total_hits, hits: r.hits.map((h) => ({ ...h, source: 'modrinth' as const, compatible: true })) }
}

/** the shader mod for a loader (a Modrinth slug), or undefined when shaders are not possible */
const shaderMod = (loader: Instance['loader']) => (loader === 'forge' ? 'oculus' : loader === 'vanilla' ? undefined : 'iris')

export async function list(kind: ContentKind, instanceId: string, world?: string): Promise<ContentFile[]> {
  const inst = getInstance(instanceId)
  const dir = folder(inst, kind, world)
  if (!existsSync(dir)) return []
  const entries = await readdir(dir, { withFileTypes: true })
  const out: ContentFile[] = []
  for (const e of entries) {
    if (!e.isDirectory() && !/\.zip$/i.test(e.name)) continue
    const s = await stat(join(dir, e.name)).catch(() => undefined)
    if (s) out.push({ file: e.name, size: e.isDirectory() ? 0 : s.size, enabled: true })
  }
  return out.sort((a, b) => a.file.localeCompare(b.file))
}

export async function install(kind: ContentKind, instanceId: string, projectId: string, world?: string): Promise<{ file: string; addedMods: string[] }> {
  const inst = getInstance(instanceId)
  let addedMods: string[] = []
  if (kind === 'shader') {
    const mod = shaderMod(inst.loader)
    if (!mod) throw new Error('Шейдерам нужна сборка с загрузчиком: Fabric, Quilt, NeoForge или Forge')
    const have = (await listMods(instanceId)).some((m) => m.enabled && new RegExp(`^${mod}`, 'i').test(m.file))
    if (!have) addedMods = await installMod(instanceId, mod)
  }
  const loaders = kind === 'resourcepack' ? ['minecraft'] : kind === 'datapack' ? ['datapack'] : undefined
  const q = new URLSearchParams({ game_versions: JSON.stringify([inst.minecraft]), ...(loaders ? { loaders: JSON.stringify(loaders) } : {}) })
  const versions = await getJson<MrVersion[]>(`${MODRINTH}/project/${encodeURIComponent(projectId)}/version?${q}`)
  const v = versions[0]
  if (!v) throw new Error(`Нет версии для Minecraft ${inst.minecraft}`)
  const file = v.files.find((f) => f.primary) ?? v.files[0]
  if (!file) throw new Error('В этой версии нет файлов')
  const name = basename(file.filename)
  if (!/\.zip$/i.test(name)) throw new Error(`Это не архив пакета: ${name}`)
  const dir = folder(inst, kind, world)
  await mkdir(dir, { recursive: true })
  const target = safeJoin(dir, name)
  if (!existsSync(target)) await download([file.url], target, { sha512: file.hashes.sha512 })
  return { file: name, addedMods }
}

export async function remove(kind: ContentKind, instanceId: string, file: string, world?: string): Promise<void> {
  if (basename(file) !== file) throw new Error('Недопустимое имя файла')
  const p = safeJoin(folder(getInstance(instanceId), kind, world), file)
  await rm(p, { recursive: true, force: true })
}

export async function openFolder(kind: ContentKind, instanceId: string, world?: string): Promise<string> {
  const dir = folder(getInstance(instanceId), kind, world)
  await mkdir(dir, { recursive: true })
  return dir
}
