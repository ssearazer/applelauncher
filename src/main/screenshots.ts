import { nativeImage } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { ScreenshotItem } from '../shared/types'
import { gameRoot, getInstance, getInstances, instanceDir, safeJoin } from './store'

const IMAGE = /\.(png|jpe?g)$/i
const MAX_BYTES = 30 * 1024 * 1024

const folder = (instanceId: string) => join(gameRoot(), 'instances', instanceId, 'screenshots')

/** The newest screenshots of every profile, newest first, each with a small preview. */
export async function listScreenshots(count: number): Promise<ScreenshotItem[]> {
  const found: { instanceId: string; file: string; time: number }[] = []
  for (const inst of getInstances()) {
    const dir = folder(inst.id)
    if (!existsSync(dir)) continue
    for (const file of await readdir(dir).catch(() => [] as string[])) {
      if (!IMAGE.test(file)) continue
      const st = await stat(join(dir, file)).catch(() => undefined)
      if (st?.isFile() && st.size <= MAX_BYTES) found.push({ instanceId: inst.id, file, time: st.mtimeMs })
    }
  }
  found.sort((a, b) => b.time - a.time)
  const out: ScreenshotItem[] = []
  for (const f of found) {
    if (out.length >= count) break
    const img = nativeImage.createFromPath(join(folder(f.instanceId), f.file))
    if (img.isEmpty()) continue
    const thumb = img.resize({ width: 360, quality: 'good' }).toJPEG(72)
    out.push({ ...f, thumb: `data:image/jpeg;base64,${thumb.toString('base64')}` })
  }
  return out
}

/** Full path of one screenshot, checked to be an image inside the profile's screenshots folder. */
export function screenshotPath(instanceId: string, file: string): string {
  getInstance(instanceId)
  if (!IMAGE.test(file)) throw new Error('Это не скриншот')
  return safeJoin(folder(instanceId), file)
}

/** The screenshots folder of a profile, created when the game has not made it yet. */
export async function screenshotsDir(instanceId: string): Promise<string> {
  getInstance(instanceId)
  const dir = join(instanceDir(instanceId), 'screenshots')
  await mkdir(dir, { recursive: true })
  return dir
}
