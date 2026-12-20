// 2.1: the big button of a made launcher. A launcher can have several modes (each its own pack and server) and mods its
// server needs: the mode's profile is made on its first start, the needed mods and resource pack are put in before every
// start, and they can't be removed by accident.
import { brand } from './brand'
import * as content from './content'
import * as instances from './instances'
import * as mc from './minecraft'
import { MODRINTH, installMod, listMods } from './mods'
import { getJson } from './net'
import * as servers from './servers'
import { getInstance, getInstances, readStore, writeJson } from './store'
import type { BrandPack } from '../shared/brand'

type Job = <T>(key: string, title: string, fn: (p: (v: number, detail?: string) => void) => Promise<T>) => Promise<T>
interface Saved { modes: Record<string, string>; rp: Record<string, string>; ids: Record<string, string> }
const FILE = 'brand-play.json'
const read = (): Saved => ({ modes: {}, rp: {}, ids: {}, ...readStore<Partial<Saved>>(FILE, {}) })

/** the profile a mode plays on: made on its first start from the mode's pack */
async function modeInstance(modeId: string, name: string, pack: BrandPack, job: Job): Promise<string> {
  const saved = read()
  const known = saved.modes[modeId]
  if (known && getInstances().some((i) => i.id === known)) return known
  const inst = pack.modrinth
    ? await job(`brand-mode:${modeId}`, `Установка: ${name}`, (p) => instances.installModpack(pack.modrinth!, p))
    : await (async () => {
        const loaderVersion = pack.loader === 'vanilla' ? '' : ((await mc.listLoaderVersions(pack.loader, pack.minecraft))[0] ?? '')
        if (pack.loader !== 'vanilla' && !loaderVersion) throw new Error(`Нет ${pack.loader} для Minecraft ${pack.minecraft}`)
        return instances.createInstance({ name, minecraft: pack.minecraft, loader: pack.loader, loaderVersion, icon: 'block' })
      })()
  writeJson(FILE, { ...read(), modes: { ...read().modes, [modeId]: inst.id } })
  return inst.id
}

/** Modrinth slugs to project ids (installed mods remember the id), kept so the check works offline */
async function projectId(slug: string): Promise<string> {
  const saved = read()
  if (saved.ids[slug]) return saved.ids[slug]
  const p = await getJson<{ id: string }>(`${MODRINTH}/project/${encodeURIComponent(slug)}`)
  writeJson(FILE, { ...read(), ids: { ...read().ids, [slug]: p.id } })
  return p.id
}

/** the server's mods and resource pack: whatever is missing goes in (offline with everything in place is fine) */
export async function ensureRequired(instanceId: string, job: Job): Promise<void> {
  const req = brand?.required
  if (!req) return
  const inst = getInstance(instanceId)
  if (req.mods.length && inst.loader !== 'vanilla') {
    const have = new Set((await listMods(instanceId)).filter((m) => m.enabled).map((m) => m.projectId).filter(Boolean))
    const missing: string[] = []
    for (const slug of req.mods) {
      const id = await projectId(slug).catch(() => slug)
      if (!have.has(id)) missing.push(slug)
    }
    if (missing.length)
      await job(`brand-req:${instanceId}`, 'Моды сервера', async (p) => {
        for (const [i, slug] of missing.entries()) {
          p(i / missing.length, slug)
          await installMod(instanceId, slug, new Set<string>())
        }
        p(1)
      })
  }
  if (req.resourcepack) {
    const key = `${instanceId}:${req.resourcepack}`
    const file = read().rp[key]
    const present = file && (await content.list('resourcepack', instanceId)).some((f) => f.file === file)
    if (!present) {
      const r = await content.install('resourcepack', instanceId, req.resourcepack)
      writeJson(FILE, { ...read(), rp: { ...read().rp, [key]: r.file } })
    }
  }
}

/** A mod the server needs can't be removed or turned off in a made launcher. */
export async function guardRequired(instanceId: string, file: string): Promise<void> {
  const req = brand?.required
  if (!req?.mods.length) return
  const ids = new Set(req.mods.map((s) => read().ids[s] ?? s))
  const mod = (await listMods(instanceId)).find((m) => m.file === file)
  if (mod?.projectId && (ids.has(mod.projectId) || req.mods.includes(mod.projectId)))
    throw new Error(`«${mod.title}» нужен для сервера, его нельзя убрать`)
}

/** Which profile and server the big button starts: the chosen mode's, or the launcher's own. */
export async function prepare(modeId: string | undefined, job: Job): Promise<{ instanceId: string; serverId?: string }> {
  if (!brand) throw new Error('Это не лаунчер из конструктора')
  const mode = modeId ? brand.modes?.find((m) => m.id === modeId) : undefined
  let instanceId: string
  let address = brand.server?.address
  if (mode) {
    address = mode.server ?? address
    const pack = mode.pack ?? brand.pack
    if (pack) instanceId = await modeInstance(mode.id, `${brand.name} · ${mode.name}`, pack, job)
    else {
      const list = getInstances()
      instanceId = (list.find((i) => i.name === brand!.name) ?? list[0])?.id ?? ''
    }
  } else {
    const list = getInstances()
    instanceId = (list.find((i) => i.name === brand!.name) ?? list[0])?.id ?? ''
  }
  if (!instanceId) throw new Error('Профиль ещё устанавливается, подождите немного')
  await ensureRequired(instanceId, job)
  if (!address) return { instanceId }
  const srv = servers.listServers().find((s) => s.address === address) ?? servers.addServer({ name: mode ? `${brand.name} · ${mode.name}` : brand.server?.name || brand.name, address })
  return { instanceId, serverId: srv.id }
}

/** the server on home: online and how many play (asked from this computer, like the Servers page) */
export function status(modeId?: string) {
  const mode = modeId ? brand?.modes?.find((m) => m.id === modeId) : undefined
  const address = mode?.server ?? brand?.server?.address
  return address ? servers.ping(address) : Promise.resolve(undefined)
}
