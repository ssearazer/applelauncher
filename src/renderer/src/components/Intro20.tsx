import { useEffect, useRef } from 'react'
import './intro20.css'

// Geometry comes from assets/icon.svg (viewBox 0 0 64 64): the ring is tilted -16° around the apple.
const APPLE = 'M32 23C27 19.6 18.5 20.2 17 28.5 15.6 37 20.5 46.6 25.8 49.2 28.2 50.3 30 49.4 32 49.4S35.8 50.3 38.2 49.2C43.5 46.6 48.4 37 47 28.5 45.5 20.2 37 19.6 32 23Z'
const STEM = 'M32 23C32 19.6 32.8 17.2 34.6 15.2'
const LEAF = 'M34 18.4C35.6 14.4 39.6 12.9 43.6 13.8 42.3 17.6 38.2 19.4 34 18.4Z'

/** How long the 2.0 splash runs before the launcher shows (its own fade-out starts at 7.1 s). */
export const INTRO20_END = 7.6

/**
 * The night sky of the owner's profile on the site: first a jump to light speed (streaks rush out of the centre for ~1.1 s,
 * then settle), then twinkling stars and an occasional falling star.
 */
function useSky(ref: React.RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const g = canvas.getContext('2d')
    if (!g) return
    let w = 0, ht = 0, dpr = 1, raf = 0, t0 = -1, next = 1600
    let stars: { x: number; y: number; r: number; p: number; s: number }[] = []
    let falls: { x: number; y: number; vx: number; vy: number; life: number; len: number }[] = []
    const warp = Array.from({ length: 420 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() * 0.9 + 0.1 }))
    const size = () => {
      dpr = Math.min(devicePixelRatio || 1, 2)
      w = innerWidth
      ht = innerHeight
      canvas.width = w * dpr
      canvas.height = ht * dpr
      stars = Array.from({ length: Math.min(600, Math.round((w * ht) / 2600)) }, () => ({ x: Math.random() * w, y: Math.random() * ht, r: Math.random() * 1.2 + 0.25, p: Math.random() * 6.28, s: Math.random() * 0.02 + 0.004 }))
    }
    const fall = () => {
      const ang = Math.PI * (0.18 + Math.random() * 0.1), sp = 9 + Math.random() * 6
      falls.push({ x: Math.random() * w * 0.9 + w * 0.2, y: -20 + Math.random() * ht * 0.3, vx: -Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1, len: 90 + Math.random() * 180 })
    }
    const draw = (t: number) => {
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
  }, [ref])
}

/**
 * AppleLauncher 2.0 splash: the jump to light speed and the flash from the site's owner profile, then the apple comes out of the
 * flash and its orbit is drawn by light, the name gathers, "1.9" rolls over to "2.0", which grows and lights up, and the tagline.
 */
export function Intro20({ en }: { en: boolean }) {
  const sky = useRef<HTMLCanvasElement>(null)
  useSky(sky)
  return (
    <div className="i2">
      <canvas ref={sky} />
      <div className="i2-glow" />
      <div className="i2-stage">
        <svg className="i2-logo" viewBox="0 0 64 64">
          <defs>
            <linearGradient id="i2-fruit" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="1" stopColor="#b8bccb" />
            </linearGradient>
          </defs>
          <g transform="rotate(-16 32 37)"><path className="i2-ring back" d="M10 37A22 6 0 0 1 54 37" pathLength={1} strokeOpacity={0.45} /></g>
          <path className="i2-apple" d={APPLE} fill="url(#i2-fruit)" />
          <path className="i2-stem" d={STEM} pathLength={1} />
          <path className="i2-leaf" d={LEAF} fill="#e8e9ef" />
          <g transform="rotate(-16 32 37)"><path className="i2-ring front" d="M54 37A22 6 0 0 1 10 37" pathLength={1} /></g>
        </svg>
        <div className="i2-word">Apple<i>Launcher</i></div>
        <div className="i2-ver">
          <div className="i2-wave" />
          <div className="i2-num">
            <span className="i2-col d1"><span><b>1</b><b>2</b></span></span>
            <span className="i2-dot">.</span>
            <span className="i2-col d2"><span><b>9</b><b>0</b></span></span>
          </div>
          <div className="i2-gloss">2.0</div>
        </div>
        <div className="i2-tag">{en ? 'Build your own launcher' : 'Собери свой лаунчер'}</div>
      </div>
      <div className="i2-flash" />
    </div>
  )
}
