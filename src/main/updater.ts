import { app, shell } from 'electron'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { isNewer, sha256FromDigest, versionFromTag } from '../shared/pure'
import { isPatchUpdate } from '../shared/stability'
import type { ChangelogEntry, UpdateInfo } from '../shared/types'
import { HttpError, download, getJson } from './net'
import { getSettings, readStore } from './store'
import { isSupporter } from './supporter'

const REPO = 'ssearazer/applelauncher'

// The release carries only AppleLauncher-Installer-<version>.exe (see `npm run installer`), so updates are taken from the
// release assets through the GitHub API. latest.yml / electron-updater are not used: latest.yml points to AppleLauncher-Setup-*.exe,
// which is not published.

interface GhAsset { name: string; browser_download_url: string; size: number; digest?: string }
interface GhRelease { tag_name: string; name?: string; body?: string | null; published_at?: string | null; html_url: string; draft?: boolean; prerelease?: boolean; assets: GhAsset[] }

/** Set by check(): the release found through the GitHub API. */
let fallback: { version: string; asset: GhAsset; page: string } | undefined

/** First line of an error, without the dump of HTTP headers electron-updater appends. */
const brief = (e: unknown) => (e instanceof Error ? e.message : String(e)).split(/\s+Headers:|\n/)[0].slice(0, 200)

// AppleLauncher-Installer-1.3.0.exe is what gets published; the plain AppleLauncher-Setup-*.exe is accepted too (both run with /S)
const INSTALLER = /^AppleLauncher[-.\s](Installer|Setup)[-.\s].*\.exe$/i
const LINUX_PACKAGE = /^AppleLauncher[-.\s].*\.(AppImage|deb)$/i
const isLinux = process.platform === 'linux'
const findInstaller = (assets: GhAsset[]) =>
  isLinux
    ? assets.find((a) => LINUX_PACKAGE.test(a.name))
    : assets.find((a) => /Installer/i.test(a.name) && INSTALLER.test(a.name)) ?? assets.find((a) => INSTALLER.test(a.name))

/** Version of a release: from the tag, or from the title / installer name when the tag has no number. */
const releaseVersion = (r: GhRelease) =>
  versionFromTag(r.tag_name) || versionFromTag(r.name ?? '') || versionFromTag(findInstaller(r.assets)?.name ?? '')

/** versions the player rolled back from (see stability.ts): never offered or installed again by themselves */
const skipped = () => readStore<{ skip?: string[] }>('stability.json', {}).skip ?? []

const releases = () => getJson<GhRelease[]>(`https://api.github.com/repos/${REPO}/releases?per_page=30`, { headers: { Accept: 'application/vnd.github+json' } })

async function checkGithub(): Promise<UpdateInfo> {
  let list: GhRelease[]
  try {
    list = await releases()
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return { status: 'latest' } // nothing published yet
    throw e
  }
  const skip = skipped()
  // The newest published release by version number, whatever its tag is called
  let best: { rel: GhRelease; version: string } | undefined
  // supporters who opted in also get pre-releases (beta versions)
  const betas = getSettings().betaUpdates && isSupporter()
  for (const rel of list) {
    if (rel.draft || (rel.prerelease && !betas)) continue
    const version = releaseVersion(rel)
    if (version && !skip.includes(version) && (!best || isNewer(version, best.version))) best = { rel, version }
  }
  if (!best || !isNewer(best.version, app.getVersion())) return { status: 'latest' }
  const { rel, version } = best
  const asset = findInstaller(rel.assets)
  if (isLinux && !asset) return { status: 'latest' }
  if (!asset || !asset.browser_download_url.startsWith(`https://github.com/${REPO}/releases/download/`)) {
    throw new Error(`В релизе ${rel.tag_name} нет установщика AppleLauncher-Installer-${version}.exe`)
  }
  // the installer is run without a window, so an unverified file is never accepted: GitHub publishes a sha256 digest for every asset
  if (!sha256FromDigest(asset.digest)) {
    throw new Error(`В релизе ${rel.tag_name} у установщика нет контрольной суммы sha256: обновление отменено ради безопасности`)
  }
  fallback = { version, asset, page: rel.html_url }
  return { status: 'available', version, via: 'github' }
}

