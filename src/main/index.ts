// first: a launcher made in the builder moves its data folders before any other module reads them
import { brand } from './brand'
import { FOLDERS_MAX, FOLDER_MAX, PACK_SORTS } from '../shared/pack-order'
import { errorText, isNewer } from '../shared/pure'
import dns from 'node:dns'
import { Agent, setGlobalDispatcher } from 'undici'
import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, Menu, nativeImage, nativeTheme, Notification, screen, session, shell, Tray } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { isPublicServer, parseAddress, serverFromLog } from '../shared/servers'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir, release } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BACKDROPS, SUPPORTER_THEMES, THEME_IDS, nativePalette, themeOpen } from '../shared/themes'
import { HERO_STYLES, LOADERS, PERF_PROFILES, SOUND_THEMES, MOD_SORTS, PACK_ICONS, type FriendsView, type JobState, type LaunchState, type Settings } from '../shared/types'
import { autostartEntry, importStartDir, looksLikeJava, xdgConfigHome } from '../shared/platform'
import { HOME_SECTIONS, PRIMARY_ACTIONS, QUICK_ACTIONS, SECONDARY_ACTIONS, normalizeHome } from '../shared/home-layout'
import { FAVORITES_MAX, RECENT_MAX, pushRecent } from '../shared/library'
import { MAX_SHARE_BYTES, SHARE_EXT, decodeShareCode, encodeShareCode, parsePackFile, parseShareInput, serializePack } from '../shared/pack-share'
import * as accounts from './accounts'
import * as ai from './ai'
import { OFFLINE_NAME } from './offline'
import * as instances from './instances'
import * as mc from './minecraft'
import * as curseforge from './curseforge'
import * as mods from './mods'
import * as crash from './crash'
import * as snapshots from './snapshots'
import * as supporter from './supporter'
import { isCape } from '../shared/capes'
import * as siteAccount from './site-account'
import * as cloud from './cloud'
import * as friends from './friends'
import * as chat from './chat'
import * as content from './content'
import * as wardrobe from './wardrobe'
import * as discord from './discord'
import * as market from './market'
import * as hub from './launcher-hub'
import * as invites from './invites'
import * as sessions from './sessions'
import * as remote from './remote'
import { CAPES } from '../shared/capes'
import { FRAMES, NICK_COLORS } from '../shared/look'
import * as screenshots from './screenshots'
import * as worlds from './worlds'
import * as servers from './servers'
import * as brandPlay from './brand-play'
import { recommendMemory } from './perf'
import * as packImage from './pack-image'
import * as hosting from './hosting'
import * as tools from './server-tools'
import * as playit from './playit'
import { CORE_IDS, eventQuestion } from '../shared/hosting'
import * as updater from './updater'
import * as builder from './builder'
import * as stability from './stability'
import * as crashReport from './crash-report'
import { handle, setAllowedOrigin, z } from './ipc'
import { gameRoot, getInstance, getInstances, getSettings, instanceDir, logsDir, readStore, setSettings, updateInstance, writeJson } from './store'

// Minecraft CDN downloads (@xmcl/installer) use undici's default 10s connect timeout; raise it for slow/unstable networks
dns.setDefaultResultOrder('ipv4first')
setGlobalDispatcher(new Agent({ connect: { timeout: 60_000 }, connections: 16 }))

const here = fileURLToPath(new URL('.', import.meta.url))

if (!app.requestSingleInstanceLock()) app.quit()
chat.registerScheme()

let win: BrowserWindow | undefined
let requestCount = 0
let unreadCount = 0
/** the chat open in the window (0: none), so its messages need no notice */
let chatOpen = 0
// after the window closes, background work (a hosted server's log, a download) may still report: drop it
const send = (channel: string, payload: unknown) => {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload)
}

// acrylic / mica exist from Windows 11 22H2 (build 22621); older systems get a solid colour instead
const isMac = process.platform === 'darwin'
const materialSupported = process.platform === 'win32' && Number(release().split('.')[2] ?? 0) >= 22621

// experimental: a truly per-pixel transparent window (start with LAUNCHER_TRANSPARENT=1) for machines where the system backdrop stays flat
const transparentWindow = materialSupported && !!process.env.LAUNCHER_TRANSPARENT

const palette = () => nativePalette(supporter.effectiveTheme(), nativeTheme.shouldUseDarkColors, materialSupported, getSettings().backdrop)

function applyTheme() {
  nativeTheme.themeSource = palette().source
  const p = palette() // read again: with 'system' the colour scheme is only known once the source is set
  // with a backdrop available the window stays see-through for good (a window made opaque can't be made clear later); the page's own colours cover it
  if (!materialSupported) win?.setBackgroundColor(p.bg)
  win?.setBackgroundMaterial?.(p.material)
  console.log(`[theme] ${getSettings().theme} material=${p.material} supported=${materialSupported} build=${release()} transparentWindow=${transparentWindow}`)
  if (!isMac) win?.setTitleBarOverlay?.({ color: '#00000000', symbolColor: p.fg, height: 44 })
}

function createWindow() {
  nativeTheme.themeSource = palette().source
  const first = palette()
  console.log(`[theme] start ${getSettings().theme} material=${first.material} supported=${materialSupported} build=${release()} transparentWindow=${transparentWindow}`)
  // the size the player left the window at, kept inside the screen it opens on
  const saved = getSettings().windowSize
  const area = screen.getPrimaryDisplay().workAreaSize
  win = new BrowserWindow({
    width: saved ? Math.min(Math.max(saved.width, 960), area.width) : 1180,
    height: saved ? Math.min(Math.max(saved.height, 640), area.height) : 760,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: brand?.name ?? 'AppleLauncher',
    // Windows takes the icon from the .exe; on Linux the window needs it explicitly (a .desktop file does not cover every desktop)
    icon: app.isPackaged ? (process.platform === 'linux' ? join(process.resourcesPath, 'icon.png') : undefined) : join(here, '../../build/icon.png'),
    backgroundColor: materialSupported ? '#00000000' : first.bg,
    ...(materialSupported ? { backgroundMaterial: first.material } : {}),
    ...(transparentWindow ? { transparent: true } : {}),
    // macOS: the traffic lights sit in the sidebar's top bar; Windows/Linux: native caption buttons keep Snap Layouts and familiar hit targets
    ...(isMac
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 21 } }
      : { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: '#00000000', symbolColor: first.fg, height: 44 } }),
    webPreferences: {
      preload: join(here, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })
  win.once('ready-to-show', () => {
    if (getSettings().windowMax) win?.maximize()
    win?.show()
  })
  // remember the size and whether it was maximized, for the next start
  win.on('close', () => {
    if (!win || win.isDestroyed()) return
    const max = win.isMaximized() || win.isFullScreen()
    const [width, height] = win.isMaximized() ? [win.getNormalBounds().width, win.getNormalBounds().height] : win.getSize()
    setSettings({ windowMax: max, windowSize: { width, height } })
  })
  // a crashed window counts towards the offer to go back to an earlier version, then comes back
  win.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit' || d.reason === 'killed') return
    stability.crashed('window', `The window stopped: ${d.reason}`, `exit code ${d.exitCode}`)
    if (win && !win.isDestroyed()) win.webContents.reload()
  })
  win.webContents.on('did-finish-load', () => win?.webContents.setZoomFactor(getSettings().scale))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    setAllowedOrigin(devUrl)
    void win.loadURL(devUrl)
  } else {
    setAllowedOrigin('file://')
    void win.loadFile(join(here, '../renderer/index.html'))
  }
}

/* ---------- tray ---------- */

let tray: Tray | undefined
/** what a command from the phone may do; set once the IPC handlers (and the game starter) exist */
let remoteHooks: remote.Hooks | undefined
const runRemote = (c: remote.Command) => {
  if (remoteHooks) void remote.handle(c, remoteHooks)
}
let quitting = false
/** the cape mod shows the chosen supporter cape on the Minecraft player that starts the game; no cape clears it */
function claimCape() {
  const s = getSettings()
  if (!siteAccount.signedIn() || !s.selectedAccount) return
  void siteAccount.api('capes/claim', { uuid: s.selectedAccount, cape: supporter.isSupporter() && isCape(s.cape) ? s.cape : '' }).catch(() => undefined)
}
/** a message from the bot to the account's own Telegram (setting «Уведомления в Telegram»); never gets in the way */
function phoneNotify(kind: 'crash' | 'friend', text: string) {
  if (!getSettings().phoneNotify) return
  void siteAccount.api('notify', { kind, text }).catch(() => undefined)
}
const TRAY_TEXT = {
  ru: { open: 'Открыть AppleLauncher', closeGame: 'Закрыть игру', quitAll: 'Закрыть полностью (игра и лаунчер)', tip: 'AppleLauncher' },
  en: { open: 'Open AppleLauncher', closeGame: 'Close game', quitAll: 'Quit everything (game and launcher)', tip: 'AppleLauncher' }
}

function showWindow() {
  tray?.destroy()
  tray = undefined
  if (!win) return
  win.setSkipTaskbar(false)
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** Hides the launcher window and leaves an icon in the system tray that brings it back. */
function hideToTray() {
  if (!win) return
  if (!tray) {
    const file = app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(here, '../../build/icon.png')
    const icon = nativeImage.createFromPath(file)
    tray = new Tray(icon.isEmpty() ? icon : icon.resize({ width: 32, height: 32 }))
    const x = TRAY_TEXT[getSettings().language] ?? TRAY_TEXT.ru
    tray.setToolTip(brand?.name ?? x.tip)
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: x.open, click: showWindow },
        { type: 'separator' },
        { label: x.closeGame, enabled: true, click: () => void mc.closeGame() },
        { label: x.quitAll, click: () => void quitAll() }
      ])
    )
    tray.on('click', showWindow)
  }
  win.setSkipTaskbar(true)
  win.hide()
}

/** Closes Minecraft (saving the world first) and then the launcher itself. */
async function quitAll() {
  if (quitting) return
  quitting = true
  tray?.destroy()
  tray = undefined
  try {
    await mc.closeGame()
    await mc.cancel() // also stops a download that is still running
  } finally {
    app.quit()
  }
}

/* ---------- state pushed to the renderer ---------- */

let launchState: LaunchState = { phase: 'idle' }
const emitLaunch = (s: LaunchState) => {
  launchState = s
  remote.noteLaunch(s)
  send('launch:state', s)
}
const logLines: string[] = []
const pushLog = (line: string) => {
  logLines.push(line)
  if (logLines.length > 5000) logLines.splice(0, logLines.length - 5000)
  send('log', line)
}
const job = (j: JobState) => send('job', j)

async function withJob<T>(id: string, title: string, fn: (progress: (p: number, detail?: string) => void) => Promise<T>): Promise<T> {
  job({ id, title, progress: 0 })
  try {
    const r = await fn((p, detail) => job({ id, title: detail ?? title, progress: p }))
    job({ id, title, done: true })
    return r
  } catch (e) {
    job({ id, title, done: true, error: errorText(e) })
    throw e
  }
}

/* ---------- IPC ---------- */

