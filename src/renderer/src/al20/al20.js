// AppleLauncher 2.0: the splash and the "what's new" clips. Plain DOM, no libraries, so the same file runs in the launcher
// (imported by Intro20.tsx and WhatsNew20.tsx) and on the site's download page (scripts/export-al20.mjs copies it there).
// Styles: al20.css. Every time below is seconds from the start of the splash or of one clip.

const APPLE = 'M32 23C27 19.6 18.5 20.2 17 28.5 15.6 37 20.5 46.6 25.8 49.2 28.2 50.3 30 49.4 32 49.4S35.8 50.3 38.2 49.2C43.5 46.6 48.4 37 47 28.5 45.5 20.2 37 19.6 32 23Z'
const STEM = 'M32 23C32 19.6 32.8 17.2 34.6 15.2'
const LEAF = 'M34 18.4C35.6 14.4 39.6 12.9 43.6 13.8 42.3 17.6 38.2 19.4 34 18.4Z'
const LOGO = `<svg class="i2-logo" viewBox="0 0 64 64"><defs><linearGradient id="i2-fruit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#b8bccb"/></linearGradient></defs>
<g transform="rotate(-16 32 37)"><path class="i2-ring back" d="M10 37A22 6 0 0 1 54 37" pathLength="1" stroke-opacity=".45"/></g>
<path class="i2-apple" d="${APPLE}" fill="url(#i2-fruit)"/><path class="i2-stem" d="${STEM}" pathLength="1"/><path class="i2-leaf" d="${LEAF}" fill="#e8e9ef"/>
<g transform="rotate(-16 32 37)"><path class="i2-ring front" d="M54 37A22 6 0 0 1 10 37" pathLength="1"/></g></svg>`

/** How long the splash runs before what follows it shows (its own fade-out starts at 7.1 s). */
export const SPLASH_END = 7.6

const node = (html) => {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}

/* ---------- the splash ---------- */

