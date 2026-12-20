// The launcher builder: a made launcher is a copy of this program (or of a small ready-made Rust / Python / C++ launcher
// from native/) with its own name, icon and brand.json. Nothing is compiled, so building takes seconds and needs nothing installed.
import { app, nativeImage } from 'electron'
import { createWriteStream, existsSync } from 'node:fs'
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { getSettings } from './store'
import * as ResEdit from 'resedit'
import yauzl from 'yauzl'
import yazl from 'yazl'
import { brandProblems, exeName, isNative, normalizeBrand, type Brand, type BrandBase } from '../shared/brand'
import { sha256FromDigest } from '../shared/pure'
import { download, getJson } from './net'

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

/** Where launchers go unless the player picked a folder: Documents\Мои лаунчеры. */
export const defaultOutputRoot = () => (!app.isPackaged && process.env.APPLELAUNCHER_BUILDER_OUT) || join(app.getPath('documents'), 'Мои лаунчеры')
/** 2.1: the folder the player picked for the builder (folder and zip), when it is still there; else the default one. */
export function outputRoot(): string {
  const own = getSettings().builderOut
  return own && isAbsolute(own) && existsSync(own) ? own : defaultOutputRoot()
}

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
  // the small launchers come without a version block: give them one, so Explorer shows the launcher's name
  let vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0]
  if (!vi) {
    vi = ResEdit.Resource.VersionInfo.createEmpty()
    vi.lang = 1033
    vi.setFileVersion(1, 0, 0, 0)
    vi.setProductVersion(1, 0, 0, 0)
    vi.setStringValues({ lang: 1033, codepage: 1200 }, {})
  }
  {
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

// a launcher made here before: Electron ones keep brand.json in resources, the small ones next to the program
const marker = (dir: string) => existsSync(join(dir, 'resources', 'brand.json')) || existsSync(join(dir, 'brand.json'))

/* ---------- the small Rust / Python / C++ launchers ---------- */

const REPO = 'ssearazer/applelauncher'
interface GhAsset { name: string; browser_download_url: string; size: number; digest?: string }
interface GhRelease { tag_name: string; draft?: boolean; assets: GhAsset[] }

/**
 * The ready-made launcher for a language as a zip: from this version's GitHub release (checked by its sha256 and kept
 * for next time), or, for developers, from the folder in APPLELAUNCHER_NATIVE_DIR.
 */
async function nativeTemplate(base: BrandBase, onProgress: (p: number, detail?: string) => void): Promise<string> {
  const file = `native-${base}.zip`
  const dev = !app.isPackaged ? process.env.APPLELAUNCHER_NATIVE_DIR : undefined
  if (dev) return join(dev, file)
  const tag = `v${app.getVersion()}`
  const cache = join(app.getPath('userData'), 'native', tag, file)
  if (existsSync(cache)) return cache
  onProgress(0.05, 'Скачиваю заготовку лаунчера')
  // this version's release first; a beta or a version released before the archives existed falls back to the newest that has them
  const own = await getJson<GhRelease>(`https://api.github.com/repos/${REPO}/releases/tags/${tag}`).catch(() => undefined)
  let asset = own?.assets.find((a) => a.name === file)
  if (!asset) {
    const list = await getJson<GhRelease[]>(`https://api.github.com/repos/${REPO}/releases?per_page=20`)
    asset = list.filter((r) => !r.draft).flatMap((r) => r.assets).find((a) => a.name === file)
  }
  if (!asset) throw new Error('Заготовка лаунчера ещё не выложена. Попробуйте позже или выберите Electron')
  if (!asset.browser_download_url.startsWith(`https://github.com/${REPO}/releases/download/`)) throw new Error('Недопустимая ссылка на заготовку')
  const sha256 = sha256FromDigest(asset.digest)
  if (!sha256) throw new Error('У заготовки нет контрольной суммы: сборка отменена ради безопасности')
  await mkdir(dirname(cache), { recursive: true })
  let got = 0
  await download(asset.browser_download_url, `${cache}.part`, { sha256 }, (n) => {
    got += n
    onProgress(0.05 + 0.4 * Math.min(1, got / Math.max(asset.size, 1)), 'Скачиваю заготовку лаунчера')
  })
  await rename(`${cache}.part`, cache)
  return cache
}

/** Unpacks a zip into a folder; names that would land outside it are refused. */
function unzip(file: string, to: string): Promise<void> {
  const root = resolve(to) + sep
  return new Promise((done, fail) => {
    yauzl.open(file, { lazyEntries: true }, (err, z) => {
      if (err || !z) return fail(err ?? new Error('Не получилось открыть заготовку'))
      z.on('error', fail)
      z.on('end', () => done())
      z.on('entry', (e: yauzl.Entry) => {
        const target = resolve(to, e.fileName)
        if (!target.startsWith(root)) return fail(new Error('Заготовка повреждена'))
        if (e.fileName.endsWith('/')) return void mkdir(target, { recursive: true }).then(() => z.readEntry(), fail)
        mkdir(dirname(target), { recursive: true }).then(() =>
          z.openReadStream(e, (err2, stream) => {
            if (err2 || !stream) return fail(err2 ?? new Error('Заготовка повреждена'))
            stream.pipe(createWriteStream(target)).on('close', () => z.readEntry()).on('error', fail)
          }), fail)
      })
      z.readEntry()
    })
  })
}

/** A small launcher: the ready-made program with the launcher's name, icon and brand.json next to it. */
async function buildNative(b: Brand, icon: string, dir: string, onProgress: (p: number, detail?: string) => void): Promise<string> {
  const template = await nativeTemplate(b.base, onProgress)
  if (!existsSync(template)) throw new Error(`Нет заготовки ${basename(template)}`)
  onProgress(0.45, 'Распаковываю')
  await unzip(template, dir)
  onProgress(0.55, 'Ставлю название и иконку')
  const exe = join(dir, `${exeName(b.name)}.exe`)
  await rename(join(dir, 'launcher.exe'), exe)
  await stampExe(exe, b, icon)
  await writeFile(join(dir, 'brand.json'), JSON.stringify(b, null, 2))
  await writeFile(join(dir, 'icon.png'), nativeImage.createFromDataURL(icon).toPNG())
  return exe
}

/** source: the folder with the launcher's source code (the small launchers carry theirs; Electron ones are AppleLauncher's own, on GitHub). */
export interface BuildResult { dir: string; exe: string; zip: string; source?: string }

export async function build(raw: unknown, icon: string | undefined, onProgress: (p: number, detail?: string) => void): Promise<BuildResult> {
  const b = normalizeBrand(raw)
  const problems = brandProblems(b)
  if (problems.length) throw new Error(problems[0])
  const can = canBuild()
  if (!can.ok) throw new Error(can.reason)
  const name = exeName(b.name)
  const root = outputRoot()
  const dir = join(root, name)
  // a folder of the same name is replaced only when it is a launcher made here before
  if (existsSync(dir)) {
    if (!marker(dir)) throw new Error(`В папке «${root}» уже есть «${name}», и это не лаунчер из конструктора. Переименуйте лаунчер или ту папку`)
    await rm(dir, { recursive: true, force: true })
  }
  if (isNative(b)) {
    if (!icon) throw new Error('Нет иконки лаунчера')
    const exe = await buildNative(b, icon, dir, onProgress)
    const src = join(dir, 'source')
    return { dir, exe, zip: await zipWithProgress(dir, 0.7, onProgress), ...(existsSync(src) ? { source: src } : {}) }
  }
  const src = source()!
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
  process.noAsar = true
  try {
    return { dir, exe, zip: await zipWithProgress(dir, 0.65, onProgress) }
  } finally {
    process.noAsar = noAsar
  }
}

/** Packs the finished folder next to it as <name>.zip, to send to friends. */
async function zipWithProgress(dir: string, from: number, onProgress: (p: number, detail?: string) => void): Promise<string> {
  onProgress(from, 'Упаковываю в zip')
  const zipFile = `${dir}.zip`
  const total = (await Promise.all((await filesIn(dir)).map((f) => stat(f).then((s) => s.size)))).reduce((a, c) => a + c, 0)
  await zip(dir, zipFile, (n) => onProgress(from + (1 - from) * Math.min(1, n / Math.max(1, total * 0.45)), 'Упаковываю в zip'))
  return zipFile
}

/** A saved builder project: the brand and its icon in one file the player can keep or send. */
export interface Project { brand: Brand; icon?: string }
export function readProject(text: string): Project {
  const raw = JSON.parse(text) as { brand?: unknown; icon?: unknown }
  const icon = typeof raw.icon === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(raw.icon) && raw.icon.length < 400_000 ? raw.icon : undefined
  return { brand: normalizeBrand(raw.brand ?? raw), ...(icon ? { icon } : {}) }
}
