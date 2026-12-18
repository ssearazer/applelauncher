// The launcher builder: a made launcher is a copy of this program with its own name, icon and brand.json.
// Nothing is compiled, so building takes seconds and needs nothing installed.
import { app, nativeImage } from 'electron'
import { createWriteStream, existsSync } from 'node:fs'
import { cp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'
import * as ResEdit from 'resedit'
import yazl from 'yazl'
import { brandProblems, exeName, normalizeBrand, type Brand } from '../shared/brand'

/** Where the program to copy lives: the installed launcher, or a test build for developers. */
function source(): { dir: string; exe: string } | undefined {
  const dev = !app.isPackaged ? process.env.APPLELAUNCHER_BUILDER_SOURCE : undefined
  if (dev) return { dir: dev, exe: 'AppleLauncher.exe' }
  if (!app.isPackaged) return undefined
  return { dir: dirname(process.execPath), exe: basename(process.execPath) }
}

export function canBuild(): { ok: boolean; reason?: string } {
  if (process.platform !== 'win32') return { ok: false, reason: 'Пока лаунчер можно собрать только на Windows. Сохраните проект и соберите его на компьютере с Windows.' }
  if (!source()) return { ok: false, reason: 'Сборка работает в установленном AppleLauncher' }
  return { ok: true }
}

export const outputRoot = () => (!app.isPackaged && process.env.APPLELAUNCHER_BUILDER_OUT) || join(app.getPath('documents'), 'Мои лаунчеры')

/** A picture the player chose, as a square 256px PNG data URL (cropped to the centre). */
export async function loadIcon(file: string): Promise<string> {
  const img = nativeImage.createFromPath(file)
  if (img.isEmpty()) throw new Error('Не получилось открыть картинку. Подойдёт PNG или JPG')
  const { width, height } = img.getSize()
  const side = Math.min(width, height)
  const square = img.crop({ x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side })
  return square.resize({ width: 256, height: 256, quality: 'best' }).toDataURL()
}

/** A picture for behind the window: at most 1920 px wide, as a JPEG small enough to keep in brand.json. */
export async function loadBackground(file: string): Promise<string> {
  let img = nativeImage.createFromPath(file)
  if (img.isEmpty()) throw new Error('Не получилось открыть картинку. Подойдёт PNG или JPG')
  if (img.getSize().width > 1920) img = img.resize({ width: 1920, quality: 'best' })
  for (const q of [82, 70, 55]) {
    const url = `data:image/jpeg;base64,${img.toJPEG(q).toString('base64')}`
    if (url.length < 2_900_000) return url
  }
  throw new Error('Картинка слишком большая, выберите поменьше')
}

/** An .ico file with PNG pictures inside (Windows Vista and newer read those). */
function icoFrom(dataUrl: string): Buffer {
  const img = nativeImage.createFromDataURL(dataUrl)
  const pngs = [256, 64, 48, 32, 16].map((s) => ({ s, png: img.resize({ width: s, height: s, quality: 'best' }).toPNG() }))
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(0, 0)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pngs.length, 4)
  let offset = head.length
  pngs.forEach(({ s, png }, i) => {
    const e = 6 + 16 * i
    head.writeUInt8(s === 256 ? 0 : s, e)
    head.writeUInt8(s === 256 ? 0 : s, e + 1)
    head.writeUInt16LE(1, e + 4)
    head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(png.length, e + 8)
    head.writeUInt32LE(offset, e + 12)
    offset += png.length
  })
  return Buffer.concat([head, ...pngs.map((p) => p.png)])
}

/** Puts the icon and the name into the program file itself (what Explorer and the taskbar show). */
async function stampExe(file: string, b: Brand, icon?: string): Promise<void> {
  const exe = ResEdit.NtExecutable.from(await readFile(file), { ignoreCert: true })
  const res = ResEdit.NtExecutableResource.from(exe)
  if (icon) {
    const group = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)[0]
    const ico = ResEdit.Data.IconFile.from(icoFrom(icon))
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group?.id ?? 1, group?.lang ?? 1033, ico.icons.map((i) => i.data))
  }
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0]
  if (vi) {
    const name = exeName(b.name)
    for (const lang of vi.getAvailableLanguages())
      vi.setStringValues(lang, { ProductName: b.name, FileDescription: b.name, InternalName: name, OriginalFilename: `${name}.exe`, CompanyName: b.name, LegalCopyright: 'Сделано в конструкторе AppleLauncher' })
    vi.outputToResourceEntries(res.entries)
  }
  res.outputResource(exe)
  await writeFile(file, Buffer.from(exe.generate()))
}