/** The owner's profile sky from the site: a jump to light speed (~1.1 s, then it settles), twinkling stars, falling stars. */
function sky(canvas) {
  const g = canvas.getContext('2d')
  if (!g) return () => undefined
  let w = 0, ht = 0, dpr = 1, raf = 0, t0 = -1, next = 1600
  let stars = [], falls = []
  const warp = Array.from({ length: 420 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() * 0.9 + 0.1 }))
  const size = () => {
    dpr = Math.min(devicePixelRatio || 1, 2)
    w = canvas.clientWidth || innerWidth
    ht = canvas.clientHeight || innerHeight
    canvas.width = w * dpr
    canvas.height = ht * dpr
    stars = Array.from({ length: Math.min(600, Math.round((w * ht) / 2600)) }, () => ({ x: Math.random() * w, y: Math.random() * ht, r: Math.random() * 1.2 + 0.25, p: Math.random() * 6.28, s: Math.random() * 0.02 + 0.004 }))
  }
  const fall = () => {
    const ang = Math.PI * (0.18 + Math.random() * 0.1), sp = 9 + Math.random() * 6
    falls.push({ x: Math.random() * w * 0.9 + w * 0.2, y: -20 + Math.random() * ht * 0.3, vx: -Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1, len: 90 + Math.random() * 180 })
  }
  const draw = (t) => {
    if (t0 < 0) t0 = t
    const age = t - t0
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, ht)
    if (age < 1700) {
      const cx = w / 2, cy = ht / 2, f = Math.max(w, ht) * 0.5
      const out = age > 1100 ? 1 - (age - 1100) / 600 : 1
      const speed = age < 1100 ? 0.012 + (age / 1100) * 0.034 : 0.046 * out
      g.lineCap = 'round'
      for (const p of warp) {
        const px = cx + (p.x / p.z) * f, py = cy + (p.y / p.z) * f
        p.z -= speed
        if (p.z <= 0.02) {
          p.x = Math.random() * 2 - 1
          p.y = Math.random() * 2 - 1
          p.z = 1
          continue
        }
        g.globalAlpha = Math.min(1, (1 - p.z) * 1.4) * out
        g.strokeStyle = p.z < 0.3 ? '#fff' : '#b9c6ff'
        g.lineWidth = (1 - p.z) * 2.2
        g.beginPath()
        g.moveTo(px, py)
        g.lineTo(cx + (p.x / p.z) * f, cy + (p.y / p.z) * f)
        g.stroke()
      }
    }
    const fade = Math.min(1, Math.max(0, (age - 1000) / 700))
    for (const st of stars) {
      g.globalAlpha = Math.max(0.08, 0.45 + 0.55 * Math.sin(st.p + t * st.s * 0.06)) * fade
      g.fillStyle = st.r > 1.1 ? '#fff6dc' : '#dfe6ff'
      g.beginPath()
      g.arc(st.x, st.y, st.r, 0, 6.29)
      g.fill()
    }
    if (age > next) {
      fall()
      if (Math.random() < 0.3) fall()
      next = age + 700 + Math.random() * 1600
    }
    for (const fl of falls) {
      fl.x += fl.vx
      fl.y += fl.vy
      fl.life -= 0.009
      const k = Math.hypot(fl.vx, fl.vy), tx = fl.x - (fl.vx / k) * fl.len, ty = fl.y - (fl.vy / k) * fl.len
      const gr = g.createLinearGradient(fl.x, fl.y, tx, ty)
      gr.addColorStop(0, `rgba(255,255,255,${fl.life})`)
      gr.addColorStop(0.2, `rgba(190,205,255,${fl.life * 0.6})`)
      gr.addColorStop(1, 'rgba(120,140,255,0)')
      g.globalAlpha = 1
      g.strokeStyle = gr
      g.lineWidth = 1.6
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(fl.x, fl.y)
      g.lineTo(tx, ty)
      g.stroke()
      g.fillStyle = `rgba(255,255,255,${fl.life})`
      g.beginPath()
      g.arc(fl.x, fl.y, 1.8, 0, 6.29)
      g.fill()
    }
    falls = falls.filter((fl) => fl.life > 0 && fl.x > -300 && fl.y < ht + 300)
    raf = requestAnimationFrame(draw)
  }
  size()
  addEventListener('resize', size)
  raf = requestAnimationFrame(draw)
  return () => {
    cancelAnimationFrame(raf)
    removeEventListener('resize', size)
  }
}

/** Synthesized sounds (no files). Each returns a function that fades it out. */
function audio() {
  const ac = new AudioContext()
  const out = ac.createGain()
  out.gain.value = 0.5
  out.connect(ac.destination)
  const T = () => ac.currentTime + 0.05
  const tone = (t0, freq, at, peak, attack, decay, type = 'sine', glide) => {
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t0 + at)
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t0 + at + attack + decay)
    g.gain.setValueAtTime(0, t0 + at)
    g.gain.linearRampToValueAtTime(peak, t0 + at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + attack + decay)
    o.connect(g).connect(out)
    o.start(t0 + at)
    o.stop(t0 + at + attack + decay + 0.05)
  }
  const buf = ac.createBuffer(1, ac.sampleRate * 1.2, ac.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const noise = (t0, at, dur, peak, from, to, q) => {
    const s = ac.createBufferSource()
    s.buffer = buf
    const f = ac.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = q
    f.frequency.setValueAtTime(from, t0 + at)
    f.frequency.exponentialRampToValueAtTime(to, t0 + at + dur)
    const g = ac.createGain()
    g.gain.setValueAtTime(0, t0 + at)
    g.gain.linearRampToValueAtTime(peak, t0 + at + dur * 0.75)
    g.gain.linearRampToValueAtTime(0, t0 + at + dur)
    s.connect(f).connect(g).connect(out)
    s.start(t0 + at)
    s.stop(t0 + at + dur)
  }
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
  return { T, tone, noise, close }
}

