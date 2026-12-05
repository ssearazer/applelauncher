import { app, dialog, type BrowserWindow } from 'electron'
import { appendFileSync, existsSync, readFileSync, renameSync, statSync } from 'node:fs'
import { homedir, release, userInfo } from 'node:os'
import { join } from 'node:path'
import { format } from 'node:util'
import { scrubReport } from '../shared/stability'
import * as siteAccount from './site-account'
import { getSettings, logsDir, setSettings } from './store'

/*
 * Reports about crashes of the launcher itself (not of the game), sent to the developer only with the player's consent.
 * A report holds the launcher and system version, the error and the last lines of the launcher's own log,
 * with the home folder, the user name, e-mails, codes and keys cut out. Nothing about accounts or nicknames is added.
 */

const LOG = 'launcher.log'
const PREV = 'launcher.prev.log'
const LOG_MAX = 512_000
let logFile = ''
let written = 0

/** The launcher's own log: what the main process prints goes to logs/launcher.log too; the previous run's log is kept as launcher.prev.log. */
export function startLog(): void {
  try {
    const dir = logsDir()
    logFile = join(dir, LOG)
    if (existsSync(logFile)) renameSync(logFile, join(dir, PREV))
  } catch {
    logFile = ''
    return
  }
  for (const level of ['log', 'warn', 'error'] as const) {
    const orig = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      orig(...args)
      if (!logFile || written > LOG_MAX) return
      try {
        const line = `${new Date().toISOString()} ${level === 'log' ? '' : level.toUpperCase() + ' '}${format(...args)}\n`
        written += line.length
        appendFileSync(logFile, line)
      } catch {
        /* a full disk must not break the launcher */
      }
    }
  }
}

const tail = (file: string, lines: number) => {
  try {
    const path = join(logsDir(), file)
    if (!existsSync(path) || statSync(path).size === 0) return ''
    return readFileSync(path, 'utf8').split('\n').slice(-lines - 1).join('\n')
  } catch {
    return ''
  }
}

const os = () => `${process.platform === 'win32' ? 'Windows' : process.platform} ${release()} ${process.arch}`
const userName = () => {
  try {
    return userInfo().username
  } catch {
    return ''
  }
}

export type CrashKind = 'error screen' | 'window' | 'unclean exit'
export interface CrashReport { version: string; os: string; kind: CrashKind; message: string; detail: string }

export function buildReport(kind: CrashKind, message: string, detail = ''): CrashReport {
  const clean = (s: string) => scrubReport(s, homedir(), userName())
  // after an unclean exit the log of that run is the previous one
  const log = tail(kind === 'unclean exit' ? PREV : LOG, 80)
  return {
    version: app.getVersion(),
    os: os(),
    kind,
    message: clean(message).slice(0, 400),
    detail: clean([detail, log && `--- launcher log ---\n${log}`].filter(Boolean).join('\n\n')).slice(-12_000)
  }
}

let asking = false

/**
 * Sends a report if the player allowed it; asks first when they have not chosen yet ("always" and "never" can be ticked in the question).
 * Resolves when the question is answered, so the offer to go back comes after it, not on top of it.
 */
export async function offerReport(win: BrowserWindow | undefined, report: CrashReport): Promise<void> {
  const choice = getSettings().crashReports
  if (choice === 'off' || asking) return
  if (choice !== 'on') {
    asking = true
    try {
      const ru = getSettings().language !== 'en'
      const o: Electron.MessageBoxOptions = {
        type: 'question',
        title: 'AppleLauncher',
        message: ru ? 'Отправить отчёт об ошибке разработчику?' : 'Send an error report to the developer?',
        detail: ru
          ? `Лаунчер столкнулся с ошибкой: ${report.message.slice(0, 160)}\n\nВ отчёт попадут версия лаунчера и системы, текст ошибки и последние строки журнала лаунчера. Имя пользователя, папки, e-mail, коды и аккаунты не отправляются.`
          : `The launcher ran into an error: ${report.message.slice(0, 160)}\n\nThe report holds the launcher and system version, the error text and the last lines of the launcher's log. Your user name, folders, e-mail, codes and accounts are not sent.`,
        buttons: ru ? ['Отправить', 'Не отправлять'] : ['Send', "Don't send"],
        checkboxLabel: ru ? 'Запомнить выбор' : 'Remember my choice',
        defaultId: 0,
        cancelId: 1,
        noLink: true
      }
      const { response, checkboxChecked } = await (win && !win.isDestroyed() ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o))
      if (checkboxChecked) setSettings({ crashReports: response === 0 ? 'on' : 'off' })
      if (response !== 0) return
    } finally {
      asking = false
    }
  }
  await send(report)
}

async function send(report: CrashReport): Promise<void> {
  if (!app.isPackaged && process.env.AL_SITE === undefined) {
    console.log('[crash-report] development: not sent', report.kind, report.message)
    return
  }
  try {
    const r = await siteAccount.api<{ id: number }>('crash', report, false)
    console.log(`[crash-report] sent #${r.id}`)
  } catch (e) {
    console.error('[crash-report] not sent', e instanceof Error ? e.message : String(e))
  }
}
