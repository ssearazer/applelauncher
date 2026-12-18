'use strict'
// AppleLauncher installer: a small window in the launcher's style that runs the regular NSIS setup silently.
// The NSIS setup (payload/Setup.exe) stays the real installer, so uninstalling and updates keep working as before.
// With /S (used by the launcher's auto-update) it runs without a window.
//
//   AppleLauncher-Installer-<version>.exe              normal run
//   AppleLauncher-Installer-<version>.exe --dry-run    test run: walks through every screen, installs nothing
//   npm run installer:dev                              the same test run straight from the sources
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const { spawn, execFile } = require('node:child_process')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
// Electron's own fs opens any app.asar it walks past as an archive and keeps it open: the installed copy's
// resources\app.asar then cannot be moved and the old version's uninstaller fails with code 2.
// Everything that looks into the install folder uses the plain file system instead.
const rawFsp = require('original-fs').promises
const os = require('node:os')
const path = require('node:path')

// a plain window needs no GPU process; skipping it makes the window appear sooner
app.disableHardwareAcceleration()

const DRY = process.argv.includes('--dry-run')
// the launcher's auto-update runs this file as `Installer.exe /S --updated --force-run`: no window, the same switches go to the NSIS setup
const SILENT = process.argv.slice(1).some((a) => a.toLowerCase() === '/s')
const NAME = 'AppleLauncher'
const LOG = path.join(os.tmpdir(), 'AppleLauncher-Setup.log')
const PAYLOAD_DIR = app.isPackaged ? path.join(process.resourcesPath, 'payload') : path.join(__dirname, 'payload')
const PAYLOAD = path.join(PAYLOAD_DIR, 'Setup.exe')
const INSTALL_TIMEOUT = 10 * 60 * 1000

const log = (...a) => {
  try {
    fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${a.join(' ')}\n`)
  } catch {
    /* the log is a convenience */
  }
}

/** version and size of the finished app, written by scripts/build-installer.mjs next to the payload */
function readMeta() {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(PAYLOAD_DIR, 'payload.json'), 'utf8'))
    return { version: String(m.version || ''), bytes: Number(m.unpackedBytes) || 0 }
  } catch {
    return { version: require('./package.json').version, bytes: 0 }
  }
}
const meta = readMeta()
const EXPECTED = meta.bytes || 320 * 1024 * 1024 // a typical Electron app unpacked

const defaultDir = () => path.win32.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', NAME)

let win
let installing = false

/* ---------- the chosen folder ---------- */

const exists = (p) => fs.existsSync(p)

/** Checks the folder and says where the app will really go. An unrelated non-empty folder gets an "AppleLauncher" subfolder,
 *  because the uninstaller removes the whole install folder and must never be pointed at someone's documents. */
async function checkDir(input) {
  let dir = String(input ?? '').trim()
  if (!/^[A-Za-z]:[\\/]/.test(dir) || dir.length > 180 || /[<>"|?*\u0000-\u001f]/.test(dir) || dir.slice(2).includes(':') || /\/D=/i.test(dir)) return { ok: false, error: 'invalid' }
  dir = path.win32.normalize(dir).replace(/\\+$/, '')
  if (/^[A-Za-z]:$/.test(dir)) return { ok: false, error: 'root' }
  const low = dir.toLowerCase()
  const guarded = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.SystemRoot].filter(Boolean).map((p) => p.toLowerCase())
  if (guarded.some((g) => low === g || low.startsWith(g + '\\'))) return { ok: false, error: 'admin' }

  let target = dir
  try {
    const items = await rawFsp.readdir(dir)
    const hasApp = items.some((n) => n.toLowerCase() === `${NAME}.exe`.toLowerCase())
    if (items.length && !hasApp && path.win32.basename(dir).toLowerCase() !== NAME.toLowerCase()) target = path.win32.join(dir, NAME)
  } catch {
    /* the folder does not exist yet: fine */
  }
  const existing = exists(path.win32.join(target, `${NAME}.exe`))

  try {
    // write access is tried in the nearest folder that exists, so merely looking at a path creates nothing
    let probeDir = target
    while (!exists(probeDir) && path.win32.dirname(probeDir) !== probeDir) probeDir = path.win32.dirname(probeDir)
    const probe = path.join(probeDir, `.write-test-${process.pid}`)
    await fsp.writeFile(probe, 'x')
    await fsp.unlink(probe)
  } catch {
    return { ok: false, error: 'denied' }
  }
  const needMb = Math.ceil((EXPECTED * 1.25) / 1048576) + 50
  try {
    const s = await fsp.statfs(path.win32.parse(target).root)
    if (s.bavail * s.bsize < needMb * 1048576) return { ok: false, error: 'space', needMb }
  } catch {
    /* free space unknown: do not block */
  }
  return { ok: true, target, existing, needMb }
}

/** total size of the files in a folder (the progress of the silent setup is read from it) */
async function folderSize(dir) {
  let total = 0
  try {
    const entries = await rawFsp.readdir(dir, { recursive: true, withFileTypes: true })
    const sizes = await Promise.all(entries.filter((e) => e.isFile()).map((e) => rawFsp.stat(path.join(e.parentPath ?? e.path, e.name)).then((s) => s.size, () => 0)))
    for (const n of sizes) total += n
  } catch {
    /* not there yet */
  }
  return total
}

/* ---------- installation ---------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function shortcuts() {
  return {
    desktop: path.join(app.getPath('desktop'), `${NAME}.lnk`),
    startmenu: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${NAME}.lnk`)
  }
}