/** The splash score: rushing air and a hum on the jump, a boom with glass on the flash, notes for the orbit, a chord for the name, odometer clicks, a deep chord on "2.0", sparkles. */
export function splashSound() {
  try {
    const { T, tone, noise, close } = audio()
    const t = T()
    noise(t, 0, 1.15, 0.5, 200, 3800, 1.4)
    tone(t, 55, 0, 0.25, 1.0, 0.4, 'sawtooth', 110)
    tone(t, 48, 1.05, 0.7, 0.01, 1.6)
    tone(t, 1568, 1.05, 0.12, 0.005, 1.8)
    tone(t, 2093, 1.12, 0.08, 0.005, 1.6)
    ;[880, 988, 1175, 1319].forEach((f, i) => tone(t, f, 1.45 + i * 0.17, 0.05, 0.02, 0.5))
    ;[1319, 1568, 1760].forEach((f, i) => tone(t, f, 2.1 + i * 0.14, 0.05, 0.02, 0.45))
    tone(t, 2637, 2.55, 0.06, 0.005, 0.5)
    ;[262, 330, 392, 494].forEach((f) => tone(t, f, 2.72, 0.05, 0.7, 1.6, 'triangle'))
    ;[3.95, 4.03, 4.12, 4.2].forEach((at) => noise(t, at, 0.05, 0.35, 2500, 2400, 6))
    ;[65.4, 98, 130.8, 196, 261.6, 329.6, 392].forEach((f, i) => tone(t, f, 4.45, i < 2 ? 0.35 : 0.1, 0.03, 2.6, i < 2 ? 'sine' : 'triangle'))
    tone(t, 32.7, 4.45, 0.6, 0.02, 1.4)
    ;[2637, 3136, 3520, 4186].forEach((f, i) => tone(t, f, 5.1 + i * 0.09, 0.035, 0.005, 0.5))
    ;[523, 659, 784].forEach((f) => tone(t, f, 5.45, 0.03, 0.5, 1.8, 'triangle'))
    setTimeout(close, 9000)
    return close
  } catch {
    return () => undefined
  }
}

/**
 * The 2.0 splash in `host`: the jump to light speed and the flash from the site's owner profile, then the apple comes out of the
 * flash and its orbit is drawn by light, the name gathers, "1.9" rolls over to "2.0", which grows and lights up, and the tagline.
 * Returns a function that removes it.
 */
export function playSplash(host, { en = false } = {}) {
  const root = node(`<div class="i2"><canvas></canvas><div class="i2-glow"></div><div class="i2-stage">${LOGO}
<div class="i2-word">Apple<i>Launcher</i></div>
<div class="i2-ver"><div class="i2-wave"></div><div class="i2-num"><span class="i2-col d1"><span><b>1</b><b>2</b></span></span><span class="i2-dot">.</span><span class="i2-col d2"><span><b>9</b><b>0</b></span></span></div><div class="i2-gloss">2.0</div></div>
<div class="i2-tag">${en ? 'Build your own launcher' : 'Собери свой лаунчер'}</div></div><div class="i2-flash"></div></div>`)
  host.append(root)
  const stop = sky(root.querySelector('canvas'))
  return () => {
    stop()
    root.remove()
  }
}

/* ---------- what's new: the clips ---------- */

const NAME = 'CraftLand'
const at = (t) => `--t:${t}s`
const typed = (from, step) => [...NAME].map((c, i) => `<span class="w20-ch" style="${at(from + i * step)}">${c}</span>`).join('')
const win = (title, body) => `<div class="w20-win"><div class="w20-tb"><i></i><i></i><i></i><span>${title}</span></div><div class="w20-body">${body}</div></div>`
const box = (x, y, w, h, extra = '') => `left:${x}px;top:${y}px;width:${w}px;${h ? `height:${h}px;` : ''}${extra}`
const CURSOR = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2.5 20 12l-7.2 1.6L9.2 21z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>'

