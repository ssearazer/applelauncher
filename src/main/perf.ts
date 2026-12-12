import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { totalmem } from 'node:os'
import { join } from 'node:path'
import type { Instance, PerfProfile } from '../shared/types'
import { splitArgs } from '../shared/pure'
import { instanceDir } from './store'
import { isSupporter } from './supporter'

/*
 * Performance profiles (supporters). They pick the memory from the PC's RAM and the number of mods and add tuned
 * garbage-collector flags. A memory value set on the profile itself and the user's own JVM flags still win.
 */

const MB = 1024 * 1024
const round = (mb: number) => Math.max(1024, Math.floor(mb / 512) * 512)

/** Aikar's G1 flags: short pauses, fewer stutters on modded packs. */
const G1_TUNED = [
  '-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=200', '-XX:+UnlockExperimentalVMOptions', '-XX:+DisableExplicitGC',
  '-XX:G1NewSizePercent=30', '-XX:G1MaxNewSizePercent=40', '-XX:G1HeapRegionSize=8M', '-XX:G1ReservePercent=20', '-XX:G1HeapWastePercent=5',
  '-XX:G1MixedGCCountTarget=4', '-XX:InitiatingHeapOccupancyPercent=15', '-XX:G1MixedGCLiveThresholdPercent=90',
  '-XX:G1RSetUpdatingPauseTimePercent=5', '-XX:SurvivorRatio=32', '-XX:+PerfDisableSharedMem', '-XX:MaxTenuringThreshold=1'
]
/** Weak PCs: a small heap that is collected often, so the game does not eat the memory the system needs. */
const G1_LOW = ['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=50', '-XX:+DisableExplicitGC', '-XX:G1HeapRegionSize=4M', '-XX:+UseStringDeduplication']

async function modCount(instanceId: string): Promise<number> {
  const dir = join(instanceDir(instanceId), 'mods')
  if (!existsSync(dir)) return 0
  return (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.jar')).length
}

/** Memory the pack wants, before the PC's limit. */
const wanted = (mods: number) => (mods === 0 ? 2048 : mods <= 40 ? 4096 : mods <= 120 ? 6144 : mods <= 250 ? 8192 : 10240)

/** What to give a pack on this PC: enough for its mods, at most half the RAM, and 2.5 GB always left to the system. */
export async function recommendMemory(instanceId: string): Promise<{ ram: number; mods: number; memory: number }> {
  const ram = Math.floor(totalmem() / MB)
  const mods = await modCount(instanceId)
  return { ram, mods, memory: round(Math.min(wanted(mods), ram * 0.5, Math.max(1024, ram - 2560))) }
}

export interface PerfPlan { memory: number; minMemory: number; jvmArgs: string[]; note: string }

export async function perfPlan(inst: Instance, profile: PerfProfile, globalMemory: number, userArgs: string): Promise<PerfPlan> {
  const own = splitArgs(userArgs)
  const manual: PerfPlan = { memory: inst.memory || globalMemory, minMemory: Math.min(1024, inst.memory || globalMemory), jvmArgs: own, note: '' }
  if (!profile || !isSupporter()) return manual
  const ram = Math.floor(totalmem() / MB)
  const mods = await modCount(inst.id)
  // leave at least 2.5 GB to Windows and the launcher
  const ceiling = Math.max(1024, ram - 2560)
  const share = profile === 'low' ? 0.4 : profile === 'high' ? 0.6 : 0.5
  let memory = Math.min(profile === 'high' ? wanted(mods) + 2048 : profile === 'low' ? Math.min(wanted(mods), 4096) : wanted(mods), ram * share, ceiling)
  memory = round(memory)
  if (inst.memory) memory = inst.memory
  // the user's own collector (other than G1, which the presets use too) wins: two collectors make Java refuse to start
  const ownGc = own.some((a) => /^-XX:\+Use\w*GC$/.test(a) && a !== '-XX:+UseG1GC')
  const preset = ownGc ? [] : profile === 'low' ? G1_LOW : G1_TUNED
  const args = [...preset, ...(profile === 'high' && !ownGc ? ['-XX:+AlwaysPreTouch'] : []), ...own]
  return {
    memory,
    minMemory: profile === 'high' ? memory : Math.min(1024, memory),
    jvmArgs: [...new Set(args)],
    note: `Профиль производительности «${profile}»: ${memory} МБ из ${ram} МБ, модов: ${mods}`
  }
}
