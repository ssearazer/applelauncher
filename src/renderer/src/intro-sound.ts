/** What the sound has to follow: the moment the name starts to unfold and the moment each letter appears (seconds from the start). */
export interface IntroTimeline { nameAt: number; letters: number[] }

// G major pentatonic, rising: one note per letter, so the name "plays" as it is typed
const SCALE = [392, 440, 493.88, 587.33, 659.25, 783.99, 880, 987.77, 1174.66, 1318.51, 1567.98, 1760, 1975.53]

/**
 * Quiet synthesized sound for the launch animation (no audio file: nothing to bundle). Every level stays low.
 * The sounds follow the animation step by step: the apple, the orbiting line, the stem, the leaf, the unfolding name,
 * a soft key-press for each letter and a calm chord when the name is complete.
 * Returns a function that fades the sound out (used when the intro is skipped).
 */
export function playIntroSound(tl: IntroTimeline): () => void {
  try {
    const ctx = new AudioContext()
    const t0 = ctx.currentTime + 0.05
    const master = ctx.createGain()
    master.gain.value = 0.5
    master.connect(ctx.destination)

    const tone = (freq: number, at: number, peak: number, decay: number, type: OscillatorType = 'sine', attack = 0.04) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = type
      osc.frequency.value = freq
      g.gain.setValueAtTime(0.0001, t0 + at)
      g.gain.exponentialRampToValueAtTime(peak, t0 + at + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + decay)
      osc.connect(g).connect(master)
      osc.start(t0 + at)
      osc.stop(t0 + at + decay + 0.05)
    }

    // one second of white noise, reused by the sweeps and the key clicks
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const nd = noiseBuf.getChannelData(0)
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
    const sweep = (at: number, dur: number, from: number, to: number, peak: number, q = 3) => {
      const src = ctx.createBufferSource()
      src.buffer = noiseBuf
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.Q.value = q
      bp.frequency.setValueAtTime(from, t0 + at)
      bp.frequency.exponentialRampToValueAtTime(to, t0 + at + dur)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t0 + at)
      g.gain.exponentialRampToValueAtTime(peak, t0 + at + dur * 0.45)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur)
      src.connect(bp).connect(g).connect(master)
      src.start(t0 + at)
      src.stop(t0 + at + dur + 0.1)
    }
    const click = (at: number, peak: number) => {
      const src = ctx.createBufferSource()
      src.buffer = noiseBuf
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 3500
      const g = ctx.createGain()
      g.gain.setValueAtTime(peak, t0 + at)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.02)
      src.connect(hp).connect(g).connect(master)
      src.start(t0 + at, Math.random() * 1.5)
      src.stop(t0 + at + 0.03)
    }

    // 1. the apple appears: a soft low thump with two warm notes on top
    const thump = ctx.createOscillator()
    const tg = ctx.createGain()
    thump.frequency.setValueAtTime(170, t0 + 0.1)
    thump.frequency.exponentialRampToValueAtTime(55, t0 + 0.45)
    tg.gain.setValueAtTime(0.0001, t0 + 0.1)
    tg.gain.exponentialRampToValueAtTime(0.07, t0 + 0.14)
    tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55)
    thump.connect(tg).connect(master)
    thump.start(t0 + 0.1)
    thump.stop(t0 + 0.6)
    tone(392, 0.1, 0.05, 0.9)
    tone(587.33, 0.14, 0.025, 0.8)

    // 2. the line orbits the apple: a filtered sweep for the back half and a brighter one for the front half
    sweep(0.55, 1.15, 500, 2600, 0.018)
    sweep(1.05, 0.65, 900, 3400, 0.01, 5)

    // 3. the stem draws: a tiny wooden tick
    tone(880, 1.5, 0.025, 0.14, 'triangle', 0.005)
    click(1.5, 0.02)

    // 4. the leaf grows: a small bright chime
    tone(1318.5, 1.75, 0.03, 1.1)
    tone(1760, 1.82, 0.018, 1.0)

    // 5. the apple slides aside and the name unfolds: a soft downward whoosh
    sweep(tl.nameAt, 0.95, 2200, 500, 0.014, 2)

    // 6. every letter: a click and a short plucked note, climbing the scale (a little quieter as it gets higher)
    tl.letters.forEach((at, i) => {
      const when = at + 0.08
      const note = SCALE[Math.min(i, SCALE.length - 1)]
      const peak = 0.026 - i * 0.0008
      click(when, 0.012)
      tone(note, when, peak, 0.32, 'triangle', 0.006)
      tone(note * 2, when, peak * 0.3, 0.2, 'sine', 0.006)
    })

    // 7. the name is complete: a calm resolving chord
    const end = (tl.letters.at(-1) ?? tl.nameAt) + 0.2
    ;[[392, 0.03], [587.33, 0.02], [783.99, 0.02], [987.77, 0.014]].forEach(([f, p], i) => tone(f, end + i * 0.03, p, 0.95, 'sine', 0.06))

    let closed = false
    const close = () => {
      if (closed) return
      closed = true
      const now = ctx.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(0.0001, now + 0.2)
      setTimeout(() => void ctx.close().catch(() => undefined), 300)
    }
    setTimeout(close, (end + 2) * 1000)
    return close
  } catch {
    /* audio is optional */
    return () => undefined
  }
}