/** A mini launcher in one of three designs, drawn at 480×340. */
function mini(kind, ru) {
  const play = ru ? 'Играть' : 'Play'
  if (kind === 0)
    return `<div class="w20-mini" style="--bg:#12121c;--a:#7c6cff;--b:#3b2fa8"><div class="side" style="width:56px">${[1, 0, 0, 0, 0].map((on) => `<i class="dot${on ? ' on' : ''}" style="width:26px;height:26px"></i>`).join('')}</div>
<div class="hero" style="${box(76, 20, 384, 170)}"></div><div class="nm" style="left:98px;top:42px;font-size:28px">${NAME}</div>
<div class="play" style="${box(76, 206, 140, 44)}">${play}</div>${[0, 1, 2].map((i) => `<div class="tile" style="${box(76 + i * 130, 268, 120, 52)}"></div>`).join('')}</div>`
  if (kind === 1)
    return `<div class="w20-mini" style="--bg:#0d1512;--a:#22c55e;--b:#0f766e"><div class="tabs" style="height:46px;gap:10px;padding:0 18px">${[1, 0, 0, 0].map((on) => `<i class="tab${on ? ' on' : ''}" style="width:70px;height:24px"></i>`).join('')}</div>
<div class="hero" style="${box(20, 64, 440, 150)}"></div><div class="nm" style="left:42px;top:88px;font-size:28px">${NAME}</div>
<div class="play" style="${box(20, 228, 160, 44)}">${play}</div>${[0, 1, 2, 3].map((i) => `<div class="tile" style="${box(20 + i * 113, 286, 101, 40)}"></div>`).join('')}</div>`
  return `<div class="w20-mini" style="--bg:#170f0b;--a:#f97316;--b:#db2777"><div class="hero" style="${box(20, 20, 440, 230)}"></div>
<div class="nm" style="left:0;right:0;top:70px;text-align:center;font-size:34px">${NAME}</div><div class="play" style="${box(170, 140, 140, 44)}">${play}</div>
<div class="dock" style="bottom:18px;gap:12px;padding:9px 14px">${[0, 0, 1, 0, 0].map((on) => `<i class="${on ? 'on' : ''}" style="width:32px;height:32px"></i>`).join('')}</div></div>`
}

