import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import type { GameSession } from '../shared/types'
import { readStore, writeJson } from './store'

/*
 * Every game session the launcher starts: when, how long, which profile, the server it was on and how much memory the
 * game used. It feeds the year recap and the session graph. Nothing of it leaves the computer.
 */

const FILE = 'sessions.json'
const KEEP = 3000
/** one memory sample every few seconds; a long session is thinned out so a record stays small */
const SAMPLE_MS = 5000
const MAX_POINTS = 240

let list: GameSession[] | undefined
const all = (): GameSession[] => (list ??= readStore<GameSession[]>(FILE, []).filter((s) => s && typeof s.at === 'number'))

export const sessions = (): GameSession[] => all()
export const lastSession = (): GameSession | undefined => all()[all().length - 1]

/** Resident memory of a process in MB, or undefined when it cannot be read. */
function memoryOf(pid: number): Promise<number | undefined> {
  if (process.platform === 'linux') {
    return readFile(`/proc/${pid}/status`, 'utf8').then(
      (s) => {
        const m = /VmRSS:\s+(\d+)\s+kB/.exec(s)
        return m ? Math.round(Number(m[1]) / 1024) : undefined
      },
      () => undefined
    )
  }
  if (process.platform !== 'win32') return Promise.resolve(undefined)
  return new Promise((resolve) => {
    // "javaw.exe","1234","Console","1","1 234 567 K": the last column is the working set
    execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 4000 }, (err, out) => {
      if (err) return resolve(undefined)
      const cols = out.trim().split('","')
      const kb = Number((cols[4] ?? '').replace(/[^\d]/g, ''))
      resolve(kb ? Math.round(kb / 1024) : undefined)
    })
  })
}

/** Halves the number of points by averaging neighbours, so a three-hour session still fits. */
const thin = (pts: number[]) => pts.reduce<number[]>((out, v, i) => (i % 2 ? (out[out.length - 1] = Math.round((out[out.length - 1] + v) / 2), out) : (out.push(v), out)), [])

let server = ''
/** the server the running game is on, read from its log ('' = single player or the menu) */
export function noteServer(address: string | null): void {
  if (address) server = address
}

/**
 * Starts recording a session. The returned function ends it (called once, when the game closes for any reason).
 */
export function begin(inst: { id: string; name: string; minecraft: string; loader: string }, pid: number | undefined, joined?: string): () => void {
  const at = Date.now()
  server = joined ?? ''
  const mem: number[] = []
  let step = SAMPLE_MS
  let sampling = false
  const timer = pid
    ? setInterval(() => {
        if (sampling) return
        sampling = true
        void memoryOf(pid).then((mb) => {
          sampling = false
          if (mb === undefined) return
          mem.push(mb)
          if (mem.length > MAX_POINTS) {
            mem.splice(0, mem.length, ...thin(mem))
            step *= 2
          }
        })
      }, SAMPLE_MS)
    : undefined
  let done = false
  return () => {
    if (done) return
    done = true
    if (timer) clearInterval(timer)
    const dur = Date.now() - at
    if (dur < 15_000) return // a game that failed to start is not a session
    const rec: GameSession = { at, dur, instanceId: inst.id, name: inst.name, minecraft: inst.minecraft, loader: inst.loader, ...(server ? { server } : {}), ...(mem.length ? { mem, memStep: step, memPeak: Math.max(...mem) } : {}) }
    const next = [...all(), rec].slice(-KEEP)
    list = next
    try {
      writeJson(FILE, next)
    } catch {
      // the disk is full: the session is lost, the game is not affected
    }
  }
}
