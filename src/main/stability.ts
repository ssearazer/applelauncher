import { app, crashReporter, dialog, type BrowserWindow } from 'electron'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CRASH_LIMIT, beginSession, emptyStability, markGood, recentCrashes, rollbackTarget, type StabilityState } from '../shared/stability'
import { errorText } from '../shared/pure'
import { getSettings, readStore, writeJson } from './store'
import * as updater from './updater'
import { buildReport, offerReport, type CrashKind } from './crash-report'

/*
 * Crashes of the launcher and the offer to go back to a version that worked.
 * A run that never closed cleanly in its first ten minutes, a crashed window and an error screen in the window each count once per run;
 * after CRASH_LIMIT such runs of one version within two days the launcher asks whether to install the previous version.
 * Works in the installed launcher only (AL_STABILITY_TEST=1 turns it on in development, where nothing is really installed).
 */

const FILE = 'stability.json'
const QUIET_MS = 10 * 60_000
const testing = process.env.AL_STABILITY_TEST === '1'
const enabled = () => app.isPackaged || testing

let state: StabilityState = emptyStability()
let crashedThisRun = false
let asking = false
let getWin: () => BrowserWindow | undefined = () => undefined
let runJob: (fn: (p: (p: number, detail?: string) => void) => Promise<void>) => Promise<void> = (fn) => fn(() => undefined)

const load = (): StabilityState => ({ ...emptyStability(), ...readStore<Partial<StabilityState>>(FILE, {}) })
const save = () => {
  try {
    writeJson(FILE, state)
  } catch (e) {
    console.error('[stability]', errorText(e))
  }
}
const en = () => getSettings().language === 'en'
const version = () => app.getVersion()
const times = (n: number) => (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? `${n} раза` : `${n} раз`)

/** Crash dumps are written from here on; nothing is uploaded. Call before the app is ready. */
export function watchCrashes(): void {
  try {
    crashReporter.start({ uploadToServer: false })
  } catch (e) {
    console.error('[stability] crash reporter', errorText(e))
  }
}

/** True when a crash dump appeared after `since`: the previous run really fell instead of being closed from outside. */
function dumpSince(since: number): boolean {
  const walk = (dir: string, depth: number): boolean => {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return false
    }
    for (const n of names) {
      const p = join(dir, n)
      try {
        const st = statSync(p)
        if (st.isDirectory() ? depth < 3 && walk(p, depth + 1) : n.toLowerCase().endsWith('.dmp') && st.mtimeMs >= since) return true
      } catch {
        /* gone meanwhile */
      }
    }
    return false
  }
  return walk(app.getPath('crashDumps'), 0)
}

/** At start-up: opens this run, counts an earlier unclean one, and asks about going back if this version keeps failing. */
export function start(opts: { win: () => BrowserWindow | undefined; job: typeof runJob }): void {
  getWin = opts.win
  runJob = opts.job
  if (!enabled()) return
  const before = load()
  // a run killed from Task Manager also never closes cleanly; only one that left a crash dump counts
  const fell = !!before.session && !before.session.clean && dumpSince(before.session.started)
  state = beginSession(before, version(), Date.now(), fell)
  save()
  const unclean = state.crashes.length > before.crashes.filter((c) => Date.now() - c.at < 30 * 86_400_000).length
  // ten quiet minutes: the version works here, and closing it later by any means is not a crash
  setTimeout(() => {
    if (state.session) state.session.clean = true
    state = markGood(state, version())
    save()
  }, QUIET_MS).unref()
  const shaky = recentCrashes(state, version(), Date.now()) >= CRASH_LIMIT
  if (!unclean && !shaky) return
  // after the window is up: first the report (if the last run fell), then the offer to go back
  setTimeout(async () => {
    if (unclean) await offerReport(getWin(), buildReport('unclean exit', `The launcher closed unexpectedly (v${version()})`))
    if (shaky) await offer(false)
  }, 4000)
}

/** The launcher closes normally. */
export function cleanExit(): void {
  if (!enabled() || !state.session) return
  state.session.clean = true
  if (!crashedThisRun) state = markGood(state, version())
  save()
}

