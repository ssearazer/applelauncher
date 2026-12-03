// Builds AppleLauncher-Installer-<version>.exe: a window in the launcher's style (installer/) with the regular NSIS setup inside.
// Run `npm run dist` first (it makes dist/AppleLauncher-Setup-<version>.exe), then: npm run installer
import { Platform, build } from 'electron-builder'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fail = (msg) => {
  console.error(`\n${msg}\n`)
  process.exit(1)
}

const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const setup = join(root, 'dist', `AppleLauncher-Setup-${version}.exe`)
if (!existsSync(setup)) fail(`Не найден ${setup}\nСначала выполните: npm run dist`)

/** size of a folder, used by the installer to draw a truthful progress bar */
async function dirSize(dir) {
  let total = 0
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    total += e.isDirectory() ? await dirSize(p) : (await stat(p)).size
  }
  return total
}
const unpacked = join(root, 'dist', 'win-unpacked')
const unpackedBytes = existsSync(unpacked) ? await dirSize(unpacked) : 0
if (!unpackedBytes) console.warn('dist/win-unpacked не найден: индикатор установки будет приблизительным')

// installer/package.json carries the same version as the launcher
const pkgPath = join(root, 'installer', 'package.json')
const pkg = JSON.parse(await readFile(pkgPath, 'utf8'))
if (pkg.version !== version) await writeFile(pkgPath, JSON.stringify({ ...pkg, version }, null, 2) + '\n')

// a tiny file next to the setup tells the installer what it is installing
const metaDir = join(root, 'installer', '.payload')
await mkdir(metaDir, { recursive: true })
const metaFile = join(metaDir, 'payload.json')
await writeFile(metaFile, JSON.stringify({ version, unpackedBytes }))

// the icon of the installer .exe is the launcher's own
await mkdir(join(root, 'installer', 'build'), { recursive: true })
await copyFile(join(root, 'build', 'icon.ico'), join(root, 'installer', 'build', 'icon.ico'))

const electronVersion = createRequire(import.meta.url)('electron/package.json').version

await build({
  projectDir: join(root, 'installer'),
  targets: Platform.WINDOWS.createTarget(['portable']),
  publish: 'never',
  config: {
    appId: 'com.applelauncher.installer',
    productName: 'AppleLauncher Setup',
    copyright: 'Copyright © 2026 riffeds',
    electronVersion,
    compression: 'normal', // the payload is already compressed; a lighter pass unpacks faster at every start
    electronLanguages: ['en-US', 'ru'], // drops ~40 MB of unused Chromium locales
    directories: { output: join(root, 'dist'), buildResources: join(root, 'installer', 'build') },
    files: ['main.cjs', 'preload.cjs', 'index.html', 'style.css', 'app.js', 'assets/icon.svg', 'package.json'],
    extraResources: [
      { from: setup, to: 'payload/Setup.exe' },
      { from: metaFile, to: 'payload/payload.json' }
    ],
    win: { icon: 'icon.ico', target: ['portable'] },
    // shown the moment the file is opened, while it unpacks itself (before any of our code can run)
    portable: { artifactName: 'AppleLauncher-Installer-${version}.exe', splashImage: join(root, 'installer', 'assets', 'splash.bmp') }
  }
})

console.log(`\nГотово: dist/AppleLauncher-Installer-${version}.exe`)