/* Helpers the launcher starts from its data folder (phone remote, playit) outlive it. Older launchers started them with
   the install folder as their working folder, which keeps that folder busy: the old uninstaller cannot move it and
   fails with code 2. They are stopped for the install, and the remote helper is started again afterwards. */
function stopHelpers() {
  if (process.platform !== 'win32' || !process.env.APPDATA) return Promise.resolve([])
  const data = path.win32.join(process.env.APPDATA, NAME) + '\\'
  const ps = `$d='${data.replace(/'/g, "''")}'; $r=@(); Get-CimInstance Win32_Process | ? { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($d, 'CurrentCultureIgnoreCase') } | % { $r += $_.ExecutablePath; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; $r -join '|'`
  return new Promise((resolve) =>
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 15000 }, (_e, out) => {
      const stopped = String(out || '').trim().split('|').filter(Boolean)
      if (stopped.length) log('stopped helpers', stopped.join(', '))
      setTimeout(() => resolve(stopped), stopped.length ? 600 : 0)
    })
  )
}
function restartHelpers(stopped) {
  for (const exe of new Set(stopped)) {
    if (!/AppleLauncherRemote\.exe$/i.test(exe) || !exists(exe)) continue
    try {
      spawn(exe, [], { cwd: path.win32.dirname(exe), detached: true, stdio: 'ignore', windowsHide: true }).unref()
    } catch (e) {
      log('helper restart failed', e.message)
    }
  }
}

/* Which programs hold files of the install folder open (Windows Restart Manager): when the old version cannot be
   removed, the player is told what to close instead of a bare error code. */