/** The window crashed or showed its error screen. Counted once per run. */
export function crashed(kind: CrashKind, message: string, detail = ''): void {
  console.error(`[stability] ${kind}: ${message}`, detail.slice(0, 500))
  if (!enabled() || crashedThisRun) return
  crashedThisRun = true
  // the session no longer counts as a crash on its own when it closes, this record does
  if (state.session) state.session.clean = true
  state.crashes.push({ version: version(), at: Date.now() })
  state.good = state.good.filter((v) => v !== version())
  save()
  const report = buildReport(kind, message, detail)
  void offerReport(getWin(), report).then(() => {
    if (recentCrashes(state, version(), Date.now()) >= CRASH_LIMIT) return offer(false)
  })
}

/**
 * Asks whether to go back to an earlier version. `asked`: the player pressed the button on the error screen,
 * so the question comes even before the crash limit and says so when there is nothing to go back to.
 */
export async function offer(asked: boolean): Promise<void> {
  if (asking || !enabled()) return
  asking = true
  try {
    const cur = version()
    let older: string[] = []
    try {
      older = await updater.olderReleases()
    } catch (e) {
      console.error('[stability] releases', errorText(e))
    }
    const target = rollbackTarget(cur, state.good, older, state.skip)
    const ru = !en()
    const win = getWin()
    const box = (o: Electron.MessageBoxOptions) => (win && !win.isDestroyed() ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o))
    if (!target || process.platform !== 'win32') {
      if (asked)
        await box({
          type: 'info',
          title: 'AppleLauncher',
          message: ru ? 'Вернуться к прошлой версии сейчас нельзя' : 'Going back is not possible right now',
          detail: process.platform !== 'win32'
            ? ru ? 'Прошлую версию можно скачать со страницы релизов на GitHub.' : 'Earlier versions can be downloaded from the releases page on GitHub.'
            : ru ? 'Не нашлось более ранней версии с проверенным установщиком. Проверьте интернет и попробуйте ещё раз.' : 'No earlier version with a verified installer was found. Check your connection and try again.'
        })
      return
    }
    const n = recentCrashes(state, cur, Date.now())
    const known = state.good.includes(target)
    const { response } = await box({
      type: 'warning',
      title: 'AppleLauncher',
      message: ru ? `Версия ${cur} работает нестабильно` : `Version ${cur} is not running well`,
      detail: [
        asked ? (ru ? 'Лаунчер столкнулся с ошибкой.' : 'The launcher ran into an error.') : ru ? `Лаунчер падал ${times(n)} за последние двое суток.` : `The launcher crashed ${n} times in the last two days.`,
        known
          ? ru ? `Можно вернуться к версии ${target}, которая работала у вас без сбоев.` : `You can go back to version ${target}, which ran fine on this computer.`
          : ru ? `Можно вернуться к предыдущей стабильной версии ${target}.` : `You can go back to the previous stable version ${target}.`,
        ru ? 'Профили, миры, аккаунты и настройки останутся на месте. Версию ' + cur + ' лаунчер больше не будет ставить сам.' : `Profiles, worlds, accounts and settings stay. The launcher will not install ${cur} by itself again.`
      ].join('\n\n'),
      buttons: ru ? [`Вернуться к ${target}`, 'Остаться на ' + cur] : [`Go back to ${target}`, `Stay on ${cur}`],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    if (response !== 0) {
      // asked again only after new crashes
      state.stayed[cur] = Date.now()
      save()
      return
    }
    if (!state.skip.includes(cur)) state.skip = [...state.skip, cur].slice(-20)
    // the version being left is not 'good' when it closes now
    crashedThisRun = true
    state.good = state.good.filter((v) => v !== cur)
    save()
    if (!app.isPackaged) {
      console.log(`[stability] test mode: would install ${target} now`)
      return
    }
    try {
      await runJob((p) => updater.rollbackTo(target, p))
    } catch (e) {
      state.skip = state.skip.filter((v) => v !== cur)
      save()
      dialog.showErrorBox('AppleLauncher', (ru ? 'Не удалось вернуться к прошлой версии: ' : 'Could not go back to the earlier version: ') + errorText(e))
    }
  } finally {
    asking = false
  }
}
