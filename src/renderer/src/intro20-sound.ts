/**
 * Sound of the 2.0 splash, synthesized (no files), following intro20.css step by step: rushing air and a rising hum on the jump,
 * a soft boom with glass on the flash, notes while the orbit is drawn, an airy chord for the name, odometer clicks,
 * a deep chord on "2.0" and sparkles on its shine. Returns a function that fades it out (used when the splash is skipped).
 */
export function playIntro20Sound(): () => void {
  try {
    const ac = new AudioContext()
    const T = ac.currentTime + 0.05
    const out = ac.createGain()
    out.gain.value = 0.5
    out.connect(ac.destination)
    const tone = (freq: number, at: number, peak: number, attack: number, decay: number, type: OscillatorType = 'sine', glide?: number) => {
      const o = ac.createOscillator()
      const g = ac.createGain()
      o.type = type
      o.frequency.setValueAtTime(freq, T + at)
      if (glide) o.frequency.exponentialRampToValueAtTime(glide, T + at + attack + decay)
      g.gain.setValueAtTime(0, T + at)
      g.gain.linearRampToValueAtTime(peak, T + at + attack)
      g.gain.exponentialRampToValueAtTime(0.0001, T + at + attack + decay)
      o.connect(g).connect(out)
      o.start(T + at)
      o.stop(T + at + attack + decay + 0.05)
    }
    const buf = ac.createBuffer(1, ac.sampleRate * 1.2, ac.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const noise = (at: number, dur: number, peak: number, from: number, to: number, q: number) => {
      const s = ac.createBufferSource()
      s.buffer = buf
      const f = ac.createBiquadFilter()
      f.type = 'bandpass'
      f.Q.value = q
      f.frequency.setValueAtTime(from, T + at)
      f.frequency.exponentialRampToValueAtTime(to, T + at + dur)
      const g = ac.createGain()
      g.gain.setValueAtTime(0, T + at)
      g.gain.linearRampToValueAtTime(peak, T + at + dur * 0.75)
      g.gain.linearRampToValueAtTime(0, T + at + dur)
      s.connect(f).connect(g).connect(out)
      s.start(T + at)
      s.stop(T + at + dur)
    }
    noise(0, 1.15, 0.5, 200, 3800, 1.4) // the jump
    tone(55, 0, 0.25, 1.0, 0.4, 'sawtooth', 110)
    tone(48, 1.05, 0.7, 0.01, 1.6) // the flash
    tone(1568, 1.05, 0.12, 0.005, 1.8)
    tone(2093, 1.12, 0.08, 0.005, 1.6)
    ;[880, 988, 1175, 1319].forEach((f, i) => tone(f, 1.45 + i * 0.17, 0.05, 0.02, 0.5)) // the orbit, back half
    ;[1319, 1568, 1760].forEach((f, i) => tone(f, 2.1 + i * 0.14, 0.05, 0.02, 0.45)) // and front half
    tone(2637, 2.55, 0.06, 0.005, 0.5) // leaf
    ;[262, 330, 392, 494].forEach((f) => tone(f, 2.72, 0.05, 0.7, 1.6, 'triangle')) // the name
    ;[3.95, 4.03, 4.12, 4.2].forEach((at) => noise(at, 0.05, 0.35, 2500, 2400, 6)) // odometer
    ;[65.4, 98, 130.8, 196, 261.6, 329.6, 392].forEach((f, i) => tone(f, 4.45, i < 2 ? 0.35 : 0.1, 0.03, 2.6, i < 2 ? 'sine' : 'triangle')) // 2.0
    tone(32.7, 4.45, 0.6, 0.02, 1.4)
    ;[2637, 3136, 3520, 4186].forEach((f, i) => tone(f, 5.1 + i * 0.09, 0.035, 0.005, 0.5)) // the shine
    ;[523, 659, 784].forEach((f) => tone(f, 5.45, 0.03, 0.5, 1.8, 'triangle'))

    let closed = false
    const close = () => {
      if (closed) return
      closed = true
      const now = ac.currentTime
      out.gain.cancelScheduledValues(now)
      out.gain.setValueAtTime(out.gain.value, now)
      out.gain.linearRampToValueAtTime(0.0001, now + 0.2)
      setTimeout(() => void ac.close().catch(() => undefined), 300)
    }
    setTimeout(close, 9000)
    return close
  } catch {
    return () => undefined
  }
}
