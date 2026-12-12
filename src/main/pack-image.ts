/**
 * A pack's own picture: one of its mods' icons or a file the player picks. Kept in the profile as a small
 * square PNG (data URL), so cards and lists can show it without touching the disk or the network.
 */
import { dialog, nativeImage, type BrowserWindow, type NativeImage } from 'electron'
import { listMods } from './mods'
import { request } from './net'

const SIZE = 128

/** a centered square crop, scaled to SIZE, as a PNG data URL */
function square(img: NativeImage): string {
  const { width, height } = img.getSize()
  const side = Math.min(width, height)
  const crop = img.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side })
  return crop.resize({ width: SIZE, height: SIZE, quality: 'best' }).toDataURL()
}

export async function fromFile(win: BrowserWindow | null): Promise<string | undefined> {
  const opts = { filters: [{ name: 'PNG, JPEG', extensions: ['png', 'jpg', 'jpeg'] }], properties: ['openFile' as const] }
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (r.canceled || !r.filePaths[0]) return undefined
  const img = nativeImage.createFromPath(r.filePaths[0])
  if (img.isEmpty()) throw new Error('Не удалось открыть картинку. Подойдут PNG и JPEG.')
  return square(img)
}

/** a random mod of the pack that has an icon; `skip` is the mod shown now, so "another one" really changes it */
export async function fromMod(instanceId: string, skip?: string): Promise<{ image: string; title: string }> {
  const withIcon = (await listMods(instanceId)).filter((m) => m.iconUrl && /^https:\/\//.test(m.iconUrl))
  if (!withIcon.length) throw new Error('В сборке нет модов с иконками')
  const pool = withIcon.length > 1 ? withIcon.filter((m) => m.title !== skip) : withIcon
  // some icons are WebP or GIF, which Electron cannot read: try a few until one opens
  for (const m of pool.sort(() => Math.random() - 0.5).slice(0, 6)) {
    try {
      const r = await request(m.iconUrl!)
      const img = nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer()))
      if (!img.isEmpty()) return { image: square(img), title: m.title }
    } catch {
      // the next mod
    }
  }
  throw new Error('Не удалось загрузить иконки модов. Проверьте интернет и попробуйте ещё раз.')
}