const LOCKERS_PS = String.raw`
$d = $env:AL_TARGET
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class AlRm {
  [StructLayout(LayoutKind.Sequential)] struct UP { public int pid; public System.Runtime.InteropServices.ComTypes.FILETIME t; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PI {
    public UP p; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string app;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string svc; public int type; public int status; public int sess;
    [MarshalAs(UnmanagedType.Bool)] public bool restartable; }
  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint h, int f, string key);
  [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint h);
  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint h, uint n, string[] files, uint a, IntPtr b, uint c, string[] d);
  [DllImport("rstrtmgr.dll")] static extern int RmGetList(uint h, out uint need, ref uint n, [In, Out] PI[] info, ref uint reasons);
  public static string[] Who(string[] files) {
    var list = new List<string>(); uint h;
    if (RmStartSession(out h, 0, Guid.NewGuid().ToString()) != 0) return list.ToArray();
    try {
      if (RmRegisterResources(h, (uint)files.Length, files, 0, IntPtr.Zero, 0, null) != 0) return list.ToArray();
      uint need = 0, n = 0, r = 0;
      if (RmGetList(h, out need, ref n, null, ref r) == 234 && need > 0) {
        var info = new PI[need]; n = need;
        if (RmGetList(h, out need, ref n, info, ref r) == 0) for (int i = 0; i < n; i++) list.Add(info[i].p.pid + "|" + info[i].app);
      }
    } finally { RmEndSession(h); }
    return list.ToArray();
  }
}
'@
$f = @(Get-ChildItem -LiteralPath $d -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
if ($f.Count -eq 0) { exit }
foreach ($x in [AlRm]::Who($f)) {
  $id, $n = $x.Split('|', 2)
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction SilentlyContinue
  "$id|$n|$($p.Name)|$($p.ExecutablePath)"
}`
function lockers(target) {
  if (process.platform !== 'win32') return Promise.resolve([])
  const encoded = Buffer.from(LOCKERS_PS, 'utf16le').toString('base64')
  return new Promise((resolve) =>
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true, timeout: 30000, env: { ...process.env, AL_TARGET: target } }, (_e, out) => {
      const rows = String(out || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
        const [pid, appName, procName, exePath] = l.split('|')
        return { pid: Number(pid), name: appName || procName || 'pid ' + pid, exe: exePath }
      })
      resolve(rows)
    })
  )
}

