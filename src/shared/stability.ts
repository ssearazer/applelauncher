// Mini-fixes and rolling back after crashes: the decisions, kept pure so tests can run them in plain Node.
import { isBeta, isNewer, versionFromTag } from './pure.ts'

const parts = (v: string) => versionFromTag(v).split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0)

/** A mini-fix: 1.5.0 → 1.5.1. Same major and minor version, a higher patch, and no beta on either side. */
export function isPatchUpdate(from: string, to: string): boolean {
  if (!from || !to || isBeta(from) || isBeta(to) || !isNewer(to, from)) return false
  const [a1 = 0, a2 = 0] = parts(from)
  const [b1 = 0, b2 = 0] = parts(to)
  return a1 === b1 && a2 === b2
}

export interface Crash { version: string; at: number }
export interface StabilityState {
  /** the run that is going on now (or the last one, if it never finished cleanly) */
  session?: { version: string; started: number; clean: boolean }
  crashes: Crash[]
  /** versions that ran well on this computer: a clean exit or ten quiet minutes */
  good: string[]
  /** versions the player rolled back from: never offered or installed again by themselves */
  skip: string[]
  /** the player chose to stay: when, per version, so the question waits for new crashes */
  stayed: Record<string, number>
}

export const emptyStability = (): StabilityState => ({ crashes: [], good: [], skip: [], stayed: {} })

/** how many crashes of one version, within how long, make the launcher offer to go back */
export const CRASH_LIMIT = 2
export const CRASH_WINDOW = 48 * 3_600_000

/** Crashes of `version` that count: recent ones, after the player last chose to stay on it. */
export function recentCrashes(s: StabilityState, version: string, now: number): number {
  const since = Math.max(now - CRASH_WINDOW, s.stayed[version] ?? 0)
  return s.crashes.filter((c) => c.version === version && c.at > since).length
}

/**
 * The version to go back to: the newest one that ran well here and is older than the current one;
 * without such a version, the newest older stable release. Betas and skipped versions are never targets.
 */
export function rollbackTarget(current: string, good: string[], releases: string[], skip: string[] = []): string | undefined {
  const ok = (v: string) => !!v && isNewer(current, v) && !isBeta(v) && !skip.includes(v)
  const newest = (list: string[]) => list.filter(ok).sort((a, b) => (isNewer(a, b) ? -1 : isNewer(b, a) ? 1 : 0))[0]
  return newest(good) ?? newest(releases)
}

/** Opens a new run; an earlier run of the same version that never closed cleanly counts as a crash. */
/**
 * Opens a new run. An earlier run that never closed cleanly counts as a crash only when `fell` says it really fell
 * (a crash dump was written): closing the launcher from Task Manager, a power cut or signing out of Windows leaves none.
 */
export function beginSession(s: StabilityState, version: string, now: number, fell = true): StabilityState {
  const crashes = [...s.crashes]
  if (fell && s.session && !s.session.clean && s.session.version === version) crashes.push({ version, at: s.session.started })
  // only what still matters is kept
  return { ...s, crashes: crashes.filter((c) => now - c.at < 30 * 86_400_000).slice(-50), session: { version, started: now, clean: false } }
}

/**
 * Cuts out of a crash report whatever could point at the player: the home folder and the Windows user name,
 * e-mails, supporter codes and long tokens. The server does the same again.
 */
export function scrubReport(text: string, home = '', user = ''): string {
  let s = text
  if (home) s = s.split(home).join('~').split(home.replace(/\\/g, '/')).join('~')
  if (user && user.length > 2) s = s.replace(new RegExp(user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<user>')
  return s
    .replace(/ALS1-[A-Za-z0-9_-]+/g, '<code>')
    .replace(/sk-or-[\w.-]+/g, '<key>')
    .replace(/[\w.+-]+@[A-Za-z][\w-]*(\.[\w-]+)*\.[A-Za-z]{2,}\b/g, '<email>')
    // any …\Users\<name>\ or /home/<name>/, also inside URLs and mounted drives
    .replace(/([\\/](?:Users|home)[\\/]+)(?!<user>)[^\\/\s"'`]+/gi, '$1<user>')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '<token>')
}

export function markGood(s: StabilityState, version: string): StabilityState {
  return s.good.includes(version) ? s : { ...s, good: [...s.good, version].slice(-10) }
}