/** Each clip: its length, the cursor's path [time, x, y] with clicks at the given times, and the window. */
function clips(en) {
  const L = (ru, eng) => (en ? eng : ru)
  return [
    {
      len: 6,
      kicker: L('Новое в 2.0', 'New in 2.0'),
      title: L('Свой лаунчер за 5 минут', 'Your own launcher in 5 minutes'),
      cap: L('Открой «Конструктор лаунчера», впиши название и выбери иконку. Программировать не нужно.', 'Open the Launcher builder, type a name and pick an icon. No coding.'),
      path: [[0, 600, 330], [0.5, 560, 300], [2.3, 231, 169], [3.3, 231, 169], [3.9, 292, 349], [6, 292, 349]],
      clicks: [2.5, 4.05],
      body: `<div class="w20-lbl" style="${box(32, 28, 200)}">${L('Название', 'Name')}</div>
<div class="w20-field" style="${box(32, 50, 320, 44)}">${typed(0.5, 0.13)}<i class="caret"></i></div>
<div class="w20-lbl" style="${box(32, 120, 200)}">${L('Иконка', 'Icon')}</div>
${['✦', '◆', '●', '▲', '★', '■'].map((c, i) => `<div class="w20-ico w20-tile w20-g${[2, 4, 1, 3, 5, 6][i]}${i === 3 ? ' pick' : ''}" style="${box(32 + i * 58, 144, 50, 50, at(2.55))}">${c}</div>`).join('')}
<div class="w20-btn ghost" style="${box(32, 330, 180, 38)}">${L('Назад', 'Back')}</div>
<div class="w20-btn w20-press" style="${box(232, 330, 120, 38, at(4.05))}">${L('Дальше', 'Next')}</div>
<div class="w20-card" style="${box(400, 24, 290, 344)};display:flex;flex-direction:column;align-items:center;padding-top:44px">
  <div style="position:relative;width:96px;height:96px"><div class="w20-ico w20-g6" style="position:absolute;inset:0;font-size:40px;opacity:.5">?</div><div class="w20-ico w20-g3 w20-later" style="position:absolute;inset:0;font-size:40px;${at(2.6)}">▲</div></div>
  <div style="margin-top:22px;height:34px;font-size:28px;font-weight:700">${typed(0.5, 0.13)}</div>
  <div style="margin-top:6px;font-size:13px;color:#8d93ad">${L('Лаунчер для Minecraft', 'Minecraft launcher')}</div>
  <div class="w20-btn" style="margin-top:34px;width:180px;background:#f97316">${L('Играть', 'Play')}</div></div>`
    },
    {
      len: 6,
      kicker: L('Дизайн', 'Design'),
      title: L('Дизайн — из готовых вариантов', 'Pick a design from ready-made looks'),
      cap: L('Меню сбоку, сверху или док внизу, цвета и шрифты. Нравится — жми, лаунчер сразу меняется.', 'Side menu, top tabs or a dock, colors and fonts. Click one and the launcher changes right away.'),
      path: [[0, 620, 360], [0.4, 600, 330], [1.5, 97, 190], [2.2, 97, 190], [3.4, 97, 306], [6, 97, 306]],
      clicks: [1.7, 3.6],
      body: `${[0, 1, 2].map((k) => `<div class="w20-card w20-var" style="${box(28, 24 + k * 116, 138, 100)};animation:${['w20-unsel .25s ease-out 1.7s both', 'w20-sel .25s ease-out 1.7s both, w20-unsel .25s ease-out 3.6s forwards', 'w20-sel .25s ease-out 3.6s both'][k]}">
  <div style="position:absolute;left:4px;top:4px;width:480px;height:340px;transform:scale(.2708);transform-origin:0 0">${mini(k, !en)}</div></div>`).join('')}
<div class="w20-card" style="${box(196, 24, 496, 348)}"><div style="position:absolute;left:8px;top:4px;width:480px;height:340px">
  <div class="w20-layer first" style="position:absolute;inset:0;${at(1.75)}">${mini(0, !en)}</div>
  <div class="w20-layer" style="position:absolute;inset:0;--t:1.75s;--len:2.05s">${mini(1, !en)}</div>
  <div class="w20-layer last" style="position:absolute;inset:0;${at(3.65)}">${mini(2, !en)}</div></div></div>`
    },
    {
      len: 6.6,
      kicker: L('Старт', 'Start'),
      title: L('Своя стартовая анимация', 'Your own start animation'),
      cap: L('Лаунчер открывается с твоим названием и иконкой. Стиль анимации выбираешь ты.', 'The launcher opens with your name and icon, in the animation style you choose.'),
      body: (() => {
        const styles = [
          [L('Появление', 'Reveal'), 'w20-reveal', 'w20-iconfade'],
          [L('Зум', 'Zoom'), 'w20-zoom', 'w20-iconzoom'],
          [L('Печать', 'Typing'), 'w20-type', 'w20-iconfade'],
          [L('Блоки', 'Blocks'), 'w20-drop', 'w20-iconfade']
        ]
        const t0 = (i) => 0.3 + i * 1.5
        const len = (i) => (i === 3 ? 1.9 : 1.5)
        return `${styles.map(([n], i) => `<div class="w20-chip" style="${box(28, 34 + i * 62, 180, 48)}--t:${t0(i)}s;--len:${len(i)}s"><b>${i + 1}</b>${n}</div>`).join('')}
<div class="w20-screen" style="${box(232, 20, 460, 356)}">${styles.map(([, fx, ifx], i) => {
          const s = t0(i)
          const icon = `<div class="w20-ico w20-g3" style="width:${i === 2 ? 56 : 80}px;height:${i === 2 ? 56 : 80}px;font-size:${i === 2 ? 24 : 34}px;animation:${i === 3 ? 'w20-drop' : ifx} .6s cubic-bezier(.2,.8,.2,1) ${s + 0.05}s both;--r:-10deg">▲</div>`
          const letters = [...NAME].map((c, j) => `<span class="w20-l" style="--fx:${fx};--t:${(s + 0.25 + j * (i === 2 ? 0.08 : 0.06)).toFixed(2)}s;--r:${j % 2 ? 12 : -12}deg">${c}</span>`).join('')
          const name = `<div style="font-size:40px;font-weight:${i === 3 ? 800 : 700};letter-spacing:-.01em;${i === 2 ? 'font-family:Cascadia Mono,Consolas,monospace;font-weight:500' : ''}${i === 3 ? 'text-shadow:0 4px 0 #f9731699' : ''}">${i === 2 ? '<span style="opacity:.5;margin-right:12px">&gt;</span>' : ''}${letters}</div>`
          return `<div class="w20-layer${i === 1 || i === 2 || i === 3 ? ' col' : ''}" style="--t:${s}s;--len:${len(i)}s">${i === 1 ? `<span class="w20-wave" style="--t:${s + 0.2}s;background:#f97316"></span>` : ''}${icon}${name}</div>`
        }).join('')}</div>`
      })()
    },
    {
      len: 6.2,
      kicker: L('Основа', 'Engine'),
      title: L('Electron, Rust, Python или C++', 'Electron, Rust, Python or C++'),
      cap: L('Лёгкий лаунчер на Rust или C++ весит пару мегабайт. Исходный код лежит рядом — его можно менять.', 'A Rust or C++ launcher weighs a couple of megabytes. The source code comes with it, so you can change it.'),
      body: (() => {
        const e = [
          ['Electron', '~100 МБ', L('Все функции: друзья, форум, моды', 'Every feature: friends, forum, mods'), 'app.whenReady().then(run)'],
          ['Rust', '~3 МБ', L('Лёгкий и быстрый', 'Light and fast'), 'fn main() { launcher::run() }'],
          ['Python', '~25 МБ', L('Легко поменять, если учишь Python', 'Easy to change if you learn Python'), 'def main(): launcher.run()'],
          ['C++', '~2 МБ', L('Самый маленький', 'The smallest'), 'int main() { return run(); }']
        ].map((x) => (en ? [x[0], x[1].replace('МБ', 'MB'), x[2], x[3]] : x))
        const ts = [0.3, 1.9, 3.25, 4.7]
        const ls = [1.6, 1.35, 1.45, 1.5]
        const win = (i, inner, extra = '') => `<div class="w20-layer" style="--t:${ts[i]}s;--len:${ls[i]}s;${extra}">${inner}</div>`
        return `${e.map(([n, s, d], i) => `<div class="w20-eng" style="${box(28 + i * 168, 24, 152, 178)}--t:${ts[i]}s;--len:${ls[i]}s"><em>${s}</em><div style="height:62px"></div><h4>${n}</h4><p>${d}</p></div>`).join('')}
<div class="w20-lbl" style="${box(28, 224, 300)}">${L('Размер лаунчера', 'Launcher size')}</div>
<div class="w20-num" style="${box(560, 220, 132, 20)};text-align:right">${e.map(([, s], i) => win(i, `<span style="right:0;left:auto">${s}</span>`, 'position:absolute;inset:0')).join('')}</div>
<div class="w20-meter" style="${box(28, 250, 664, 14)}"><b></b></div>
<div class="w20-card" style="${box(28, 288, 664, 84)};font-family:Cascadia Mono,Consolas,monospace;font-size:15px;color:#c9d1ff">
  <div style="position:absolute;left:16px;top:12px;font-size:12px;color:#8d93ad;font-family:inherit">source/</div>
  ${e.map(([, , , c], i) => win(i, c, 'position:absolute;left:16px;top:40px')).join('')}</div>`
      })()
    },
    {
      len: 6.6,
      kicker: L('Сборка', 'Build'),
      title: L('Одна кнопка — и готово', 'One button and it is done'),
      cap: L('Получишь программу и архив, который можно сразу отправить друзьям.', 'You get the program and a zip you can send to friends right away.'),
      path: [[0, 560, 380], [0.7, 188, 318], [1.2, 188, 318], [2.4, 540, 330], [4.6, 540, 330], [5.1, 460, 328], [6.6, 460, 328]],
      clicks: [0.85, 5.25],
      body: `<div class="w20-card" style="${box(28, 20, 320, 256)};padding:14px 18px">
  ${[[L('Название', 'Name'), NAME], [L('Дизайн', 'Design'), L('Док внизу', 'Dock')], [L('Анимация', 'Animation'), L('Блоки', 'Blocks')], [L('Основа', 'Engine'), 'Rust · ~3 ' + L('МБ', 'MB')], [L('Сборки', 'Profiles'), 'Fabric 1.21']].map(([k, v]) => `<div class="w20-row"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
<div class="w20-btn w20-press" style="${box(28, 296, 320, 44, at(0.85))}">${L('Собрать лаунчер', 'Build launcher')}</div>
<div class="w20-prog" style="${box(28, 356, 320, 8)}"><b style="${at(1)}"></b></div>
${[['exe', NAME + '.exe', 3.1], ['zip', NAME + '.zip', 3.35]].map(([x, n, t], i) => `<div class="w20-file w20-later" style="${box(400 + i * 150, 30, 120)}${at(t)}"><i data-ext=".${x}">${x === 'exe' ? '<span class="w20-ico w20-g3">▲</span>' : ''}</i>${n}</div>`).join('')}
<div class="w20-card w20-later" style="${box(380, 170, 312, 204)}${at(4)};background:#170f0b">
  <div style="height:28px;display:flex;align-items:center;gap:8px;padding:0 10px;font-size:12px;font-weight:600;background:#ffffff0d"><span class="w20-ico w20-g3" style="width:16px;height:16px;font-size:9px">▲</span>${NAME}</div>
  <div style="position:absolute;left:12px;top:40px;right:12px;height:90px;border-radius:10px;background:linear-gradient(135deg,#f97316,#db2777)"></div>
  <div style="position:absolute;left:28px;top:60px;font-size:24px;font-weight:800">${NAME}</div>
  <div class="w20-btn w20-press" style="position:absolute;${box(20, 140, 120, 36, at(5.25))};background:#f97316">${L('Играть', 'Play')}</div></div>`
    }
  ]
}

/**
 * The "what's new in 2.0" clips in `host`, one after another like stories (click or → for the next, ← back, Esc closes),
 * then a last card with the buttons from `end`. Returns a function that removes it.
 * end: { text, primary: { label, href?, onClick? }, secondary?: { label, href?, onClick? } }
 */
export function playTour(host, { en = false, sound = false, end, onClose } = {}) {
  const list = clips(en)
  const root = node(`<div class="w20" role="dialog" aria-label="${en ? "What's new in AppleLauncher 2.0" : 'Что нового в AppleLauncher 2.0'}">
<div class="w20-tap"><i data-go="-1"></i><i data-go="1"></i></div>
<div class="w20-bars">${list.map(() => '<i><b></b></i>').join('')}</div>
<button class="w20-x" type="button">${en ? 'Skip' : 'Пропустить'}</button><div class="w20-scene"></div></div>`)
  host.append(root)
  const scene = root.querySelector('.w20-scene')
  const bars = [...root.querySelectorAll('.w20-bars i')]
  const snd = (() => {
    if (!sound) return undefined
    try { return audio() } catch { return undefined }
  })()
  let idx = -1, timer = 0, anims = [], closed = false
  const fit = () => root.style.setProperty('--k', String(Math.max(0.42, Math.min(1, (innerWidth - 48) / 720, (innerHeight - 250) / 430))))
  fit()
  addEventListener('resize', fit)

  const close = () => {
    if (closed) return
    closed = true
    clearTimeout(timer)
    removeEventListener('resize', fit)
    removeEventListener('keydown', key, true)
    snd?.close()
    root.style.transition = 'opacity .35s'
    root.style.opacity = '0'
    setTimeout(() => root.remove(), 360)
    onClose?.()
  }
  const show = (i) => {
    clearTimeout(timer)
    anims.forEach((a) => a.cancel())
    anims = []
    idx = Math.max(0, Math.min(list.length, i))
    bars.forEach((b, j) => {
      b.className = j < idx ? 'done' : j === idx ? 'on' : ''
      b.style.setProperty('--d', idx < list.length ? list[idx].len + 's' : '0s')
    })
    // a fresh copy of the bar restarts its fill
    if (bars[idx]) bars[idx].replaceWith((bars[idx] = bars[idx].cloneNode(true)))
    if (idx === list.length) return void showEnd()
    const c = list[idx]
    scene.innerHTML = `<div class="w20-head"><small>${c.kicker}</small><h2>${c.title}</h2></div><div class="w20-stage">${win(NAME + (en ? ' — launcher builder' : ' — конструктор'), c.body)}</div><p class="w20-cap">${c.cap}</p>`
    if (c.path) {
      const cur = node(`<div class="w20-cur click" style="--t:${c.clicks[0]}s">${CURSOR}</div>`)
      scene.querySelector('.w20-body').append(cur)
      anims.push(cur.animate(c.path.map(([t, x, y], j) => ({ offset: t / c.len, transform: `translate(${x}px, ${y}px)`, opacity: j === 0 ? 0 : 1 })), { duration: c.len * 1000, fill: 'both', easing: 'linear' }))
      // later clicks: one more ripple each
      for (const t of c.clicks.slice(1)) {
        const r = node(`<div class="w20-cur click" style="--t:${t}s;opacity:0"></div>`)
        cur.append(r)
        r.style.cssText = `--t:${t}s;left:0;top:0;filter:none`
      }
    }
    if (snd) {
      const t = snd.T()
      snd.noise(t, 0, 0.45, 0.12, 400, 2400, 1.2)
      snd.tone(t, [523, 587, 659, 784, 880][idx], 0.12, 0.05, 0.02, 0.6, 'triangle')
      for (const ct of c.clicks || []) snd.noise(t, ct, 0.04, 0.25, 3200, 3000, 5)
    }
    timer = setTimeout(() => show(idx + 1), c.len * 1000)
  }
  const showEnd = () => {
    if (snd) {
      const t = snd.T()
      ;[262, 330, 392, 523].forEach((f) => snd.tone(t, f, 0.05, 0.06, 0.3, 1.8, 'triangle'))
    }
    const btn = (b, cls) => (b.href ? `<a class="${cls}" href="${b.href}">${b.label}</a>` : `<button class="${cls}" type="button">${b.label}</button>`)
    scene.innerHTML = `<div class="w20-end">${LOGO}<h2>AppleLauncher <span>2.0</span></h2><p>${end?.text ?? ''}</p>
<div class="acts">${end?.primary ? btn(end.primary, 'main') : ''}${end?.secondary ? btn(end.secondary, 'sub') : ''}</div></div>`
    const [a, b] = scene.querySelectorAll('.acts > *')
    a?.addEventListener('click', () => { end.primary.onClick?.(); if (!end.primary.keep) close() })
    b?.addEventListener('click', () => { end.secondary.onClick?.(); if (!end.secondary.keep) close() })
    root.querySelector('.w20-x').textContent = en ? 'Close' : 'Закрыть'
  }
  const key = (e) => {
    if (e.key === 'Escape') close()
    else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') { if (idx < list.length) show(idx + 1); else return }
    else if (e.key === 'ArrowLeft') show(idx - 1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  addEventListener('keydown', key, true)
  root.querySelector('.w20-x').addEventListener('click', close)
  root.querySelector('.w20-tap').addEventListener('click', (e) => {
    const go = Number(e.target.dataset.go)
    if (go && idx < list.length) show(idx + go)
  })
  show(0)
  return close
}

/** The site's download moment: the splash (a click skips it) and then the clips, over the page. */
export function playAll({ en = false, sound = true, end, onClose } = {}) {
  const layer = node('<div style="position:fixed;inset:0;z-index:2147483000;background:#04050a;cursor:pointer"></div>')
  document.body.append(layer)
  const stopSound = sound ? splashSound() : () => undefined
  const stop = playSplash(layer, { en })
  let done = false
  const next = () => {
    if (done) return
    done = true
    clearTimeout(t)
    stopSound()
    removeEventListener('keydown', onKey, true)
    layer.style.transition = 'opacity .4s'
    layer.style.opacity = '0'
    setTimeout(() => { stop(); layer.remove() }, 420)
    playTour(document.body, { en, sound, end, onClose })
  }
  const onKey = (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') {
      done = true
      clearTimeout(t)
      stopSound()
      removeEventListener('keydown', onKey, true)
      stop()
      layer.remove()
      onClose?.()
    } else next()
  }
  const t = setTimeout(next, (SPLASH_END - 0.3) * 1000)
  layer.addEventListener('click', next)
  addEventListener('keydown', onKey, true)
}
