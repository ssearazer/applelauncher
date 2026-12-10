import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { WardrobeSkin } from '../shared/types'
import * as accounts from './accounts'
import { readStore, writeJson } from './store'

/*
 * The skin wardrobe: skins kept on this computer, put on the account with one click.
 * Files live in <user data>/wardrobe/<id>.png; the list (names, models) in wardrobe.json.
 */

const FILE = 'wardrobe.json'
const MAX = 60
type Entry = Omit<WardrobeSkin, 'data'>

const dir = () => {
  const d = join(app.getPath('userData'), 'wardrobe')
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}
const entries = () => readStore<Entry[]>(FILE, []).filter((e) => /^[0-9a-f-]{36}$/.test(e.id))
const pngPath = (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Скин не найден')
  return join(dir(), `${id}.png`)
}

/** PNG of 64×64 or the old 64×32, the only sizes Minecraft accepts */
function checkSkin(png: Buffer): void {
  const isPng = png.length > 24 && png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (!isPng || png.readUInt32BE(16) !== 64 || ![64, 32].includes(png.readUInt32BE(20))) throw new Error('Скин должен быть PNG размером 64×64 или 64×32')
}

export async function list(): Promise<WardrobeSkin[]> {
  const out: WardrobeSkin[] = []
  for (const e of entries()) {
    const png = await readFile(pngPath(e.id)).catch(() => undefined)
    if (png) out.push({ ...e, data: `data:image/png;base64,${png.toString('base64')}` })
  }
  return out.sort((a, b) => b.added - a.added)
}

async function save(png: Buffer, name: string, variant: WardrobeSkin['variant']): Promise<WardrobeSkin> {
  checkSkin(png)
  const all = entries()
  if (all.length >= MAX) throw new Error(`В гардеробе помещается ${MAX} скинов. Уберите лишние`)
  const e: Entry = { id: randomUUID(), name: name.trim().slice(0, 40) || 'Скин', variant, added: Date.now() }
  await writeFile(pngPath(e.id), png)
  writeJson(FILE, [...all, e])
  return { ...e, data: `data:image/png;base64,${png.toString('base64')}` }
}

/** a PNG the player picked */
export const addFile = async (file: string, variant: WardrobeSkin['variant']) =>
  save(await readFile(file), file.split(/[\\/]/).pop()!.replace(/\.png$/i, ''), variant)

/** the skin the account wears now, so it is not lost when another one is put on */
export async function addCurrent(accountId: string, variant: WardrobeSkin['variant']): Promise<WardrobeSkin> {
  const url = await accounts.skinDataUrl(accountId)
  if (!url) throw new Error('У аккаунта стандартный скин')
  return save(Buffer.from(url.split(',')[1] ?? '', 'base64'), 'Текущий скин', variant)
}

export function update(id: string, patch: { name?: string; variant?: WardrobeSkin['variant'] }): void {
  writeJson(FILE, entries().map((e) => (e.id === id ? { ...e, ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 40) || e.name } : {}), ...(patch.variant ? { variant: patch.variant } : {}) } : e)))
}

export async function remove(id: string): Promise<void> {
  await rm(pngPath(id), { force: true })
  writeJson(FILE, entries().filter((e) => e.id !== id))
}

/** puts a wardrobe skin on the Microsoft account */
export async function wear(accountId: string, id: string): Promise<void> {
  const e = entries().find((x) => x.id === id)
  if (!e) throw new Error('Скин не найден')
  await accounts.uploadSkin(accountId, pngPath(id), e.variant)
}