export async function check(): Promise<UpdateInfo> {
  if (!app.isPackaged) return { status: 'dev' }
  fallback = undefined
  try {
    return await checkGithub()
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('В релизе')) throw e
    throw new Error(`Не удалось проверить обновления: ${brief(e)}`)
  }
}

/** Downloads an installer from this repository's releases, checked against GitHub's sha256 digest. Returns the file. */
async function fetchInstaller(asset: GhAsset, version: string, onProgress?: (p: number, detail?: string) => void): Promise<string> {
  if (!asset.browser_download_url.startsWith(`https://github.com/${REPO}/releases/download/`)) throw new Error('Недопустимая ссылка на установщик')
  const sha256 = sha256FromDigest(asset.digest)
  if (!sha256) throw new Error('У установщика нет контрольной суммы sha256: обновление отменено ради безопасности')
  const dir = join(app.getPath('temp'), 'applelauncher-update')
  await mkdir(dir, { recursive: true })
  const dest = join(dir, basename(asset.name))
  let got = 0
  onProgress?.(0, `Загрузка версии ${version}`)
  await download(asset.browser_download_url, dest, { sha256 }, (n) => {
    got += n
    onProgress?.(Math.min(0.99, got / Math.max(asset.size, 1)), `Загрузка версии ${version}`)
  })
  return dest
}

/** Runs a downloaded installer without its wizard (/S) and keeps the install folder; `restart` starts the launcher again when done. */
function runInstaller(file: string, restart: boolean) {
  spawn(file, ['/S', '--updated', ...(restart ? ['--force-run'] : [])], { detached: true, stdio: 'ignore' }).unref()
}

/** Downloads the installer of the release found by check() and runs it silently. */
export async function installFromGithub(onProgress: (p: number, detail?: string) => void): Promise<void> {
  if (!fallback) throw new Error('Сначала проверьте обновления')
  const { asset, version, page } = fallback
  if (process.platform !== 'win32') {
    if (!page.startsWith(`https://github.com/${REPO}/releases/`)) throw new Error('Недопустимая ссылка на релиз')
    await shell.openExternal(page)
    return
  }
  const dest = await fetchInstaller(asset, version, onProgress)
  pending = undefined // installed now, not again on close
  runInstaller(dest, true)
  app.quit()
}

/* ---------- mini-fixes: downloaded quietly, installed when the launcher closes ---------- */

/** a mini-fix already downloaded and checked, waiting for the launcher to close */
let pending: { version: string; file: string } | undefined
let fetching = ''

/** true when the found update is a mini-fix the player allowed to install without asking (Windows only: elsewhere the package manager does it) */
const quietPatch = (version: string) => process.platform === 'win32' && getSettings().autoPatch === 'on' && isPatchUpdate(app.getVersion(), version)

async function prepareQuiet(version: string): Promise<void> {
  if (!fallback || fallback.version !== version || pending?.version === version || fetching === version) return
  fetching = version
  try {
    const file = await fetchInstaller(fallback.asset, version)
    pending = { version, file }
    console.log(`[update] mini-fix ${version} is ready, installs when the launcher closes`)
  } finally {
    fetching = ''
  }
}

/** Called once on the way out: a downloaded mini-fix installs now, without restarting the launcher. */
export function installPendingOnQuit(): void {
  if (!pending) return
  const { file, version } = pending
  pending = undefined
  console.log(`[update] installing mini-fix ${version}`)
  runInstaller(file, false)
}

/* ---------- going back to an earlier version (see stability.ts) ---------- */

/** Stable releases older than the running version that carry a checked Windows installer, newest first. */
export async function olderReleases(): Promise<string[]> {
  const cur = app.getVersion()
  return (await releases())
    .filter((r) => !r.draft && !r.prerelease && findInstaller(r.assets) && sha256FromDigest(findInstaller(r.assets)?.digest))
    .map(releaseVersion)
    .filter((v) => v && isNewer(cur, v))
}

