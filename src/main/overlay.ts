import { existsSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Instance } from '../shared/types'
import { MODRINTH, installMod, listMods, modsDir } from './mods'
import { getJson } from './net'
import { instanceDir, safeJoin } from './store'
import { isSupporter } from './supporter'

/*
 * FPS overlay (supporters): a small FPS counter in the corner of the game. The launcher adds a well-known counter mod
 * from Modrinth to the profile before the launch and takes it away again when the option is switched off.
 * Only the counter's own jar is removed; libraries it brought may be used by other mods and stay.
 */

/** the counter for each loader; vanilla has no mods, so no counter */
const COUNTER: Partial<Record<Instance['loader'], string>> = {
  fabric: 'fpsdisplay',
  quilt: 'fpsdisplay',
  forge: 'customizable-fps-display',
  neoforge: 'customizable-fps-display'
}
const MARK = '.applelauncher-fps.json'
interface Mark { file: string }

async function readMark(inst: Instance): Promise<Mark | undefined> {
  try {
    const m = JSON.parse(await readFile(join(instanceDir(inst.id), MARK), 'utf8')) as Mark
    return typeof m.file === 'string' ? m : undefined
  } catch {
    return undefined
  }
}

/** the jar the launcher added itself, so sharing and the cloud copy leave it out */
export async function overlayFile(inst: Instance): Promise<string | undefined> {
  return (await readMark(inst))?.file
}

async function takeAway(inst: Instance): Promise<void> {
  const m = await readMark(inst)
  if (!m) return
  for (const f of [m.file, `${m.file}.disabled`]) await rm(safeJoin(modsDir(inst), f), { force: true }).catch(() => undefined)
  await rm(join(instanceDir(inst.id), MARK), { force: true })
}

/** Puts the counter in place (or takes it away) right before the game starts. Never stops the launch. */
export async function prepareOverlay(inst: Instance, on: boolean, log: (line: string) => void): Promise<void> {
  try {
    if (!on || !isSupporter()) return await takeAway(inst)
    const project = COUNTER[inst.loader]
    if (!project) return log('FPS-оверлей: для версии без загрузчика модов счётчик недоступен')
    const m = await readMark(inst)
    if (m && existsSync(safeJoin(modsDir(inst), m.file))) return
    // the player has the counter already: nothing to add and nothing to take away later
    const { id } = await getJson<{ id: string }>(`${MODRINTH}/project/${project}`)
    if ((await listMods(inst.id)).some((x) => x.projectId === id)) return
    const files = await installMod(inst.id, id)
    if (files[0]) await writeFile(join(instanceDir(inst.id), MARK), JSON.stringify({ file: files[0] } satisfies Mark))
    log(`FPS-оверлей: добавлен счётчик ${project}`)
  } catch (e) {
    log(`FPS-оверлей: не удалось добавить счётчик (${e instanceof Error ? e.message : String(e)})`)
  }
}