async function runInstall(opts) {
  const check = await checkDir(opts?.dir)
  if (!check.ok) return { ok: false, error: check.error, needMb: check.needMb }
  const { target } = check
  const send = (p) => win && !win.isDestroyed() && win.webContents.send('progress', p)
  log('install start', target, DRY ? '(dry run)' : '')

  if (DRY) {
    const t0 = Date.now()
    while (Date.now() - t0 < 6500) {
      send(Math.min(0.97, (Date.now() - t0) / 6500))
      await sleep(120)
    }
    log('dry run finished')
    return { ok: true, target, dry: true }
  }

  if (!exists(PAYLOAD)) {
    log('payload missing', PAYLOAD)
    return { ok: false, error: 'payload' }
  }
  const links = shortcuts()
  // a shortcut that was already there before is the player's own; only the ones this setup creates can be taken back
  const before = { desktop: exists(links.desktop), startmenu: exists(links.startmenu) }
  const startBytes = await folderSize(target)

  installing = true
  const helpers = await stopHelpers()
  try {
    // /D= must be last and unquoted for NSIS; argv0 is quoted by hand because verbatim arguments switch Node's own quoting off
    const child = spawn(PAYLOAD, ['/S', `/D=${target}`], { argv0: `"${PAYLOAD}"`, windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' })
    let exit
    child.on('error', (e) => (exit = { error: e }))
    child.on('exit', (code) => (exit = { code }))

    const t0 = Date.now()
    let progress = 0
    while (!exit) {
      const elapsed = Date.now() - t0
      if (elapsed > INSTALL_TIMEOUT) {
        child.kill()
        log('timeout')
        return { ok: false, error: 'timeout' }
      }
      const byBytes = (await folderSize(target)) - startBytes
      // the bytes tell the truth; the time curve only keeps the bar alive while the setup unpacks its archive
      progress = Math.min(0.97, Math.max(progress, byBytes / EXPECTED, (1 - Math.exp(-elapsed / 14000)) * 0.6))
      send(progress)
      await sleep(400)
    }
    if (exit.error) {
      log('spawn failed', exit.error.message)
      return { ok: false, error: 'spawn' }
    }
    log('setup exit code', exit.code)
    if (exit.code !== 0) {
      const who = await lockers(target)
      if (who.length) log('files held by', who.map((w) => `${w.name} (pid ${w.pid}, ${w.exe || '?'})`).join('; '))
      return { ok: false, error: 'exit', code: exit.code, busy: [...new Set(who.map((w) => w.name))] }
    }

    for (const key of ['desktop', 'startmenu']) {
      if (opts[key] === false && !before[key]) await fsp.rm(links[key], { force: true }).catch(() => undefined)
    }
    if (!exists(path.win32.join(target, `${NAME}.exe`))) return { ok: false, error: 'exit', code: 0 }
    return { ok: true, target }
  } finally {
    installing = false
    restartHelpers(helpers)
  }
}

/* ---------- silent update (no window) ---------- */

function runSilent() {
  const args = ['/S', ...process.argv.slice(1).filter((a) => /^--(updated|force-run)$/.test(a))]
  log('silent update', args.join(' '))
  if (!exists(PAYLOAD)) {
    log('payload missing', PAYLOAD)
    app.exit(1)
    return
  }
  void stopHelpers().then((helpers) => {
    // no /D=: the setup reuses the folder of the existing installation
    const child = spawn(PAYLOAD, args, { windowsHide: true, stdio: 'ignore' })
    child.on('error', (e) => {
      log('spawn failed', e.message)
      restartHelpers(helpers)
      app.exit(1)
    })
    child.on('exit', (code) => {
      log('silent setup exit code', code)
      restartHelpers(helpers)
      app.exit(code ?? 1)
    })
  })
}

/* ---------- window ---------- */

function createWindow() {
  win = new BrowserWindow({
    width: 760,
    height: 520,
    useContentSize: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    frame: false,
    show: false,
    title: `${NAME} Setup`,
    icon: app.isPackaged ? undefined : path.join(__dirname, '..', 'build', 'icon.png'),
    backgroundColor: require('electron').nativeTheme.shouldUseDarkColors ? '#080808' : '#ffffff',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  win.setMenuBarVisibility(false)
  win.once('ready-to-show', () => win.show())
  win.on('close', (e) => {
    // closing in the middle of the copy would leave a half-installed app
    if (installing) e.preventDefault()
  })
  // nothing in this window ever navigates or opens another one
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  void win.loadFile(path.join(__dirname, 'index.html'))
}

const lock = app.requestSingleInstanceLock()
if (!lock) app.quit()
app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})

app.whenReady().then(() => {
  app.setAppUserModelId('com.applelauncher.installer')
  require('electron').session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false))

  ipcMain.handle('info', () => ({ version: meta.version, defaultDir: defaultDir(), dry: DRY, needMb: Math.ceil((EXPECTED * 1.25) / 1048576) + 50, log: LOG }))
  ipcMain.handle('checkDir', (_e, dir) => checkDir(dir))
  ipcMain.handle('pickDir', async (_e, current) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: typeof current === 'string' && current ? current : defaultDir() })
    return r.canceled ? undefined : r.filePaths[0]
  })
  ipcMain.handle('install', (_e, opts) => runInstall(opts).catch((e) => (log('install crashed', e && e.stack), { ok: false, error: 'spawn' })))
  ipcMain.handle('finish', (_e, launch, target, builder) => {
    if (launch && !DRY) {
      const exe = path.win32.join(String(target || ''), `${NAME}.exe`)
      // "Make my own launcher": AppleLauncher opens on its launcher builder
      if (exists(exe)) spawn(exe, builder === true ? ['--builder'] : [], { detached: true, stdio: 'ignore' }).unref()
    }
    app.quit()
  })
  ipcMain.handle('openLog', () => shell.showItemInFolder(LOG))
  ipcMain.handle('minimize', () => win?.minimize())
  ipcMain.handle('close', () => !installing && app.quit())

  if (SILENT && !DRY) return runSilent()
  createWindow()
})
app.on('window-all-closed', () => app.quit())
