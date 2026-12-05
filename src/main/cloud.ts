import { hostname } from 'node:os'
import { buildCloud, packKey, parseCloud, serverKey, type CloudData } from '../shared/cloud'
import type { SharedPack } from '../shared/pack-share'
import type { CloudInfo, CloudRestore, CloudRestoreResult, Settings } from '../shared/types'
import * as instances from './instances'
import * as servers from './servers'
import * as siteAccount from './site-account'
import { getInstances, getSettings, readStore, setSettings, writeJson } from './store'
import { isSupporter } from './supporter'

/*
 * Cloud copy (supporters, needs the applelauncher.site account): settings, servers and the profiles with the exact
 * versions of their mods. Restoring creates the missing profiles and downloads their mods; worlds stay on each computer.
 */

const FILE = 'cloud.json'
interface Local { auto?: boolean; linked?: boolean; saved?: number }
let local = readStore<Local>(FILE, {})
const keep = (patch: Local) => {
  local = { ...local, ...patch }
  writeJson(FILE, local)
}

type Progress = (p: number, detail: string) => void

async function localPacks(): Promise<SharedPack[]> {
  const out: SharedPack[] = []
  for (const inst of getInstances()) {
    try {
      out.push((await instances.sharedPackOf(inst.id)).pack)
    } catch {
      /* a profile the launcher cannot read is left out */
    }
  }
  return out
}

function needAccount() {
  if (!siteAccount.signedIn()) throw new Error('Войдите в аккаунт applelauncher.site в разделе «Аккаунт»')
}

export async function save(): Promise<CloudInfo> {
  needAccount()
  if (!isSupporter()) throw new Error('Облако доступно поддерживающим проект')
  const { data, left } = buildCloud(getSettings() as unknown as Record<string, unknown>, servers.listServers(), await localPacks())
  const r = await siteAccount.api<{ saved: number; device: string }>('cloud', { data, device: hostname() })
  keep({ linked: true, saved: r.saved })
  return describe(data, r.saved, r.device, left)
}

let remote: CloudData | undefined

export async function info(): Promise<CloudInfo> {
  needAccount()
  const r = await siteAccount.api<{ saved: number; device: string; data: unknown }>('cloud')
  remote = parseCloud(r.data)
  return describe(remote, r.saved, r.device)
}

function describe(data: CloudData | undefined, saved: number, device: string, left: string[] = []): CloudInfo {
  const have = new Set(getInstances().map(packKey))
  const known = new Set(servers.listServers().map(serverKey))
  return {
    saved: data ? saved : 0,
    device,
    auto: !!local.auto,
    settings: data ? Object.keys(data.settings).length : 0,
    servers: data ? data.servers.map((s) => ({ name: s.name, address: s.address, here: known.has(serverKey(s)) })) : [],
    packs: data ? data.packs.map((p) => ({ key: packKey(p), name: p.name, minecraft: p.minecraft, loader: p.loader, mods: p.mods.length, here: have.has(packKey(p)) })) : [],
    left
  }
}

/**
 * Brings the copy to this computer. `validate` is the same check the settings window goes through,
 * so a copy can never set something the launcher would refuse (or a supporter choice after the code ended).
 */
export async function restore(opts: CloudRestore, validate: (s: Record<string, unknown>) => Partial<Settings>, onProgress: Progress): Promise<CloudRestoreResult> {
  if (!remote) await info()
  const data = remote
  if (!data) throw new Error('В облаке пока ничего нет')
  const result: CloudRestoreResult = { settings: 0, servers: 0, packs: [], failed: [] }
  if (opts.settings) {
    const patch = validate(data.settings)
    if (Object.keys(patch).length) setSettings(patch)
    result.settings = Object.keys(patch).length
  }
  if (opts.servers) {
    const known = new Set(servers.listServers().map(serverKey))
    for (const s of data.servers) {
      if (known.has(serverKey(s))) continue
      try {
        servers.addServer(s)
        known.add(serverKey(s))
        result.servers++
      } catch {
        /* the list is full or the address is no longer valid */
      }
    }
  }
  const have = new Set(getInstances().map(packKey))
  const wanted = data.packs.filter((p) => opts.packs.includes(packKey(p)) && !have.has(packKey(p)))
  for (const [i, p] of wanted.entries()) {
    try {
      const r = await instances.importShared(p, (x, d) => onProgress((i + x) / wanted.length, `${p.name}: ${d}`))
      result.packs.push({ name: p.name, mods: r.mods, skipped: r.skipped.length })
    } catch {
      result.failed.push(p.name)
    }
  }
  onProgress(1, '')
  keep({ linked: true })
  return result
}

export async function remove(): Promise<void> {
  needAccount()
  await siteAccount.api('cloud/remove', {})
  remote = undefined
  keep({ linked: false, saved: 0 })
}

export function setAuto(on: boolean): void {
  keep({ auto: on })
}

let lastAuto = 0
/**
 * Saves quietly after a game starts. Only on a computer that already saved or restored the copy once,
 * so a fresh install never overwrites the cloud with its default settings.
 */
export function autoSave(): void {
  if (!local.auto || !local.linked || !siteAccount.signedIn() || !isSupporter()) return
  if (Date.now() - lastAuto < 10 * 60_000) return
  lastAuto = Date.now()
  void save().catch(() => undefined)
}