async function filesIn(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...(await filesIn(p)))
    else out.push(p)
  }
  return out
}

function zip(dir: string, file: string, onProgress: (p: number) => void): Promise<void> {
  return filesIn(dir).then(
    (files) =>
      new Promise<void>((resolve, reject) => {
        const z = new yazl.ZipFile()
        const top = basename(dir)
        for (const f of files) z.addFile(f, `${top}/${relative(dir, f).split('\\').join('/')}`)
        const out = createWriteStream(file)
        let done = 0
        z.outputStream.on('data', (c: Buffer) => { done += c.length; onProgress(done) })
        z.outputStream.pipe(out).on('close', resolve).on('error', reject)
        z.outputStream.on('error', reject)
        z.end()
      })
  )
}

const marker = (dir: string) => existsSync(join(dir, 'resources', 'brand.json'))

export interface BuildResult { dir: string; exe: string; zip: string }

export async function build(raw: unknown, icon: string | undefined, onProgress: (p: number, detail?: string) => void): Promise<BuildResult> {
  const b = normalizeBrand(raw)
  const problems = brandProblems(b)
  if (problems.length) throw new Error(problems[0])
  const can = canBuild()
  if (!can.ok) throw new Error(can.reason)
  const src = source()!
  const name = exeName(b.name)
  const root = outputRoot()
  const dir = join(root, name)
  // a folder of the same name is replaced only when it is a launcher made here before
  if (existsSync(dir)) {
    if (!marker(dir)) throw new Error(`В папке «${root}» уже есть «${name}», и это не лаунчер из конструктора. Переименуйте лаунчер или ту папку`)
    await rm(dir, { recursive: true, force: true })
  }
  onProgress(0.05, 'Копирую программу')
  // inside Electron an .asar file looks like a folder: copy it as the plain file it is
  const noAsar = process.noAsar
  process.noAsar = true
  try {
    await cp(src.dir, dir, {
      recursive: true,
      // the uninstaller belongs to AppleLauncher, a brand.json of the source is never carried over
      filter: (p) => !/^Uninstall .*\.exe$/i.test(basename(p)) && relative(src.dir, p).toLowerCase() !== join('resources', 'brand.json')
    })
  } finally {
    process.noAsar = noAsar
  }
  onProgress(0.55, 'Ставлю название и иконку')
  const exe = join(dir, `${name}.exe`)
  if (basename(src.exe).toLowerCase() !== `${name}.exe`.toLowerCase()) await rename(join(dir, src.exe), exe)
  await stampExe(exe, b, icon)
  await writeFile(join(dir, 'resources', 'brand.json'), JSON.stringify(b, null, 2))
  if (icon) {
    const png = nativeImage.createFromDataURL(icon).toPNG()
    // icon.png is what the window, tray and notifications use (it starts as AppleLauncher's own);
    // brand-icon.png says the launcher has an icon of its own, so the page never mistakes AppleLauncher's for it
    await writeFile(join(dir, 'resources', 'icon.png'), png)
    await writeFile(join(dir, 'resources', 'brand-icon.png'), png)
  }
  onProgress(0.65, 'Упаковываю в zip')
  const zipFile = `${dir}.zip`
  process.noAsar = true
  try {
    const total = (await Promise.all((await filesIn(dir)).map((f) => stat(f).then((s) => s.size)))).reduce((a, c) => a + c, 0)
    await zip(dir, zipFile, (n) => onProgress(0.65 + 0.35 * Math.min(1, n / Math.max(1, total * 0.45)), 'Упаковываю в zip'))
  } finally {
    process.noAsar = noAsar
  }
  return { dir, exe, zip: zipFile }
}

/** A saved builder project: the brand and its icon in one file the player can keep or send. */
export interface Project { brand: Brand; icon?: string }
export function readProject(text: string): Project {
  const raw = JSON.parse(text) as { brand?: unknown; icon?: unknown }
  const icon = typeof raw.icon === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(raw.icon) && raw.icon.length < 400_000 ? raw.icon : undefined
  return { brand: normalizeBrand(raw.brand ?? raw), ...(icon ? { icon } : {}) }
}