const id = z.string().uuid()
const settingsPatch = z
  .object({
    theme: z.enum(THEME_IDS as unknown as [string, ...string[]]),
    customTheme: z.object({ dark: z.boolean(), bg: z.string().regex(/^#[0-9a-fA-F]{6}$/), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/), glow: z.boolean() }),
    uiStyle: z.record(z.string().max(20), z.union([z.string().max(20), z.number()])),
    myThemes: z.array(z.unknown()).max(10),
    myTheme: z.string().max(16),
    transparency: z.number().min(0).max(1),
    backdrop: z.enum(BACKDROPS),
    animations: z.boolean(),
    season: z.enum(['winter', 'autumn', 'spring', 'summer']),
    scale: z.number().min(0.8).max(1.5),
    memory: z.number().int().min(512).max(65536),
    javaPath: z.string().max(1024).refine((p) => !p || (isAbsolute(p) && looksLikeJava(p)), 'Укажите путь к java (на Windows java.exe или javaw.exe)'),
    jvmArgs: z.string().max(4096),
    width: z.number().int().min(320).max(7680),
    height: z.number().int().min(240).max(4320),
    fullscreen: z.boolean(),
    gameDir: z.string().max(1024).refine(isAbsolute, 'Нужен абсолютный путь'),
    autostart: z.boolean(),
    closeOnLaunch: z.boolean(),
    checkUpdates: z.boolean(),
    crashReports: z.enum(['', 'on', 'off']),
    friendsJoin: z.enum(['on', 'off']),
    downloadsDir: z.string().max(1024).refine(isAbsolute, 'Нужен абсолютный путь'),
    language: z.enum(['ru', 'en']),
    msClientId: z.string().max(64).regex(/^[0-9a-fA-F-]*$/, 'Client ID — это GUID из Azure'),
    aiKey: z.string().trim().max(256).regex(/^(sk-or-[\w.-]+)?$/, 'Ключ OpenRouter начинается с sk-or-'),
    home: z
      .object({
        sections: z.array(z.enum(HOME_SECTIONS)).max(20),
        quick: z.array(z.enum(QUICK_ACTIONS)).max(30),
        primary: z.enum(PRIMARY_ACTIONS),
        secondary: z.enum(SECONDARY_ACTIONS)
      })
      .strict(),
    // the window only removes or reorders entries; new launches are recorded here in the main process
    recent: z.array(z.object({ id: z.string().uuid(), at: z.number().int().nonnegative() }).strict()).max(RECENT_MAX),
    recentEnabled: z.boolean(),
    favorites: z.array(z.string().uuid()).max(FAVORITES_MAX),
    packSort: z.enum(PACK_SORTS),
    packFolders: z.record(z.string().uuid(), z.string().trim().min(1).max(FOLDER_MAX)).refine((v) => Object.keys(v).length <= FOLDERS_MAX),
    packFoldersClosed: z.array(z.string().trim().min(1).max(FOLDER_MAX)).max(100),
    sidebarCompact: z.boolean(),
    betaUpdates: z.boolean(),
    heroStyle: z.enum(HERO_STYLES),
    cape: z.enum(['', ...CAPES]),
    perf: z.enum(PERF_PROFILES),
    sounds: z.enum(SOUND_THEMES),
    splash: z.boolean(),
    autoSeason: z.boolean(),
    worldBackups: z.boolean(),
    worldBackupEvery: z.union([z.literal(0), z.literal(10), z.literal(20), z.literal(30), z.literal(60)]),
    fpsOverlay: z.boolean(),
    friendNotify: z.boolean(),
    phoneNotify: z.boolean(),
    discordRpc: z.boolean(),
    recapSeen: z.number().int().min(0).max(3000),
    selectedInstance: z.string().uuid(),
    selectedAccount: z.string().regex(/^[0-9a-f]{32}$/)
  })
  .partial()
  .strict()
const instancePatch = z
  .object({
    name: z.string().trim().min(1).max(64),
    memory: z.number().int().min(0).max(65536),
    javaPath: z.string().max(1024).refine((p) => !p || isAbsolute(p), 'Нужен абсолютный путь'),
    jvmArgs: z.string().max(4096),
    icon: z.enum(PACK_ICONS),
    iconImage: z.union([z.literal(''), z.string().max(400_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/)]),
    iconSource: z.enum(['mod', 'file'])
  })
  .partial()
  .strict()
const newInstance = z.object({
  name: z.string().trim().min(1).max(64),
  minecraft: z.string().regex(/^[\w.\- ]{1,64}$/),
  loader: z.enum(LOADERS as [string, ...string[]]).transform((l) => l as (typeof LOADERS)[number]),
  loaderVersion: z.string().regex(/^[\w.+\-]{1,64}$/).optional(),
  icon: z.enum(PACK_ICONS).optional()
})
const serverInput = z.object({ name: z.string().trim().min(1, 'Введите название сервера').max(40), address: z.string().trim().min(1, 'Введите адрес сервера').max(260) }).strict()
const mcVersion = z.string().regex(/^[\w.\- ]{1,64}$/)
const fileName = z.string().min(1).max(255)
const projectId = z.string().regex(/^[\w-]{1,64}$/)
const modSource = z.enum(['modrinth', 'curseforge']).default('modrinth')
const searchFilters = z.object({ sort: z.enum(MOD_SORTS).optional(), category: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(), env: z.enum(['client', 'server']).optional() }).strict()

type SettingsPatch = z.infer<typeof settingsPatch>
/** choices only supporters can make */
const lockedPatch = (patch: SettingsPatch) =>
  (patch.theme && SUPPORTER_THEMES.has(patch.theme)) || !!patch.customTheme || patch.betaUpdates === true || (patch.heroStyle && patch.heroStyle !== 'classic') || !!patch.cape || !!patch.perf || (patch.sounds && patch.sounds !== 'off') || patch.splash === true || patch.autoSeason === true || patch.fpsOverlay === true
/** settings from the cloud copy go through the same checks as the settings window, one by one */
function cloudSettings(raw: Record<string, unknown>): Partial<Settings> {
  const out: SettingsPatch = {}
  for (const [k, v] of Object.entries(raw)) {
    const r = settingsPatch.safeParse({ [k]: v })
    if (r.success && !(lockedPatch(r.data) && !supporter.isSupporter()) && !(r.data.theme && !themeOpen(r.data.theme))) Object.assign(out, r.data)
  }
  return { ...(out as Partial<Settings>), ...(out.home ? { home: normalizeHome(out.home) } : {}) }
}

function registerIpc() {
  handle('settings:get', [], () => getSettings())
  handle('settings:set', [settingsPatch], (patch) => {
    // supporter-only choices are checked here too, not only in the window
    if (lockedPatch(patch) && !supporter.isSupporter()) throw new Error('Это доступно поддерживающим проект')
    if (patch.theme && !themeOpen(patch.theme)) throw new Error('Эта тема месяца ещё не открылась')
    if (patch.discordRpc === false) discord.game(undefined)
    // the layout is repaired on the way in (duplicates, a missing launch card), so a bad file can never break the home page
    const s = setSettings({ ...(patch as Partial<Settings>), ...('home' in patch ? { home: normalizeHome(patch.home) } : {}) })
    if ('theme' in patch || 'backdrop' in patch || 'customTheme' in patch) applyTheme()
    // the forum profile shows the same cape
    if ('cape' in patch && siteAccount.signedIn()) void siteAccount.setCape(s.cape).catch(() => undefined)
    if ('scale' in patch) win?.webContents.setZoomFactor(s.scale)
    if ('autostart' in patch && app.isPackaged) void setAutostart(s.autostart)
    if ('friendsJoin' in patch) friends.joinSettingChanged()
    // switching the beta channel on looks for a beta right away
    if (patch.betaUpdates === true && app.isPackaged && !brand) updater.checkOnStartup((info) => send('update', info))
    return s
  })

  handle('instances:list', [], () => getInstances())
  handle('instances:create', [newInstance], (input) => {
    const inst = instances.createInstance(input)
    // a new empty Fabric modpack with the cape mod gets Fabric API too (imports bring their own)
    if (instances.hasCapeMod(inst)) void mods.installMod(inst.id, 'P7dR8mSH').catch((e) => console.error('[capes] fabric api', errorText(e)))
    return inst
  })
  handle('instances:update', [id, instancePatch], (i, patch) => updateInstance(i, patch))
  handle('instances:remove', [id, z.boolean()], (i, files) => instances.removeInstance(i, files))
  handle('instances:open', [id], (i) => shell.openPath(instanceDir(getInstance(i).id)))
  handle('instances:size', [id], (i) => instances.instanceSize(getInstance(i).id))
  // a desktop shortcut that starts this build straight away (--play=<id>)
  handle('instances:shortcut', [id], async (i) => {
    const inst = getInstance(i)
    const name = inst.name.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 60) || 'Minecraft'
    const args = `${app.isPackaged ? '' : `"${app.getAppPath()}" `}--play=${inst.id}`
    if (process.platform === 'win32') {
      const file = join(app.getPath('desktop'), `${name}.lnk`)
      if (!shell.writeShortcutLink(file, 'create', { target: process.execPath, args, description: `AppleLauncher: ${inst.name}`, icon: process.execPath, iconIndex: 0 })) throw new Error('Не удалось создать ярлык')
      return file
    }
    if (isMac) {
      // a double-clickable script: opens AppleLauncher (or passes the build to the running one) and closes its Terminal window
      const file = join(app.getPath('desktop'), `${name}.command`)
      const bundle = app.isPackaged ? process.execPath.replace(/\/Contents\/MacOS\/[^/]+$/, '') : ''
      const run = bundle ? `open -a "${bundle}" --args --play=${inst.id}` : `"${process.execPath}" ${args} &`
      await writeFile(file, `#!/bin/sh\n${run}\nosascript -e 'tell application "Terminal" to close front window' >/dev/null 2>&1 &\n`, { mode: 0o755 })
      return file
    }
    const exe = process.env.APPIMAGE || process.execPath
    const file = join(app.getPath('desktop'), `applelauncher-${inst.id}.desktop`)
    await writeFile(file, `[Desktop Entry]\nType=Application\nName=${name}\nComment=AppleLauncher\nExec="${exe}" ${args}\nTerminal=false\n`, { mode: 0o755 })
    return file
  })
  handle('instances:import', [z.enum(['archive', 'prism', 'tlauncher'])], async (kind) => {
    const r = await dialog.showOpenDialog(win!, kind === 'archive'
      ? { filters: [{ name: 'Modrinth, Prism Launcher', extensions: ['mrpack', 'zip'] }], properties: ['openFile'] }
      : { defaultPath: importStartDir(kind, process.platform, app.getPath('appData'), homedir(), process.env), properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return undefined
    const src = r.filePaths[0]
    return withJob('import', 'Импорт сборки', (p) => kind === 'archive' ? instances.importArchive(src, p) : instances.importFolder(src, p))
  })
  handle('instances:installPack', [projectId], (pid) => withJob(`pack:${pid}`, 'Установка сборки', (p) => instances.installModpack(pid, p)))
  handle('instances:export', [id], async (i) => {
    const inst = getInstance(i)
    const r = await dialog.showSaveDialog(win!, { defaultPath: `${inst.name.replace(/[\\/:*?"<>|]/g, '_')}.mrpack`, filters: [{ name: 'Modrinth', extensions: ['mrpack'] }] })
    if (r.canceled || !r.filePath) return false
    await instances.exportMrpack(i, r.filePath)
    shell.showItemInFolder(r.filePath)
    return true
  })

  // share a modpack: a code to paste or an .applepack file; the friend imports it in one step
  // the page itself has no clipboard permission (all web permissions are refused), so the copy happens here
  handle('share:copy', [z.string().max(MAX_SHARE_BYTES * 2)], (text) => {
    clipboard.writeText(text)
    return true
  })
  handle('share:code', [id], (i) => instances.shareExport(getInstance(i).id))
  handle('share:saveFile', [id], async (i) => {
    const inst = getInstance(i)
    const r = await dialog.showSaveDialog(win!, { defaultPath: `${inst.name.replace(/[\\/:*?"<>|]/g, '_')}.${SHARE_EXT}`, filters: [{ name: 'AppleLauncher', extensions: [SHARE_EXT] }] })
    if (r.canceled || !r.filePath) return false
    await instances.exportApplepack(inst.id, r.filePath)
    shell.showItemInFolder(r.filePath)
    return true
  })
  handle('share:importCode', [z.string().max(MAX_SHARE_BYTES * 2)], (text) => {
    const pack = parseShareInput(text) // validated before anything is created
    return withJob('import', 'Импорт сборки', (p) => instances.importShared(pack, p))
  })
  handle('instances:importLink', [z.string().url().max(500)], (link) => withJob('import', 'Импорт сборки', (p) => instances.importLink(link, p)))
  handle('share:importFile', [], async () => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'AppleLauncher', extensions: [SHARE_EXT] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return undefined
    const pack = await instances.readApplepack(r.filePaths[0])
    return withJob('import', 'Импорт сборки', (p) => instances.importShared(pack, p))
  })

  handle('versions:minecraft', [], () => mc.listMinecraft())
  handle('versions:loaders', [z.enum(LOADERS as [string, ...string[]]), mcVersion], (l, v) => mc.listLoaderVersions(l as (typeof LOADERS)[number], v))
  handle('versions:installed', [], () => mc.listInstalled())
  handle('versions:remove', [mcVersion], (v) => mc.removeVersion(v))

  /** the profile the game was started with, while it runs */
  let playingId: string | undefined
  // opening a single-player world to friends: the e4mc mod gives it an internet address, which the game log then shows
  const E4MC = 'qANg5Jrr' // modrinth project of e4mc
  const hasE4mc = async (i: string) => (await mods.listMods(i)).some((m) => m.enabled && (m.projectId === E4MC || /^e4mc/i.test(m.file)))
  handle('world:status', [], async () => {
    const i = playingId
    if (!i) return { running: null }
    const inst = getInstance(i)
    return { running: i, name: inst.name, vanilla: inst.loader === 'vanilla', ready: inst.loader !== 'vanilla' && (await hasE4mc(i)) }
  })
  /** puts e4mc (and what it needs) into a profile; true when it was not there yet, so a running game must be restarted */
  handle('world:prepare', [id], async (i) => {
    if (await hasE4mc(i)) return false
    await mods.installMod(i, E4MC)
    return true
  })
  type Target = { ip: string; port?: number; name: string; address: string }
  /** starts a profile, optionally joining a server right away; runs in the background, progress arrives through launch:state */
  const startGame = (i: string, server?: Target, onPlayed?: () => void) => {
    const inst = getInstance(i)
    claimCape()
    // the server the game is on, for friends: known now when launched to a server, otherwise read from the game log
    const log = (line: string) => {
      pushLog(line)
      remote.noteLog(line)
      const found = serverFromLog(line)
      if (found !== undefined) {
        friends.setServer(found)
        sessions.noteServer(found)
        if (getSettings().discordRpc) discord.server(found)
      }
    }
    void mc.start(
      i,
      emitLaunch,
      log,
      {
        started: () => {
          playingId = i
          onPlayed?.()
          friends.setPlaying(`${inst.name} · ${inst.minecraft}`, { server: server?.address })
          if (getSettings().discordRpc) discord.game({ pack: inst.name, minecraft: inst.minecraft, loader: inst.loader, server: server?.address, since: Date.now() })
          // the pack's share code for friends who want to join; a pack too big to send is left out
          void instances.sharedPackOf(i).then(({ pack }) => {
            const code = encodeShareCode(pack)
            if (code.length <= 290_000) friends.setPack(code)
          }, () => undefined)
          cloud.autoSave()
          // a successful launch moves the profile to the front of "Recent" (one card per profile)
          if (getSettings().recentEnabled) setSettings({ recent: pushRecent(getSettings().recent, i, Date.now()) })
          if (getSettings().closeOnLaunch) hideToTray()
        },
        exited: (crashed) => {
          if (crashed) phoneNotify('crash', `Игра в сборке «${getInstance(i).name}» вылетела. Откройте лаунчер: он подскажет, что случилось.`)
          playingId = undefined
          friends.setPlaying(undefined)
          discord.game(undefined)
          if (!quitting && (!win?.isVisible() || tray)) showWindow()
        }
      },
      server
    )
  }
  remoteHooks = { show: showWindow, launch: (i) => startGame(i), close: () => mc.closeGame(), playing: () => playingId }
  // playing from the phone: the helper on this PC and the phone's request to set it up
  handle('remote:info', [], () => remote.info())
  handle('remote:enable', [], () => remote.enable())
  handle('remote:disable', [], () => remote.disable())
  handle('remote:decline', [], () => remote.decline())
  handle('launch:start', [id, id.optional()], (i, serverId) => {
    // a bad server id fails here, before anything starts
    const server = serverId ? servers.joinTarget(serverId) : undefined
    startGame(i, server, serverId ? () => servers.markPlayed(serverId, i) : undefined)
  })
  // join a friend: their pack (installed once, then reused) and their server, with one button
  // chats with friends and groups
  const chatId = z.number().int().positive()
  const userIds = z.array(z.number().int().positive()).max(60)
  handle('chat:list', [], () => chat.list())
  handle('chat:open', [chatId], (f) => chat.open(f))
  handle('chat:group', [z.string().trim().min(1, 'Назовите группу').max(60), userIds], (t, m) => chat.group(t, m))
  handle('chat:edit', [chatId, z.object({ title: z.string().trim().min(1).max(60).optional(), add: userIds.optional(), remove: userIds.optional() })], (c, change) => chat.edit(c, change))
  handle('chat:leave', [chatId], (c) => chat.leave(c))
  handle('chat:messages', [chatId, z.number().int().min(0).optional(), z.number().int().min(0).optional()], (c, ver, before) => {
    chatOpen = c
    return chat.messages(c, ver, before)
  })
  handle('chat:closed', [], () => {
    chatOpen = 0
  })
  handle('chat:send', [chatId, z.string().trim().min(1, 'Напишите сообщение').max(2000), chatId.optional()], (c, text, reply) => chat.send(c, text, reply))
  handle('chat:editMsg', [chatId, chatId, z.string().trim().min(1, 'Напишите сообщение').max(2000)], (c, m, text) => chat.editMsg(c, m, text))
  handle('chat:pin', [chatId, z.number().int().min(0)], (c, m) => chat.pin(c, m))
  handle('chat:poll', [chatId, z.string().trim().min(1, 'Напишите вопрос').max(200), z.array(z.string().max(100)).min(2).max(10), z.boolean()], (c, q, o, m) => chat.poll(c, q, o, m))
  handle('chat:ask', [chatId], (c) => chat.ask(c))
  handle('chat:vote', [chatId, z.array(z.number().int().min(0).max(9)).max(10)], (m, o) => chat.vote(m, o))
  handle('chat:delete', [chatId], (m) => chat.remove(m))
  handle(
    'chat:upload',
    [
      z.object({ chat: chatId, kind: z.enum(['image', 'video', 'audio', 'voice', 'round', 'file']), name: z.string().min(1).max(200), mime: z.string().max(120), dur: z.number().min(0).max(3600).optional(), w: z.number().min(0).max(10000).optional(), h: z.number().min(0).max(10000).optional(), text: z.string().max(1000).optional() }),
      z.instanceof(Uint8Array)
    ],
    (info, bytes) => chat.upload(info, bytes)
  )
  handle('chat:save', [chatId, z.string().max(200)], (m, name) => chat.saveAs(win, m, name))
  // "everyone join": the pack the player is in now and the server they are on, sent to a chat
  handle('chat:invite', [chatId], async (c) => {
    const i = playingId
    if (!i) throw new Error('Сначала запустите игру и зайдите на сервер')
    const address = friends.playingServer()
    if (!address || !isPublicServer(address)) throw new Error('Зайдите на сервер: позвать можно в игру на сервере или в мир, открытый через e4mc')
    const { pack } = await instances.sharedPackOf(i)
    return chat.invite(c, serializePack(pack), address)
  })
  handle('chat:joinInvite', [chatId, z.string().max(300), z.string().max(40)], (m, server, nick) =>
    withJob('join', `Подключение к ${nick || 'другу'}`, async (p) => {
      if (launchState.phase !== 'idle' && launchState.phase !== 'error') throw new Error('Игра уже запущена или запускается')
      const msgs = { server: server.trim() }
      const t = parseAddress(msgs.server)
      if (!t || !isPublicServer(msgs.server)) throw new Error('Неверный адрес сервера в приглашении')
      const text = await chat.inviteText(m)
      const pack = parsePackFile(text)
      const key = createHash('sha256').update(text).digest('hex').slice(0, 24)
      const known = getSettings().joinPacks[key]
      let instId = known && getInstances().some((x) => x.id === known) ? known : ''
      if (!instId) {
        const r = await instances.importShared({ ...pack, name: `${pack.name} (${nick || 'друг'})`.slice(0, 64) }, p)
        instId = r.instance.id
        const ids = new Set(getInstances().map((x) => x.id))
        setSettings({ joinPacks: { ...Object.fromEntries(Object.entries(getSettings().joinPacks).filter(([, v]) => ids.has(v))), [key]: instId } })
      }
      startGame(instId, { ...(t.explicit ? { ip: t.host, port: t.port } : { ip: t.host }), name: nick ? `Сервер ${nick}` : 'Сервер друга', address: msgs.server })
      return { instanceId: instId }
    })
  )
  handle('friends:join', [z.number().int().positive(), z.string().max(40)], (f, nick) =>
    withJob('join', `Подключение к ${nick || 'другу'}`, async (p) => {
      if (launchState.phase !== 'idle' && launchState.phase !== 'error') throw new Error('Игра уже запущена или запускается')
      const info = await friends.joinInfo(f)
      const t = parseAddress(info.server)
      if (!t || !isPublicServer(info.server)) throw new Error('Неверный адрес сервера друга')
      if (!info.pack) throw new Error('Друг не поделился сборкой: попросите его перезапустить игру')
      const pack = decodeShareCode(info.pack)
      const key = createHash('sha256').update(info.pack).digest('hex').slice(0, 24)
      const known = getSettings().joinPacks[key]
      let instId = known && getInstances().some((x) => x.id === known) ? known : ''
      if (!instId) {
        const r = await instances.importShared({ ...pack, name: `${pack.name} (${nick || 'друг'})`.slice(0, 64) }, p)
        instId = r.instance.id
        // only packs that still exist are remembered, so the map never grows past the profiles
        const ids = new Set(getInstances().map((x) => x.id))
        setSettings({ joinPacks: { ...Object.fromEntries(Object.entries(getSettings().joinPacks).filter(([, v]) => ids.has(v))), [key]: instId } })
      }
      startGame(instId, { ...(t.explicit ? { ip: t.host, port: t.port } : { ip: t.host }), name: nick ? `Сервер ${nick}` : 'Сервер друга', address: info.server })
      return { instanceId: instId }
    })
  )
  // 2.1: a server invite link: the server, its pack (or game version) and the game, in one click
  const inviteCode = z.string().regex(/^[a-z0-9]{6,10}$/)
  handle('invites:info', [inviteCode], (c) => invites.info(c))
  handle('invites:mine', [], () => invites.mine())
  handle('invites:remove', [inviteCode], (c) => invites.remove(c))
  handle('invites:create', [z.object({ name: z.string().trim().min(2).max(40), address: z.string().trim().min(3).max(90), pack: z.number().int().positive().max(1e9).optional(), minecraft: z.string().max(20).optional(), about: z.string().max(300).optional() }).strict()], async (input) => {
    if (!isPublicServer(input.address)) throw new Error('Пригласить можно только на сервер с адресом в интернете')
    const r = await invites.create(input)
    return { code: r.code, link: invites.link(r.code) }
  })
  handle('invites:join', [inviteCode], (c) =>
    withJob('join', 'Подключение к серверу', async (p) => {
      if (launchState.phase !== 'idle' && launchState.phase !== 'error') throw new Error('Игра уже запущена или запускается')
      const info = await invites.info(c, false)
      const t = parseAddress(info.address)
      if (!t || !isPublicServer(info.address)) throw new Error('Неверный адрес сервера в приглашении')
      let instId = ''
      if (info.pack) {
        // the pack from the marketplace: the one installed before, or a fresh install
        instId = getInstances().find((x) => x.market?.id === info.pack!.id)?.id ?? (await market.install(info.pack.id, p)).instance.id
      } else if (info.minecraft) {
        instId = getInstances().find((x) => x.loader === 'vanilla' && x.minecraft === info.minecraft)?.id ??
          instances.createInstance({ name: `${info.name}`.slice(0, 64), minecraft: info.minecraft, loader: 'vanilla', icon: 'block' }).id
      } else {
        instId = getSettings().selectedInstance || getInstances()[0]?.id || ''
        if (!instId) throw new Error('Создайте сборку, чтобы зайти на сервер')
      }
      if (!servers.listServers().some((x) => x.address.toLowerCase() === info.address.toLowerCase())) {
        try {
          servers.addServer({ name: info.name, address: info.address })
        } catch {
          /* the list is full: playing still works */
        }
      }
      startGame(instId, { ...(t.explicit ? { ip: t.host, port: t.port } : { ip: t.host }), name: info.name, address: info.address })
      return { instanceId: instId }
    })
  )
  // answer at once; stopping the download or the game keeps going in the background
  handle('launch:cancel', [], () => {
    void mc.cancel().catch(() => undefined)
  })
  handle('launch:close', [], () => mc.closeGame())
  handle('app:hideToTray', [], () => hideToTray())
  handle('app:quitAll', [], () => quitAll())
  handle('launch:verify', [id], (i) =>
    mc.verify(i, emitLaunch).catch((e: unknown) => {
      pushLog(`[AppleLauncher] ${errorText(e)}`)
      emitLaunch({ phase: 'error', instanceId: i, error: errorText(e) })
      throw e
    })
  )
  handle('launch:state', [], () => launchState)
  handle('launch:logs', [], () => logLines)

  handle('servers:list', [], () => servers.listServers())
  handle('servers:add', [serverInput], (input) => servers.addServer(input))
  handle('servers:update', [id, serverInput.partial()], (i, patch) => servers.updateServer(i, patch))
  handle('servers:remove', [id], (i) => servers.removeServer(i))
  // never throws: an unreachable server is an answer, not an error
  handle('instances:iconFromFile', [], () => packImage.fromFile(win ?? null))
  handle('instances:iconFromMod', [id, z.string().max(200).optional()], (i, skip) => packImage.fromMod(getInstance(i).id, skip))
  handle('instances:recommendMemory', [id], (i) => recommendMemory(getInstance(i).id))
  handle('servers:status', [id], (i) => servers.ping(servers.getServer(i).address))
  // hosting: does the public address answer from the internet (the check goes out through the tunnel and back)
  handle('hosting:reach', [z.string().min(3).max(255)], (a) => servers.ping(a))

  // the server builder: Minecraft servers that run on this computer
  const core = z.enum(CORE_IDS)
  const mcVer = z.string().regex(/^[\w.\-]{1,32}$/)
  const addonKind = z.enum(['mods', 'plugins'])
  const addonFile = z.string().regex(/^[^\\/:*?"<>|]{1,200}\.jar(\.disabled)?$/)
  const port = z.number().int().min(1024).max(65535)
  const memory = z.number().int().min(512).max(131072)
  hosting.bind({ log: (i, line) => send('hosting:log', { id: i, line }), status: (s) => send('hosting:status', s) })
  tools.init({
    notify: (e) => {
      if (!Notification.isSupported()) return
      const n = new Notification({ title: `Через 10 минут: ${e.title}`, body: 'Нажмите, чтобы открыть приглашение и зайти', icon: nativeImage.createFromPath(app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(here, '../../build/icon.png')) })
      n.on('click', () => {
        showWindow()
        send('nav', 'friends')
        send('chat:openChat', e.chat)
      })
      n.show()
    }
  })
  handle('hosting:list', [], () => hosting.list())
  handle('hosting:statuses', [], () => hosting.statuses())
  handle('hosting:info', [], () => hosting.info())
  handle('hosting:versions', [core], (c) => hosting.coreVersions(c))
  handle('hosting:builds', [core, mcVer], (c, v) => hosting.coreBuilds(c, v))
  handle(
    'hosting:create',
    [z.object({ name: z.string().trim().min(1).max(60), core, minecraft: mcVer, build: z.string().max(64).regex(/^[\w.\-+]*$/).optional(), memory, port, motd: z.string().max(120).optional(), maxPlayers: z.number().int().min(1).max(1000).optional(), starter: z.array(z.string().regex(/^[\w-]{1,64}$/)).max(12).optional(), eula: z.literal(true) })],
    ({ eula: _eula, ...input }) => withJob('hosting:create', 'Создание сервера', (p) => hosting.create(input, (v, d) => p(v ?? 0, d)))
  )
  handle('hosting:start', [id], (i) => hosting.start(i))
  handle('hosting:stop', [id], (i) => hosting.stop(i))
  handle('hosting:restart', [id], (i) => hosting.restart(i))
  handle('hosting:command', [id, z.string().trim().min(1).max(500)], (i, c) => hosting.command(i, c))
  handle('hosting:log', [id], (i) => hosting.log(i))
  // 1.7 server tools
  const ruleId = z.enum(['keepInventory', 'daylight', 'weather', 'griefing', 'fire', 'fallDamage', 'coords', 'phantoms', 'instantRespawn', 'pvp', 'sleep'])
  const listKind = z.enum(['ops', 'whitelist', 'bans'])
  const nick = z.string().regex(/^[A-Za-z0-9_]{3,16}$/)
  handle('server:rules', [id], (i) => tools.rules(hosting.get(i).id))
  handle('server:setRule', [id, ruleId, z.union([z.boolean(), z.number().int().min(0).max(100)])], (i, r, v) => tools.setRule(hosting.get(i).id, r, v))
  handle('server:time', [id, z.enum(['morning', 'day', 'evening', 'night'])], (i, t) => tools.setTime(hosting.get(i).id, t))
  handle('server:weather', [id, z.enum(['clear', 'rain', 'thunder'])], (i, w) => tools.setWeather(hosting.get(i).id, w))
  handle('server:lists', [id], (i) => tools.lists(hosting.get(i).id))
  handle('server:listAdd', [id, listKind, nick], (i, k, n) => tools.listAdd(hosting.get(i).id, k, n))
  handle('server:listRemove', [id, listKind, nick], (i, k, n) => tools.listRemove(hosting.get(i).id, k, n))
  handle('server:whitelist', [id, z.boolean()], (i, on) => tools.setWhitelist(hosting.get(i).id, on))
  const hhmm = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/)
  handle('server:schedule', [id, z.object({
    backup: z.object({ on: z.boolean(), hours: z.number().int().min(1).max(168), keep: z.number().int().min(1).max(50) }).optional(),
    start: z.object({ on: z.boolean(), days: z.array(z.number().int().min(0).max(6)).max(7), time: hhmm }).optional(),
    stop: z.object({ on: z.boolean(), time: hhmm }).optional(),
    restart: z.object({ on: z.boolean(), time: hhmm }).optional(),
    idle: z.object({ on: z.boolean(), minutes: z.number().int().min(5).max(1440) }).optional()
  })], (i, sc) => tools.setSchedule(hosting.get(i).id, sc))
  const srvWorld = z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}$/u, 'Неверное имя мира')
  handle('server:worlds', [id], (i) => tools.worlds(hosting.get(i).id))
  handle('server:useWorld', [id, srvWorld], (i, w) => tools.useWorld(hosting.get(i).id, w))
  handle('server:newWorld', [id, z.object({ name: srvWorld, seed: z.string().max(64), type: z.enum(['normal', 'flat', 'large_biomes']) })], (i, p) => tools.newWorld(hosting.get(i).id, p))
  handle('server:removeWorld', [id, srvWorld], (i, w) => tools.removeWorld(hosting.get(i).id, w))
  handle('server:exportWorld', [id, srvWorld], (i, w) => tools.exportWorld(win ?? null, hosting.get(i).id, w))
  handle('server:importWorld', [id, z.string().max(1000).optional()], (i, path) => withJob('server:world', 'Загрузка мира', () => tools.importWorld(win ?? null, hosting.get(i).id, path)))
  handle('server:singleWorlds', [], () => tools.singleplayerWorlds())
  handle('server:importSingle', [id, id, z.string().min(1).max(128).regex(/^[^\\/:*?"<>|]+$/)], (i, inst, w) => withJob('server:world', 'Загрузка мира', () => tools.importSingle(hosting.get(i).id, inst, w)))
  handle('server:load', [id], (i) => tools.loadHistory(hosting.get(i).id))
  handle('server:playtime', [id], (i) => hosting.get(i).playtime ?? {})
  const eventKey = z.string().regex(/^[\w-]{1,40}$/)
  handle('server:remember', [z.object({ key: eventKey, chat: chatId, title: z.string().max(200), at: z.number().int() })], (e) => tools.remember(e))
  handle('server:forget', [eventKey], (k) => tools.forget(k))
  handle('server:event', [id, z.array(chatId).min(1).max(20), z.string().trim().min(1, 'Назовите игру').max(80), z.number().int(), z.boolean()], async (i, chats, title, at, autostart) => {
    if (at < Date.now() + 60_000) throw new Error('Выберите время в будущем')
    const s = hosting.get(i)
    let address = s.playit ? s.address : undefined
    if (s.playit && hosting.status(i).state !== 'stopped') address = await hosting.openToInternet(i)
    const pack = address && isPublicServer(address) ? serializePack((await hosting.clientPack(i)).pack) : undefined
    for (const c of chats) {
      const m = await chat.poll(c, eventQuestion({ title, at }), ['Приду', 'Не смогу'], false)
      if (pack && address) await chat.invite(c, pack, address)
      tools.remember({ key: `own-${m.id}`, chat: c, title, at, serverId: s.id, autostart })
    }
    return { invite: !!pack }
  })
  handle('hosting:update', [id, z.object({ name: z.string().trim().min(1).max(60), memory, port }).partial()], (i, p) => hosting.update(i, p))
  handle('hosting:properties', [id], (i) => hosting.properties(i))
  handle('hosting:setProperties', [id, z.record(z.string().regex(/^[a-z0-9.\-]{1,64}$/), z.string().max(500))], (i, p) => hosting.setProperties(i, p))
  handle('hosting:remove', [id], (i) => hosting.remove(i))
  handle('hosting:open', [id], (i) => shell.openPath(hosting.serverDir(hosting.get(i).id)))
  handle('hosting:searchAddons', [id, addonKind, z.string().max(200), z.number().int().min(0).max(10000), z.string().max(40).optional()], (i, k, q, o, c) => hosting.searchAddons(i, k, q, o, c))
  handle('hosting:installAddon', [id, addonKind, projectId], (i, k, p) => withJob(`hosting:addon:${p}`, 'Установка', () => hosting.installAddon(i, p, k)))
  handle('hosting:addons', [id], (i) => hosting.listAddons(i))
  handle('hosting:toggleAddon', [id, addonKind, addonFile], (i, k, f) => hosting.toggleAddon(i, k, f))
  handle('hosting:removeAddon', [id, addonKind, addonFile], (i, k, f) => hosting.removeAddon(i, k, f))
  handle('hosting:backups', [id], (i) => hosting.backups(i))
  handle('hosting:backup', [id], (i) => withJob(`hosting:backup:${i}`, 'Бэкап сервера', () => hosting.backup(i)))
  handle('hosting:restore', [id, z.string().regex(/^\d{13}\.zip$/)], (i, b) => hosting.restoreBackup(i, b))
  handle('hosting:removeBackup', [id, z.string().regex(/^\d{13}\.zip$/)], (i, b) => hosting.removeBackup(i, b))
  // Playit: the public address of a hosted server
  handle('hosting:playitStatus', [], () => ({ linked: playit.linked(), running: playit.agentRunning() }))
  handle('hosting:playitLink', [], () => withJob('playit:link', 'Привязка Playit', async () => playit.link()))
  handle('hosting:playitCancel', [], () => playit.cancelLink())
  handle('hosting:playitUnlink', [], async () => {
    for (const s of hosting.list()) if (s.playit) await hosting.setPlayit(s.id, false)
    await playit.unlink()
  })
  handle('hosting:setPlayit', [id, z.boolean()], (i, on) => withJob(`hosting:playit:${i}`, 'Доступ через интернет', () => hosting.setPlayit(i, on)))
  // "play on this server": the matching client pack (made once per pack contents), then the game joins it
  handle('hosting:play', [id], (i) =>
    withJob('join', 'Сборка под сервер', async (p) => {
      if (launchState.phase !== 'idle' && launchState.phase !== 'error') throw new Error('Игра уже запущена или запускается')
      const s = hosting.get(i)
      const { pack, skipped } = await hosting.clientPack(i)
      const key = 'host:' + createHash('sha256').update(serializePack(pack)).digest('hex').slice(0, 24)
      const known = getSettings().joinPacks[key]
      let instId = known && getInstances().some((x) => x.id === known) ? known : ''
      if (!instId) {
        const r = await instances.importShared({ ...pack, name: `${pack.name} (сервер)`.slice(0, 64) }, p)
        instId = r.instance.id
        const ids = new Set(getInstances().map((x) => x.id))
        setSettings({ joinPacks: { ...Object.fromEntries(Object.entries(getSettings().joinPacks).filter(([, v]) => ids.has(v))), [key]: instId } })
      }
      if (hosting.status(i).state === 'stopped') await hosting.start(i)
      startGame(instId, { ip: '127.0.0.1', port: s.port, name: s.name, address: `127.0.0.1:${s.port}` })
      return { instanceId: instId, skipped }
    })
  )
  // "send to a friend": the same pack and the server's Playit address, as an invite card in a chat
  handle('hosting:send', [id, chatId], async (i, c) => {
    const s = hosting.get(i)
    let address = s.playit ? s.address : undefined
    if (s.playit && hosting.status(i).state !== 'stopped') address = await hosting.openToInternet(i)
    if (!address || !isPublicServer(address)) throw new Error('Включите «Доступ через интернет»: локальный адрес друг из другой сети не откроет')
    const { pack } = await hosting.clientPack(i)
    return chat.invite(c, serializePack(pack), address)
  })

  handle('screenshots:list', [z.number().int().min(1).max(12)], (n) => screenshots.listScreenshots(n))
  handle('screenshots:open', [id, fileName], (i, f) => shell.openPath(screenshots.screenshotPath(i, f)))
  handle('screenshots:folder', [id], async (i) => shell.openPath(await screenshots.screenshotsDir(i)))
  const world = z.string().min(1).max(128).regex(/^[^\\/:*?"<>|]+$/).refine((w) => w !== '.' && w !== '..', 'Неверное имя мира')
  const backupId = z.string().regex(/^\d{13}-(auto|manual|restore)\.zip$/)
  handle('worlds:list', [id], (i) => worlds.listWorlds(i))
  handle('worlds:backup', [id, world], (i, w) => worlds.backupNow(i, w))
  handle('worlds:restore', [id, world, backupId], (i, w, b) => {
    if (mc.isRunning()) throw new Error('Закройте игру, прежде чем возвращать мир')
    return worlds.restore(i, w, b)
  })
  handle('worlds:remove', [id, world, backupId], (i, w, b) => worlds.removeBackup(i, w, b))
  const cloudId = z.string().uuid()
  handle('worlds:cloudList', [], () => worlds.cloudList())
  handle('worlds:cloudUpload', [id, world], (i, w) => withJob('cloud-world', `Мир «${w}» в облако`, () => worlds.cloudUpload(i, w)))
  handle('worlds:cloudRestore', [id, cloudId, z.string().min(1).max(80)], (i, c, w) => {
    if (mc.isRunning()) throw new Error('Закройте игру, прежде чем возвращать мир')
    return withJob('cloud-world', `Мир «${w}» из облака`, () => worlds.cloudRestore(i, c, w))
  })
  handle('worlds:cloudRemove', [cloudId], (c) => worlds.cloudRemove(c))
  handle('gallery:list', [], () => screenshots.gallery())
  handle('gallery:thumb', [id, fileName], (i, f) => screenshots.thumb(i, f))
  handle('gallery:full', [id, fileName], (i, f) => screenshots.full(i, f))
  handle('gallery:copy', [id, fileName], (i, f) => screenshots.copyImage(i, f))
  handle('gallery:toChat', [id, fileName, z.number().int().positive().max(1e12), z.string().max(1000)], (i, f, c, text) => screenshots.sendToChat(i, f, c, text))
  handle('gallery:tags', [id, fileName, z.array(z.string().max(40)).max(20)], (i, f, t) => screenshots.setTags(i, f, t))
  handle('gallery:remove', [id, fileName], (i, f) => screenshots.remove(i, f))
  handle('gallery:telegram', [id, fileName, z.string().max(900)], (i, f, c) => screenshots.sendToTelegram(i, f, c))

  handle('accounts:list', [], () => accounts.listAccounts())
  handle('accounts:login', [], () => accounts.login())
  handle('accounts:cancelLogin', [], () => accounts.cancelLogin())
  handle('accounts:copyLoginLink', [], () => accounts.copyLoginLink())
  handle('accounts:openLoginLink', [], () => accounts.reopenLoginLink())
  handle('accounts:addOffline', [z.string().regex(OFFLINE_NAME)], (n) => accounts.addOffline(n))
  handle('accounts:logout', [z.string()], (a) => accounts.logout(a))
  handle('accounts:skin', [z.string()], (a) => accounts.skinDataUrl(a))
  handle('accounts:uploadSkin', [z.string(), z.enum(['classic', 'slim'])], async (a, variant) => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'PNG', extensions: ['png'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return false
    await accounts.uploadSkin(a, r.filePaths[0], variant)
    return true
  })
  handle('accounts:resetSkin', [z.string()], (a) => accounts.resetSkin(a))
  // the skin wardrobe: skins kept on this computer, worn with one click
  const skinId = z.string().regex(/^[\w-]{1,40}$/)
  const variant = z.enum(['classic', 'slim'])
  handle('wardrobe:list', [], () => wardrobe.list())
  handle('wardrobe:addFile', [variant], async (v) => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'PNG', extensions: ['png'] }], properties: ['openFile', 'multiSelections'] })
    if (r.canceled) return []
    const out = []
    for (const f of r.filePaths.slice(0, 20)) out.push(await wardrobe.addFile(f, v))
    return out
  })
  handle('wardrobe:addCurrent', [z.string(), variant], (a, v) => wardrobe.addCurrent(a, v))
  handle('wardrobe:update', [skinId, z.object({ name: z.string().trim().min(1).max(40).optional(), variant: variant.optional() }).strict()], (i, p) => wardrobe.update(i, p))
  handle('wardrobe:remove', [skinId], (i) => wardrobe.remove(i))
  handle('wardrobe:wear', [z.string(), skinId], (a, i) => wardrobe.wear(a, i))

  // pack check before launch and "speed up the pack"
  handle('mods:check', [id], (i) => mods.checkPack(i))
  handle('mods:boostPlan', [id], (i) => mods.boostPlan(i))
  handle('mods:installCheck', [id, projectId], (i, p) => mods.installCheck(i, p))
  handle('mods:boost', [id, z.array(projectId).max(10)], (i, ids) => withJob(`boost:${i}`, 'Ускорение сборки', (p) => mods.applyBoost(i, ids, p)))

  // resource packs, shaders and datapacks from Modrinth
  const contentKind = z.enum(['resourcepack', 'shader', 'datapack'])
  const worldName = z.string().min(1).max(128).regex(/^[^\\/:*?"<>|]+$/).refine((w) => w !== '.' && w !== '..', 'Неверное имя мира')
  handle('content:worlds', [id], (i) => content.worlds(i))
  handle('content:search', [contentKind, z.string().max(200), id, z.number().int().min(0).max(10000)], (k, q, i, o) => content.search(k, q, i, o))
  handle('content:list', [contentKind, id, worldName.optional()], (k, i, w) => content.list(k, i, w))
  handle('content:install', [contentKind, id, projectId, worldName.optional()], (k, i, p, w) => withJob(`content:${p}`, 'Установка', () => content.install(k, i, p, w)))
  handle('content:remove', [contentKind, id, fileName, worldName.optional()], (k, i, f, w) => content.remove(k, i, f, w))
  handle('content:folder', [contentKind, id, worldName.optional()], async (k, i, w) => shell.openPath(await content.openFolder(k, i, w)))

  // play sessions (supporters see memory graphs) and the year recap
  handle('sessions:list', [], () => sessions.sessions())
  handle('app:saveImage', [z.string().max(12_000_000).regex(/^data:image\/png;base64,/), z.string().max(80)], async (data, name) => {
    const r = await dialog.showSaveDialog(win!, { defaultPath: `${name.replace(/[\\/:*?"<>|]/g, '_')}.png`, filters: [{ name: 'PNG', extensions: ['png'] }] })
    if (r.canceled || !r.filePath) return false
    await writeFile(r.filePath, Buffer.from(data.split(',')[1], 'base64'))
    return true
  })
  handle('app:copyImage', [z.string().max(12_000_000).regex(/^data:image\/png;base64,/)], (data) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(data.split(',')[1], 'base64')], { type: 'image/png' }) })]))
  handle('discord:available', [], () => discord.available())

  // the players' marketplace of packs
  const marketId = z.number().int().positive().max(1e9)
  handle('market:browse', [z.object({ q: z.string().max(60).optional(), sort: z.enum(['popular', 'likes', 'new', 'updated']).optional(), loader: z.string().max(20).optional(), mc: z.string().max(20).optional(), tag: z.string().max(30).optional(), page: z.number().int().min(1).max(500).optional() }).strict()], (q) => market.browse(q))
  handle('market:item', [marketId], (i) => market.item(i))
  handle('market:mine', [], () => market.mine())
  handle('market:like', [marketId, z.boolean()], (i, on) => market.like(i, on))
  handle('market:remove', [marketId], (i) => market.remove(i))
  handle('market:install', [marketId], (i) => withJob(`market:${i}`, 'Установка сборки', (p) => market.install(i, p)))
  handle('market:updates', [], () => market.updates())
  handle('market:update', [id], (i) => withJob(`market:update:${i}`, 'Обновление сборки', (p) => market.update(i, p)))
  handle('market:publish', [id, z.object({ id: marketId.optional(), title: z.string().trim().min(3, 'Название — от 3 символов').max(60), about: z.string().max(2000), tags: z.array(z.string().max(30)).max(5), unlisted: z.boolean() }).strict()], (i, input) => market.publish(i, input))

  handle('mods:list', [id], (i) => mods.listMods(i))
  handle('mods:toggle', [id, fileName], async (i, f) => (await brandPlay.guardRequired(i, f), mods.toggleMod(i, f)))
  handle('mods:remove', [id, fileName], async (i, f) => (await brandPlay.guardRequired(i, f), mods.removeMod(i, f)))
  handle('mods:removeMany', [id, z.array(fileName).min(1).max(500)], async (i, files) => {
    // several at once: a snapshot first, so a crash afterwards can be undone in one click
    await snapshots.createSnapshot(i, 'update', `Перед удалением модов (${files.length})`)
    for (const f of files) await mods.removeMod(i, f)
  })
  handle('mods:search', [z.string().max(200), id.optional(), z.enum(['mod', 'modpack']), z.number().int().min(0).max(10000), z.boolean(), modSource, searchFilters.optional()], (q, i, t, o, c, s, f) => mods.search(q, i, t, o, c, s, f))
  handle('mods:details', [modSource, projectId, z.enum(['mod', 'modpack']).default('mod')], (s, p, t) => mods.details(s, p, t))
  handle('mods:categories', [z.enum(['mod', 'modpack']), modSource], (t, s) => mods.categories(t, s))
  handle('mods:versions', [id, modSource, projectId, z.boolean()], (i, s, p, all) => mods.listVersions(i, s, p, all))
  handle('mods:install', [id, projectId, modSource, projectId.optional()], (i, p, s, v) => withJob(`mod:${p}`, 'Установка мода', () => mods.installMod(i, p, undefined, { source: s, versionId: v, replace: true })))
  handle('mods:checkUpdates', [id], (i) => mods.checkUpdates(i))
  handle('mods:update', [id, z.array(z.object({ file: fileName, title: z.string().max(200), source: modSource, projectId, versionId: projectId }).strict()).min(1).max(500)], (i, items) => {
    if (mc.isRunning()) throw new Error('Закройте игру, прежде чем обновлять моды')
    return withJob(`mod:update:${i}`, 'Обновление модов', (p) => mods.updateMods(i, items, p))
  })
  handle('snapshots:list', [id], (i) => snapshots.listSnapshots(i))
  handle('snapshots:create', [id], (i) => snapshots.createSnapshot(i, 'manual', 'Вручную'))
  handle('snapshots:restore', [id, z.string().uuid()], (i, s) => {
    if (mc.isRunning()) throw new Error('Закройте игру, прежде чем возвращать снимок')
    return snapshots.restoreSnapshot(i, s)
  })
  handle('snapshots:remove', [id, z.string().uuid()], (i, s) => snapshots.removeSnapshot(i, s))
  handle('crash:diagnose', [id], (i) => crash.diagnose(i))
  handle('supporter:status', [], () => supporter.status())
  handle('supporter:activate', [z.string().trim().min(1, 'Вставьте код').max(400, 'Слишком длинный код')], async (code) => {
    // a promo code (short word like WINTER26) is exchanged by the server for a signed code bound to the account
    if (!/^ALS1-/i.test(code) && /^[A-Za-z0-9][A-Za-z0-9_-]{2,23}$/.test(code)) {
      const s = await supporter.activate(await siteAccount.redeemPromo(code))
      await siteAccount.refresh().catch(() => undefined)
      return s
    }
    // checked locally first (signature, expiry), then bound to the account: a code taken by another account is refused
    supporter.checkCodeOrThrow(code)
    await siteAccount.claimCode(code)
    const s = await supporter.activate(code)
    await siteAccount.refresh().catch(() => undefined)
    return s
  })
  const mail = z.string().trim().min(3, 'Введите почту').max(254)
  handle('account:get', [], () => siteAccount.account())
  handle('account:promoBanner', [], () => siteAccount.promoBanner().catch(() => null))
  handle('account:login', [mail, z.string().min(1, 'Введите пароль').max(200)], (m, pw) => siteAccount.login(m, pw, getSettings().language))
  handle('account:verify', [mail, z.string().trim().regex(/^\d{6}$/, 'Код — 6 цифр из письма')], async (m, c) => {
    const a = await siteAccount.verify(m, c)
    applyTheme()
    friends.startPresence()
    return a
  })
  let deviceUrl = ''
  handle('account:deviceStart', [], async () => {
    const name = process.platform === 'win32' ? 'Windows PC' : process.platform === 'darwin' ? 'Mac' : 'Linux PC'
    const r = await siteAccount.deviceStart(name, getSettings().language)
    deviceUrl = r.url
    void shell.openExternal(r.url)
    return r
  })
  // the same page again (the browser tab was closed): the address comes from here, never from the window
  handle('account:deviceOpen', [], () => (deviceUrl ? shell.openExternal(deviceUrl) : undefined))
  handle('account:deviceWait', [], async () => {
    const a = await siteAccount.deviceWait()
    if (a) {
      applyTheme()
      friends.startPresence()
    }
    return a
  })
  handle('account:deviceCancel', [], () => siteAccount.deviceCancel())
  handle('account:logout', [], async () => {
    await friends.goOffline()
    await siteAccount.logout()
  })
  handle('account:polls', [], () => siteAccount.polls())
  handle('cloud:info', [], () => cloud.info())
  handle('cloud:save', [], () => cloud.save())
  handle('cloud:remove', [], () => cloud.remove())
  handle('cloud:auto', [z.boolean()], (on) => cloud.setAuto(on))
  handle('cloud:restore', [z.object({ settings: z.boolean(), servers: z.boolean(), packs: z.array(z.string().max(300)).max(200) }).strict()], async (opts) => {
    const r = await withJob('cloud', 'Восстановление из облака', (p) => cloud.restore(opts, cloudSettings, p))
    applyTheme()
    win?.webContents.setZoomFactor(getSettings().scale)
    return r
  })
  const friendId = z.number().int().positive()
  // every answer about friends also updates the requests count in the sidebar
  const noted = (v: FriendsView) => (friends.noteRequests(v), v)
  handle('friends:list', [], () => friends.list().then(noted))
  handle('friends:add', [z.string().trim().min(1, 'Введите ник').max(20)], (n) => friends.add(n).then(noted))
  handle('friends:accept', [friendId], (f) => friends.accept(f).then(noted))
  handle('friends:remove', [friendId], (f) => friends.remove(f).then(noted))
  handle('friends:hide', [z.boolean()], (h) => friends.hide(h))
  handle('account:profile', [], () => siteAccount.profile())
  handle('account:findUsers', [z.string().trim().max(20)], (q) => siteAccount.findUsers(q))
  handle('account:user', [z.number().int().positive()], (i) => siteAccount.user(i))
  handle('account:ownFull', [], () => siteAccount.ownFull())
  handle('account:saveProfile', [z.object({ nick: z.string().trim().max(20), about: z.string().max(300), hobbies: z.array(z.string().max(24)).max(8), mc: z.string().trim().max(16) }).strict()], (p) => siteAccount.saveProfile(p))
  handle('account:setPicture', [z.enum(['avatar', 'cover']), z.string().max(600_000).regex(/^[A-Za-z0-9+/=]+$/)], (k, img) => siteAccount.setPicture(k, img))
  handle('account:removePicture', [z.enum(['avatar', 'cover'])], (k) => siteAccount.removePicture(k))
  handle('forum:home', [], () => siteAccount.forumHome())
  handle('forum:section', [z.string().regex(/^[a-z]{2,12}$/), z.number().int().min(1).max(10_000)], (s, p) => siteAccount.forumSection(s, p))
  handle('forum:topic', [z.number().int().positive(), z.union([z.number().int().min(1).max(10_000), z.literal('last')])], (t, p) => siteAccount.forumTopic(t, p))
  handle('forum:new', [z.string().regex(/^[a-z]{2,12}$/), z.string().trim().min(1).max(120), z.string().trim().min(1).max(10_000)], (s, t, b) => siteAccount.forumNew(s, t, b))
  handle('forum:reply', [z.number().int().positive(), z.string().trim().min(1).max(10_000)], (t, b) => siteAccount.forumReply(t, b))
  // a licensed Microsoft account stands in for a site account (offline ones do not count)
  handle('account:msLogin', [], async () => {
    const id = getSettings().selectedAccount
    const acc = accounts.listAccounts().find((a) => a.id === id && !a.offline) ?? accounts.listAccounts().find((a) => !a.offline)
    if (!acc) throw new Error('Нужен аккаунт Microsoft с лицензией Minecraft. Офлайн-аккаунты не подходят')
    const fresh = await accounts.ensureFresh(acc.id)
    if (fresh.offline) throw new Error('Нужен аккаунт Microsoft с лицензией Minecraft. Офлайн-аккаунты не подходят')
    const a = await siteAccount.msLogin(fresh.token)
    applyTheme()
    friends.startPresence()
    return a
  })
  handle('account:look', [z.object({ nickColor: z.enum(['', ...NICK_COLORS]).optional(), frame: z.enum(['', ...FRAMES]).optional() }).strict()], (look) => siteAccount.setLook(look))
  handle('account:credits', [], () => siteAccount.credits())
  handle('account:vote', [z.number().int().positive(), z.number().int().min(0).max(7)], (p, o) => siteAccount.vote(p, o))
  handle('supporter:remove', [], () => {
    supporter.removeCode()
    applyTheme()
  })
  handle('supporter:pickHero', [], async () => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return false
    await supporter.setHeroImage(r.filePaths[0])
    return true
  })
  handle('supporter:heroImage', [], () => supporter.heroImage())
  handle('mods:fixVersions', [id, z.array(fileName).max(8)], (i, f) => withJob(`fix:${i}`, 'Исправление ошибки', () => mods.fixByVersions(i, f)))
  handle('mods:changeVersion', [id, fileName, modSource, projectId, projectId], (i, f, s, p, v) => withJob(`mod:${p}`, 'Смена версии мода', () => mods.changeVersion(i, f, s, p, v)))


  handle('ai:design', [z.string().trim().max(500), z.string().max(40), z.string().regex(/^#[0-9a-fA-F]{6}$/), z.enum(['dark', 'light'])], (wish, name, accent, theme) => {
    if (!supporter.isSupporter()) throw new Error('Создание темы с ИИ доступно поддержавшим')
    return ai.designTheme(wish, name, accent, theme)
  })
  handle('ai:plan', [z.string().trim().min(3, 'Опишите сборку подробнее').max(4000, 'Слишком длинный запрос'), id.optional()], (request, instanceId) => ai.planPack(request, (s) => send('ai:step', s), instanceId))
  handle('ai:fix', [id, z.enum(['ru', 'en'])], (instanceId, lang) => {
    if (mc.isRunning()) throw new Error('Закройте игру, прежде чем исправлять сборку')
    return ai.fixCrash(instanceId, lang, (s) => send('ai:step', s))
  })
  handle('ai:cancel', [], () => ai.cancelAll())
  handle('ai:build', [z.string().uuid(), z.array(projectId).max(100)], (planId, selected) => withJob('ai-build', 'Создание сборки', (p) => ai.buildPack(planId, selected, p)))

  // Windows 11 draws a 1px line round the window; painted the page's own background it disappears
  handle('app:windowEdge', [z.string().regex(/^rgba?\([0-9., ]{5,40}\)$|^#[0-9a-fA-F]{6}$/)], (color) => {
    if (process.platform === 'win32') win?.setAccentColor?.(color.replace(/^rgba\(([^,]+,[^,]+,[^,]+),[^)]*\)$/, 'rgb($1)'))
  })
  handle('app:info', [], () => ({ version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node, gameDir: gameRoot(), packaged: app.isPackaged }))
  handle('app:pickDir', [], async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? undefined : r.filePaths[0]
  })
  handle('app:pickJava', [], async () => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'Java', extensions: ['exe'] }], properties: ['openFile'] })
    return r.canceled ? undefined : r.filePaths[0]
  })
  handle('app:openLogs', [], () => shell.openPath(logsDir()))
  handle('app:openGameDir', [], () => shell.openPath(gameRoot()))
  // links inside mod descriptions: any https page, opened in the system browser (never inside the launcher)
  handle('app:openLink', [z.string().url().max(500).refine((u) => u.startsWith('https://'), 'Только https-ссылки')], (url) => shell.openExternal(url))
  // fixed address, nothing from the UI goes into the link
  handle('app:mailSupport', [], () => shell.openExternal('mailto:applelaunchersupport@gmail.com?subject=AppleLauncher'))
  handle('app:openExternal', [z.string().url()], (url) => {
    const host = new URL(url).hostname
    if (!['www.minecraft.net', 'modrinth.com', 'www.curseforge.com', 'console.curseforge.com', 'github.com', 'portal.azure.com', 'aka.ms', 'learn.microsoft.com'].includes(host)) throw new Error('Ссылка не разрешена')
    return shell.openExternal(url)
  })
  handle('app:clearCache', [], async () => {
    await session.defaultSession.clearCache()
    // natives are re-extracted on every launch, safe to drop
    const versions = join(gameRoot(), 'versions')
    if (existsSync(versions)) for (const v of await readdir(versions)) await rm(join(versions, v, `${v}-natives`), { recursive: true, force: true })
  })
  handle('app:checkUpdates', [], () => {
    // a made launcher must never update itself into AppleLauncher: its author rebuilds it in the builder instead
    if (brand) throw new Error('Новая версия этого лаунчера выходит, когда автор пересобирает его в конструкторе')
    return updater.check()
  })
  /* ---------- the launcher builder ---------- */
  // launchers built in this run stay openable even after the build folder is changed
  const builtRoots = new Set<string>()
  const inOutput = (p: string) => {
    const roots = [builder.outputRoot(), ...builtRoots]
    if (!isAbsolute(p) || p.includes('..') || !roots.some((root) => p.startsWith(root.replace(/\\+$/, '') + '\\'))) throw new Error('Можно открыть только собранный лаунчер')
    return p
  }
  const outInfo = () => ({ path: builder.outputRoot(), custom: builder.outputRoot() !== builder.defaultOutputRoot() })
  handle('builder:outDir', [], outInfo)
  handle('builder:pickOut', [], async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Куда собирать лаунчеры', defaultPath: builder.outputRoot(), properties: ['openDirectory', 'createDirectory'] })
    if (!r.canceled && r.filePaths[0]) setSettings({ builderOut: r.filePaths[0] })
    return outInfo()
  })
  handle('builder:resetOut', [], () => (setSettings({ builderOut: '' }), outInfo()))
  handle('builder:openFolder', [z.string().max(1000)], async (p) => {
    const dir = inOutput(p)
    if (!existsSync(dir)) throw new Error('Папка не найдена, соберите лаунчер заново')
    const err = await shell.openPath(dir)
    if (err) throw new Error(err)
  })
  const brandInput = z.object({}).passthrough()
  const iconInput = z.string().max(400_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).optional()
  handle('builder:can', [], () => builder.canBuild())
  handle('builder:pickIcon', [], async () => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'Картинка', extensions: ['png', 'jpg', 'jpeg', 'ico', 'webp'] }], properties: ['openFile'] })
    return r.canceled || !r.filePaths[0] ? undefined : builder.loadIcon(r.filePaths[0])
  })
  handle('builder:pickBackground', [], async () => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'Картинка', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile'] })
    return r.canceled || !r.filePaths[0] ? undefined : builder.loadBackground(r.filePaths[0])
  })
  handle('builder:build', [brandInput, iconInput], (b, icon) => withJob('builder', 'Сборка лаунчера', async (p) => {
    const root = builder.outputRoot()
    const r = await builder.build(b, icon, p)
    builtRoots.add(root)
    return r
  }))
  handle('builder:show', [z.string().max(1000)], (p) => shell.showItemInFolder(inOutput(p)))
  // 2.1: publishing a made launcher on the site, its updates, numbers and the catalog
  const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/)
  handle('hub:mine', [], () => hub.mine())
  handle('hub:remove', [slug], (s) => hub.remove(s))
  handle('hub:catalog', [z.object({ q: z.string().max(40).optional(), sort: z.enum(['popular', 'new']).optional(), page: z.number().int().min(1).max(200).optional() }).strict()], (q) => hub.catalog(q))
  handle('hub:open', [slug], (s) => shell.openExternal(hub.pageUrl(s)))
  handle('hub:publish', [z.object({ brand: brandInput, icon: iconInput, about: z.string().max(1500), listed: z.boolean(), zip: z.string().max(1000).optional(), beta: z.boolean().optional() }).strict()], (input) =>
    withJob('hub', 'Публикация лаунчера', (p) => hub.publish({ ...input, zip: input.zip ? inOutput(input.zip) : undefined }, p))
  )
  // news, a notice, rollback, the beta channel, co-authors and the launcher's Telegram bot
  handle('hub:news', [slug, z.string().min(2).max(1000), z.boolean()], (s, t, b) => hub.news(s, t, b))
  handle('hub:newsRemove', [slug, z.number().int().positive()], (s, i) => hub.newsRemove(s, i))
  handle('hub:notice', [slug, z.string().max(400), z.boolean()], (s, t, b) => hub.notice(s, t, b))
  handle('hub:rollback', [slug, z.number().int().positive()], (s, r) => hub.rollback(s, r))
  handle('hub:promote', [slug], (s) => hub.promote(s))
  handle('hub:team', [slug, z.string().min(1).max(21), z.boolean()], (s, n, r) => hub.team(s, n, r))
  // the token goes from this window to the server once and is never kept on this computer
  handle('hub:bot', [slug, z.string().regex(/^\d{5,12}:[\w-]{30,60}$/)], (s, t) => hub.bot(s, t))
  handle('hub:botRemove', [slug], (s) => hub.botRemove(s))
  handle('hub:source', [slug], (s) => hub.source(s))
  handle('hub:noticeSeen', [z.number().int().nonnegative()], (n) => (brand ? hub.noticeSeen(brand.id, n) : undefined))
  handle('hub:setBeta', [z.string().regex(/^[a-z0-9]{0,12}$/)], (c) => (brand ? hub.setBeta(brand.id, c) : undefined))
  handle('builder:run', [z.string().max(1000)], (p) => {
    const exe = inOutput(p)
    if (!exe.toLowerCase().endsWith('.exe') || !existsSync(exe)) throw new Error('Лаунчер не найден, соберите его заново')
    spawn(exe, [], { detached: true, stdio: 'ignore' }).unref()
  })
  // someone who installed AppleLauncher only to make their own launcher may remove it afterwards; the made launcher is a separate copy
  // in the output folder and keeps working. Only the installed Windows AppleLauncher has an uninstaller (made launchers never ask).
  const uninstaller = () => (process.platform === 'win32' && app.isPackaged && !brand ? join(dirname(process.execPath), `Uninstall ${app.getName()}.exe`) : undefined)
  handle('builder:canUninstall', [], () => {
    const u = uninstaller()
    return !!u && existsSync(u)
  })
  handle('builder:uninstall', [], async () => {
    const u = uninstaller()
    if (!u || !existsSync(u)) throw new Error('Удалить можно только установленный AppleLauncher')
    const en = getSettings().language === 'en'
    const r = await dialog.showMessageBox(win!, {
      type: 'question',
      buttons: en ? ['Remove AppleLauncher', 'Keep it'] : ['Удалить AppleLauncher', 'Оставить'],
      defaultId: 1,
      cancelId: 1,
      title: en ? 'Remove AppleLauncher?' : 'Удалить AppleLauncher?',
      message: en ? 'Remove AppleLauncher from this computer?' : 'Удалить AppleLauncher с компьютера?',
      detail: en
        ? `Your launcher stays in ${builder.outputRoot()} and keeps working. You can get AppleLauncher back at applelauncher.site.`
        : `Твой лаунчер останется в папке ${builder.outputRoot()} и будет работать. Вернуть AppleLauncher можно с сайта applelauncher.site.`
    })
    if (r.response !== 0) return false
    // the uninstaller shows its own window; AppleLauncher closes so its files can be removed
    spawn(u, [], { detached: true, stdio: 'ignore' }).unref()
    setTimeout(() => app.quit(), 400)
    return true
  })
  handle('app:startInvite', [], () => {
    const c = startInvite
    startInvite = undefined
    return c
  })
  // a made launcher: what its author published since the build (applies on the next start)
  handle('hub:check', [], () => (brand ? hub.checkBrand(brand) : undefined))
  handle('app:relaunch', [], () => {
    app.relaunch()
    app.exit(0)
  })
  handle('app:startPage', [], () => {
    const page = startOnBuilder ? 'builder' : undefined
    startOnBuilder = false
    return page
  })
  handle('builder:save', [brandInput, iconInput], async (b, icon) => {
    const name = typeof b.name === 'string' && b.name.trim() ? b.name.replace(/[\\/:*?"<>|]/g, '_') : 'Мой лаунчер'
    const r = await dialog.showSaveDialog(win!, { defaultPath: join(builder.outputRoot(), `${name}.launcher.json`), filters: [{ name: 'Проект лаунчера', extensions: ['json'] }] })
    if (r.canceled || !r.filePath) return false
    await mkdir(builder.outputRoot(), { recursive: true })
    await writeFile(r.filePath, JSON.stringify({ brand: b, ...(icon ? { icon } : {}) }, null, 2))
    return true
  })
  handle('builder:load', [], async () => {
    const r = await dialog.showOpenDialog(win!, { defaultPath: builder.outputRoot(), filters: [{ name: 'Проект лаунчера', extensions: ['json'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return undefined
    return builder.readProject(await readFile(r.filePaths[0], 'utf8'))
  })
  // the made launcher's big button: its profile straight onto its server
  // 2.1: with modes, the chosen mode's profile and server; the server's mods are put in first
  const modeId = z.string().regex(/^[a-z0-9-]{1,24}$/).optional()
  handle('brand:play', [modeId], async (m) => {
    const { instanceId, serverId } = await brandPlay.prepare(m, withJob)
    startGame(instanceId, serverId ? servers.joinTarget(serverId) : undefined, serverId ? () => servers.markPlayed(serverId, instanceId) : undefined)
  })
  handle('brand:status', [modeId], (m) => brandPlay.status(m))

  // "What's new" after an update: release notes since the version the player had before; empty when nothing changed
  handle('app:changelog', [], async () => {
    // a made launcher has no AppleLauncher release notes to show
    if (!app.isPackaged || brand) return []
    const cur = app.getVersion()
    const seen = getSettings().lastSeenVersion
    if (seen && !isNewer(cur, seen)) {
      if (seen !== cur) setSettings({ lastSeenVersion: cur })
      return []
    }
    const entries = await updater.releaseNotes(seen, cur)
    setSettings({ lastSeenVersion: cur }) // reached only when GitHub answered, so a failed fetch is retried next launch
    return entries
  })
  handle('app:news', [], async () => (brand ? [] : updater.latestReleases(4)))
  // the window's error screen: counted as a crash; its button asks about going back at once
  handle('app:reportCrash', [z.string().max(400), z.string().max(8000)], (message, detail) => stability.crashed('error screen', message, detail))
  handle('app:rollback', [], () => stability.offer(true))
  handle('app:installUpdate', [], () => brand ? Promise.reject(new Error('Обновления выключены')) : withJob('update', 'Обновление AppleLauncher', (p) => updater.installUpdate(p)))
}

/** Start at login. Electron's setLoginItemSettings does nothing on Linux, where a freedesktop .desktop file in ~/.config/autostart does the job. */
async function setAutostart(on: boolean) {
  if (process.platform !== 'linux') return app.setLoginItemSettings({ openAtLogin: on })
  const file = join(xdgConfigHome(process.env, homedir()), 'autostart', 'applelauncher.desktop')
  try {
    if (!on) return await rm(file, { force: true })
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, autostartEntry(process.env.APPIMAGE || process.execPath)) // APPIMAGE is the real file; execPath lies inside a temporary mount
  } catch (e) {
    console.error('[autostart]', errorText(e))
  }
}

/* ---------- double-clicking an .applepack file ---------- */

/** a desktop shortcut of one build: --play=<instance id> */
const playArg = (argv: string[]) => argv.map((a) => /^--play=([\w.-]{1,80})$/.exec(a)?.[1]).find(Boolean)
const playFromShortcut = (i: string) => {
  try {
    remoteHooks?.launch(i)
  } catch (e) {
    console.error('[shortcut]', errorText(e))
  }
}
const packArg = (argv: string[]) => argv.find((a) => a.toLowerCase().endsWith(`.${SHARE_EXT}`) && isAbsolute(a))
let rendererReady = false
let pendingPack: string | undefined = packArg(process.argv)
// the installer's "Make my own launcher" choice starts AppleLauncher with --builder: it opens on the launcher builder
let startOnBuilder = !brand && process.argv.includes('--builder')
// started from a server invite on the site (applelauncher://join/<code>): the page asks for it once it is ready
let startInvite = brand ? undefined : invites.codeFromArgv(process.argv)

async function openPackFile(file: string) {
  try {
    const pack = await instances.readApplepack(file)
    const result = await withJob('import', 'Импорт сборки', (p) => instances.importShared(pack, p))
    send('share:imported', { ok: true, result })
  } catch (e) {
    send('share:imported', { ok: false, error: errorText(e) })
  }
}
const flushPack = () => {
  if (!rendererReady || !pendingPack) return
  const f = pendingPack
  pendingPack = undefined
  void openPackFile(f)
}

crashReport.startLog()
stability.watchCrashes()
// the page reads the brand once, before its first paint, so a made launcher never flashes AppleLauncher's look
let brandIcon: string | undefined
ipcMain.on('brand:get', (e) => {
  if (brand && brandIcon === undefined) {
    const img = nativeImage.createFromPath(join(process.resourcesPath, 'brand-icon.png'))
    brandIcon = img.isEmpty() ? '' : img.resize({ width: 256, height: 256, quality: 'best' }).toDataURL()
  }
  e.returnValue = brand ? { ...brand, icon: brandIcon || undefined } : null
})

/** First start of a made launcher: its server goes into the list and its profile (or modpack) is created. Runs once. */
async function brandSetup(): Promise<void> {
  if (!brand || readStore<{ at?: number }>('brand-setup.json', {}).at) return
  if (brand.server?.address && !servers.listServers().some((s) => s.address === brand!.server!.address)) servers.addServer(brand.server)
  const pack = brand.pack
  if (pack && getInstances().length === 0) {
    if (pack.modrinth) await withJob('brand-pack', 'Установка сборки', (p) => instances.installModpack(pack.modrinth!, p))
    else {
      const loaderVersion = pack.loader === 'vanilla' ? '' : ((await mc.listLoaderVersions(pack.loader, pack.minecraft))[0] ?? '')
      if (pack.loader !== 'vanilla' && !loaderVersion) throw new Error(`Нет ${pack.loader} для Minecraft ${pack.minecraft}`)
      instances.createInstance({ name: brand.name, minecraft: pack.minecraft, loader: pack.loader, loaderVersion, icon: 'block' })
    }
  }
  writeJson('brand-setup.json', { at: Date.now() })
  send('brand:ready', true)
}

// macOS hands the site's applelauncher://join/<code> links over as an event, not on the command line
app.on('open-url', (e, url) => {
  e.preventDefault()
  const code = brand ? undefined : invites.codeFromArgv([url])
  if (!code) return
  if (rendererReady) send('invite:open', code)
  else startInvite = code
})

app.whenReady().then(() => {
  // the site's "Play" buttons open AppleLauncher through applelauncher:// (made launchers never take it over)
  if (!brand && app.isPackaged && !app.isDefaultProtocolClient('applelauncher')) app.setAsDefaultProtocolClient('applelauncher')
  // only the launcher's own window may use the microphone and camera (voice and round video messages); nothing else is allowed
  // ...and writing to the clipboard ("Copy" buttons); reading it stays closed
  const allowed = (p: string) => p === 'media' || p === 'clipboard-sanitized-write'
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(allowed(p) && !!win && w === win.webContents))
  session.defaultSession.setPermissionCheckHandler((w, p) => allowed(p) && !!win && w === win.webContents)
  chat.serveScheme()
  void chat.trimCache().catch(() => undefined)
  registerIpc()
  createWindow()
  if (!brand) stability.start({ win: () => win, job: (fn) => withJob('update', 'Возврат к прошлой версии', fn) })
  // the page has to be listening before the answer is sent
  win?.webContents.on('did-finish-load', () => {
    rendererReady = true
    // the count found before the page was listening
    if (requestCount + unreadCount) send('friends:requests', requestCount + unreadCount)
    setTimeout(flushPack, 1500)
  })
  nativeTheme.on('updated', applyTheme)
  friends.startPresence()
  void remote.startup()
  // started by the phone: stay out of the way on the PC (minimized), then carry the command out
  const played = playArg(process.argv)
  if (played) setTimeout(() => playFromShortcut(played), 1500)
  const fromPhone = remote.parseArg(process.argv)
  if (fromPhone) {
    if (fromPhone.cmd !== 'open') win?.minimize()
    setTimeout(() => runRemote(fromPhone), 1500)
  }
  // the phone asks to set up the helper: once per request, as a notice and a dialog in the launcher
  let invitedAt = 0
  friends.watchRemoteInvite((inv) => {
    // the page must be listening first; an early request is picked up by the next check a minute later
    if (!inv || !rendererReady || inv.at === invitedAt || !remote.supported() || remote.enabled()) return
    invitedAt = inv.at
    send('remote:invite', inv)
    if (!Notification.isSupported()) return
    const n = new Notification({ title: 'Запуск с телефона', body: `${inv.device} просит разрешить запускать игру на этом компьютере`, icon: nativeImage.createFromPath(app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(here, '../../build/icon.png')) })
    n.on('click', showWindow)
    n.show()
  })
  // friend requests: the count for the sidebar, and a system notice for each new one (a click opens Friends)
  const icon = () => nativeImage.createFromPath(app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(here, '../../build/icon.png'))
  // the sidebar count is friend requests plus unread chat messages

  const what = (k: string, text: string) =>
    ({ image: '🖼 Фото', video: '🎬 Видео', audio: '🎵 Аудио', voice: '🎤 Голосовое сообщение', round: '📹 Видеосообщение', file: '📎 Файл', poll: `📊 ${text}`, ask: '🌍 Просит открыть мир, чтобы зайти к вам', invite: '🎮 Зовёт всех в игру' })[k] ?? text
  chat.watch((fresh, unread) => {
    unreadCount = unread
    send('friends:requests', requestCount + unreadCount)
    send('chat:changed', null)
    // no notice for the chat that is open right now in a focused window
    const shown = fresh.filter((c) => !(win?.isFocused() && chatOpen === c.id))
    if (!shown.length || !Notification.isSupported()) return
    const c = shown[0]
    const n = new Notification({
      title: shown.length > 1 ? `Новые сообщения: ${shown.length} чата` : c.kind === 'dm' ? c.title : `${c.last?.nick ?? ''} · ${c.title}`,
      body: shown.length > 1 ? shown.map((x) => x.title).slice(0, 5).join(', ') : what(c.last?.kind ?? 'text', c.last?.text ?? '').slice(0, 140),
      icon: icon()
    })
    n.on('click', () => {
      showWindow()
      send('nav', 'friends')
      if (shown.length === 1) send('chat:openChat', c.id)
    })
    n.show()
  })
  friends.watchFriends((f, what) => {
    if (what === 'playing' && !win?.isFocused()) phoneNotify('friend', `${f.nick} играет: ${f.detail || 'Minecraft'}${f.join?.server ? ` · ${f.join.server}` : ''}`)
    if (!Notification.isSupported() || win?.isFocused()) return
    const n = new Notification({ title: f.nick, body: what === 'playing' ? `Играет: ${f.detail || 'Minecraft'}${f.join?.server ? ` · ${f.join.server}` : ''}` : 'Теперь в сети', icon: icon() })
    n.on('click', () => {
      showWindow()
      send('nav', 'friends')
    })
    n.show()
  })
  friends.watchRequests((incoming, fresh) => {
    requestCount = incoming.length
    send('friends:requests', requestCount + unreadCount)
    if (!fresh.length || !Notification.isSupported()) return
    const n = new Notification({
      title: fresh.length === 1 ? 'Заявка в друзья' : `Заявки в друзья: ${fresh.length}`,
      body: fresh.length === 1 ? `${fresh[0].nick} хочет добавить вас в друзья` : fresh.map((u) => u.nick).slice(0, 5).join(', '),
      icon: icon()
    })
    n.on('click', () => {
      showWindow()
      send('nav', 'friends')
    })
    n.show()
  })
  // a revoked supporter code stops working within a day; offline the last list is used
  void supporter.refreshRevoked().then(() => siteAccount.checkClaim()).then(applyTheme)
  if (app.isPackaged && getSettings().checkUpdates && !brand) updater.checkOnStartup((info) => send('update', info))
  if (app.isPackaged && !brand) updater.watchBetas((info) => send('update', info))
  void brandSetup().catch((e) => console.error('[brand] setup', e))
})
app.on('second-instance', (_e, argv) => {
  // a command from the phone, passed on by the helper: the window stays where it is unless asked to open
  const fromPhone = remote.parseArg(argv)
  if (fromPhone) return runRemote(fromPhone)
  showWindow()
  const played = playArg(argv)
  if (played) return playFromShortcut(played)
  const f = packArg(argv)
  if (f) {
    pendingPack = f
    flushPack()
  }
  if (!brand && argv.includes('--builder')) send('app:openPage', 'builder')
  const invite = invites.codeFromArgv(argv)
  if (invite && !brand) send('invite:open', invite)
})
// macOS hands a double-clicked .applepack over by event, not in argv
app.on('open-file', (e, file) => {
  if (!file.toLowerCase().endsWith(`.${SHARE_EXT}`)) return
  e.preventDefault()
  pendingPack = file
  if (win) showWindow()
  flushPack()
})
app.on('window-all-closed', () => app.quit())
// friends see the launcher go offline at once
let offlineSent = false
app.on('will-quit', (e) => {
  if (offlineSent) return
  offlineSent = true
  stability.cleanExit()
  e.preventDefault()
  void Promise.all([friends.goOffline(), remote.shutdown(), hosting.stopAll()]).finally(() => app.quit())
})
