import { cleanMyThemes } from '../shared/mythemes'
import { normalizeStyle } from '../shared/style'
import { PACK_SORTS, cleanFolder, normalizeFolders } from '../shared/pack-order'
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { defaultHome, normalizeHome } from '../shared/home-layout'
import { defaultGameDir } from '../shared/platform'
import { brand, brandGameDir } from './brand'
import { HERO_STYLES, type Instance, type Settings } from '../shared/types'
import { DEFAULT_CUSTOM, cleanCustom, isThemeId, setCustomTheme } from '../shared/themes'
import { normalizeFavorites, normalizeRecent } from '../shared/library'

const dataDir = () => app.getPath('userData')

function readJson<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(join(dataDir(), name), 'utf8')) as T
  } catch {
    return fallback
  }
}

export function writeJson(name: string, value: unknown): void {
  mkdirSync(dataDir(), { recursive: true })
  const file = join(dataDir(), name)
  // write-then-rename so a crash never leaves a half-written config
  writeFileSync(file + '.tmp', JSON.stringify(value, null, 2))
  renameSync(file + '.tmp', file)
}

export function readStore<T>(name: string, fallback: T): T {
  return readJson(name, fallback)
}

const defaults = (): Settings => ({
  theme: brand?.theme === 'light' ? 'light' : 'dark',
  transparency: 0.7,
  backdrop: 'auto',
  animations: true,
  season: 'summer',
  // a made launcher starts at the size its author chose; players can still change it
  scale: brand ? { compact: 0.9, normal: 1, large: 1.1 }[brand.look.density] : 1,
  memory: 4096,
  javaPath: '',
  jvmArgs: '',
  perf: '',
  sounds: 'off',
  splash: false,
  autoSeason: false,
  width: 1280,
  height: 720,
  fullscreen: false,
  gameDir: brandGameDir() ?? defaultGameDir(process.platform, app.getPath('appData'), homedir(), process.env),
  autostart: false,
  closeOnLaunch: false,
  checkUpdates: true,
  friendsJoin: '',
  joinPacks: {},
  crashReports: '',
  lastSeenVersion: '',
  downloadsDir: app.getPath('downloads'),
  language: 'ru',
  msClientId: '',
  aiKey: '',
  home: defaultHome(),
  recent: [],
  recentEnabled: true,
  favorites: [],
  packSort: 'recent',
  packFolders: {},
  packFoldersClosed: [],
  windowMax: false,
  windowSize: null,
  sidebarCompact: false,
  supporterCode: '',
  betaUpdates: false,
  heroStyle: 'classic',
  heroImage: '',
  customTheme: DEFAULT_CUSTOM,
  uiStyle: {},
  myThemes: [],
  myTheme: '',
  builderOut: '',
  cape: '',
  worldBackups: true,
  worldBackupEvery: 0,
  fpsOverlay: false,
  friendNotify: true,
  phoneNotify: false,
  discordRpc: true,
  recapSeen: 0
})

let settings: Settings | undefined
export function getSettings(): Settings {
  settings ??= (() => {
    const s = { ...defaults(), ...readJson<Partial<Settings>>('settings.json', {}) }
    if (!isThemeId(s.theme)) s.theme = 'dark' // a theme from a newer/older build that no longer exists
    s.customTheme = cleanCustom(s.customTheme)
    s.uiStyle = normalizeStyle(s.uiStyle)
    s.myThemes = cleanMyThemes(s.myThemes)
    s.myTheme = typeof s.myTheme === 'string' && s.myThemes.some((x) => x.id === s.myTheme) ? s.myTheme : ''
    s.builderOut = typeof s.builderOut === 'string' && s.builderOut.length < 400 ? s.builderOut : ''
    setCustomTheme(s.customTheme)
    s.home = normalizeHome(s.home) // a file from an older version has no layout yet; a damaged one is repaired
    s.recent = normalizeRecent(s.recent)
    s.favorites = normalizeFavorites(s.favorites)
    if (!(PACK_SORTS as readonly string[]).includes(s.packSort)) s.packSort = 'recent'
    s.packFolders = normalizeFolders(s.packFolders)
    s.packFoldersClosed = Array.isArray(s.packFoldersClosed) ? [...new Set(s.packFoldersClosed.map(cleanFolder).filter(Boolean))].slice(0, 100) : []
    s.windowMax = s.windowMax === true
    s.sidebarCompact = s.sidebarCompact === true
    const ws = s.windowSize
    s.windowSize = ws && Number.isFinite(ws.width) && Number.isFinite(ws.height) ? { width: Math.round(ws.width), height: Math.round(ws.height) } : null
    if (!(HERO_STYLES as readonly string[]).includes(s.heroStyle)) s.heroStyle = 'classic'
    return s
  })()
  return settings
}
export function setSettings(patch: Partial<Settings>): Settings {
  settings = { ...getSettings(), ...patch }
  if ('uiStyle' in patch) settings.uiStyle = normalizeStyle(settings.uiStyle)
  if ('myThemes' in patch) settings.myThemes = cleanMyThemes(settings.myThemes)
  if ('customTheme' in patch) setCustomTheme((settings.customTheme = cleanCustom(settings.customTheme)))
  writeJson('settings.json', settings)
  return settings
}

let instances: Instance[] | undefined
export function getInstances(): Instance[] {
  instances ??= readJson<Instance[]>('instances.json', [])
  return instances
}
export function saveInstances(list: Instance[]): void {
  instances = list
  writeJson('instances.json', list)
}
export function getInstance(id: string): Instance {
  const inst = getInstances().find((i) => i.id === id)
  if (!inst) throw new Error('Сборка не найдена')
  return inst
}
export function updateInstance(id: string, patch: Partial<Instance>): Instance {
  const next = { ...getInstance(id), ...patch, id }
  saveInstances(getInstances().map((i) => (i.id === id ? next : i)))
  return next
}

export const gameRoot = () => getSettings().gameDir
export function instanceDir(id: string): string {
  const dir = join(gameRoot(), 'instances', id)
  mkdirSync(dir, { recursive: true })
  return dir
}
export const logsDir = () => {
  const d = join(dataDir(), 'logs')
  if (!existsSync(d)) mkdirSync(d, { recursive: true })
  return d
}

/** Resolve `rel` inside `base` and refuse anything that escapes it (zip-slip, "..", absolute paths). */
export { safeJoin } from './safe-path'