/** Downloads `version` and installs it over the current one; the launcher closes and starts again on the older version. */
export async function rollbackTo(version: string, onProgress: (p: number, detail?: string) => void): Promise<void> {
  if (process.platform !== 'win32') throw new Error('Откат доступен только в Windows')
  const rel = (await releases()).find((r) => !r.draft && !r.prerelease && releaseVersion(r) === version)
  const asset = rel && findInstaller(rel.assets)
  if (!asset) throw new Error(`Не найден установщик версии ${version}`)
  const file = await fetchInstaller(asset, version, onProgress)
  pending = undefined
  runInstaller(file, true)
  app.quit()
}

/** Downloads the update found by check() and installs it. Called only after the player agreed. */
export async function installUpdate(onProgress: (p: number, detail?: string) => void): Promise<void> {
  return installFromGithub(onProgress)
}

/** Release notes of the versions after `after` up to and including `upTo`, newest first. Empty `after` means only `upTo` itself. */
export async function releaseNotes(after: string, upTo: string): Promise<ChangelogEntry[]> {
  const list = await getJson<GhRelease[]>(`https://api.github.com/repos/${REPO}/releases?per_page=50`, { headers: { Accept: 'application/vnd.github+json' } })
  const out: (ChangelogEntry & { rel: GhRelease })[] = []
  for (const rel of list) {
    if (rel.draft || rel.prerelease) continue
    const version = releaseVersion(rel)
    if (!version || isNewer(version, upTo)) continue
    if (after ? !isNewer(version, after) : isNewer(upTo, version)) continue
    out.push({ version, title: rel.name?.trim() || rel.tag_name, date: rel.published_at ?? '', body: (rel.body ?? '').replace(/\r\n/g, '\n').slice(0, 8000), rel })
  }
  out.sort((a, b) => (isNewer(a.version, b.version) ? -1 : isNewer(b.version, a.version) ? 1 : 0))
  return out.map(({ rel: _rel, ...e }) => e)
}

let newsCache: { at: number; list: ChangelogEntry[] } | undefined
/** The latest published releases (the launcher's news on the home page). Cached for ten minutes so GitHub's anonymous rate limit is never an issue. */
export async function latestReleases(limit: number): Promise<ChangelogEntry[]> {
  if (newsCache && Date.now() - newsCache.at < 600_000) return newsCache.list.slice(0, limit)
  const list = await getJson<GhRelease[]>(`https://api.github.com/repos/${REPO}/releases?per_page=10`, { headers: { Accept: 'application/vnd.github+json' } })
  const out: ChangelogEntry[] = []
  for (const rel of list) {
    if (rel.draft || rel.prerelease) continue
    const version = releaseVersion(rel)
    if (!version) continue
    out.push({ version, title: rel.name?.trim() || rel.tag_name, date: rel.published_at ?? '', body: (rel.body ?? '').replace(/\r\n/g, '\n').slice(0, 3000) })
  }
  newsCache = { at: Date.now(), list: out }
  return out.slice(0, limit)
}

/** Silent check at startup; calls back only when there is something new. */
/** The version already offered, so a dismissed offer is not repeated every few hours. */
let offered = ''

export function checkOnStartup(notify: (info: UpdateInfo) => void): void {
  check().then((info) => {
    if (info.status !== 'available') return
    // a mini-fix the player allowed is fetched quietly; if that fails, it is offered as usual
    if (quietPatch(info.version)) {
      void prepareQuiet(info.version).catch((e) => {
        console.error('[update] mini-fix', brief(e))
        if (info.version !== offered) {
          offered = info.version
          notify(info)
        }
      })
      return
    }
    if (info.version === offered) return
    offered = info.version
    notify(info)
  }, () => undefined)
}

/** Betas come out more often than releases: supporters on the beta channel are checked every three hours while the launcher runs. */
export function watchBetas(notify: (info: UpdateInfo) => void): void {
  setInterval(() => {
    const s = getSettings()
    if (s.checkUpdates && s.betaUpdates && isSupporter()) checkOnStartup(notify)
  }, 3 * 3_600_000).unref()
  // mini-fixes are looked for twice a day too, so a launcher that stays open still gets them
  setInterval(() => {
    const s = getSettings()
    if (s.checkUpdates && s.autoPatch === 'on' && !(s.betaUpdates && isSupporter())) checkOnStartup(notify)
  }, 12 * 3_600_000).unref()
}
