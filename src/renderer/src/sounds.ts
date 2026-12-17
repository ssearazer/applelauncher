import type { SoundTheme } from '../../shared/types'

/*
 * Interface sounds (supporters). Synthesized with Web Audio, so there are no files to ship.
 * Cues: start (launch pressed), ready (the game is up), done (a download or import finished), error;
 * small actions: tick (a mod picked), pop (a folder made, mods copied), boost (the light-speed jump).
 */

export type Cue = 'start' | 'ready' | 'done' | 'error' | 'tick' | 'pop' | 'boost'

let theme: SoundTheme = 'off'
let ctx: AudioContext | undefined
let last = 0

export function setSoundTheme(v: SoundTheme) {
  theme = v
}

type Note = [freq: number, at: number, dur: number]
const SETS: Record<Exclude<SoundTheme, 'off'>, { wave: OscillatorType; gain: number; cues: Record<Cue, Note[]> }> = {
  // calm sine chimes
  soft: {
    wave: 'sine',
    gain: 0.12,
    cues: {
      start: [[523.25, 0, 0.35], [659.25, 0.09, 0.4]],
      ready: [[523.25, 0, 0.5], [659.25, 0.1, 0.5], [783.99, 0.2, 0.7]],
      done: [[783.99, 0, 0.3], [1046.5, 0.08, 0.45]],
      error: [[392, 0, 0.35], [311.13, 0.12, 0.5]],
      tick: [[1046.5, 0, 0.06]],
      pop: [[659.25, 0, 0.12], [987.77, 0.05, 0.18]],
      boost: [[392, 0, 0.25], [523.25, 0.12, 0.25], [783.99, 0.24, 0.3], [1046.5, 0.38, 0.6]]
    }
  },
  // bright glassy clinks, high and short
  glass: {
    wave: 'triangle',
    gain: 0.09,
    cues: {
      start: [[1318.51, 0, 0.25], [1975.53, 0.06, 0.3]],
      ready: [[1046.5, 0, 0.4], [1567.98, 0.08, 0.45], [2093, 0.16, 0.6]],
      done: [[1567.98, 0, 0.2], [2349.32, 0.05, 0.3]],
      error: [[880, 0, 0.25], [698.46, 0.1, 0.35]],
      tick: [[2093, 0, 0.05]],
      pop: [[1567.98, 0, 0.1], [2349.32, 0.04, 0.16]],
      boost: [[1046.5, 0, 0.2], [1318.51, 0.1, 0.2], [1567.98, 0.2, 0.25], [2093, 0.32, 0.5]]
    }
  },
  // 8-bit blips
  retro: {
    wave: 'square',
    gain: 0.045,
    cues: {
      start: [[440, 0, 0.08], [880, 0.08, 0.1]],
      ready: [[523.25, 0, 0.08], [659.25, 0.08, 0.08], [783.99, 0.16, 0.08], [1046.5, 0.24, 0.16]],
      done: [[987.77, 0, 0.07], [1318.51, 0.07, 0.12]],
      error: [[220, 0, 0.12], [164.81, 0.12, 0.2]],
      tick: [[1318.51, 0, 0.03]],
      pop: [[659.25, 0, 0.05], [1318.51, 0.05, 0.08]],
      boost: [[261.63, 0, 0.07], [392, 0.07, 0.07], [523.25, 0.14, 0.07], [783.99, 0.21, 0.07], [1046.5, 0.28, 0.2]]
    }
  }
}

export function cue(name: Cue, preview?: SoundTheme) {
  const v = preview ?? theme
  if (v === 'off') return
  const now = performance.now()
  // a launch error also shows an error toast: one sound is enough
  const small = name === 'tick' || name === 'pop'
  if (!preview && !small && now - last < 250) return
  if (!small) last = now
  try {
    ctx ??= new AudioContext()
    const set = SETS[v]
    const t0 = ctx.currentTime + 0.02
    for (const [freq, at, dur] of set.cues[name]) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = set.wave
      osc.frequency.value = freq
      g.gain.setValueAtTime(0.0001, t0 + at)
      g.gain.exponentialRampToValueAtTime(name === 'tick' ? set.gain * 0.45 : set.gain, t0 + at + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur)
      osc.connect(g).connect(ctx.destination)
      osc.start(t0 + at)
      osc.stop(t0 + at + dur + 0.05)
    }
  } catch {
    // no audio device: stay quiet
  }
}
