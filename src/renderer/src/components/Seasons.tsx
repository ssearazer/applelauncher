import { useEffect, useRef } from 'react'
import type { Season } from '../../../shared/types'
import { useApp } from '../state'

/* ------------------------------------------------------------------ *
 * Seasonal effects, drawn on one click-through canvas above the app.
 *
 * The launcher window is the "room": we watch window.screenX/Y, derive the
 * window's acceleration and feed it back into every particle as a fictitious
 * (inertial) force. Flick the window and the falling flakes, leaves and
 * petals get blown.
 * ------------------------------------------------------------------ */

const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

const MAX_FORCE = 9000 // cap of the inertial force, px/s²
const DEADZONE = 2600 // ignore the tiny jitter of a slow drag

interface Drift { x: number; y: number; vx: number; vy: number; size: number; rot: number; spin: number; ph: number; sp: number; flip: number; color: string; kind: 'flake' | 'leaf' | 'petal' }
interface Drop { x: number; y: number; vy: number; len: number }
interface Splash { x: number; y: number; age: number }

const LEAF_COLORS = ['#c2410c', '#d97706', '#b45309', '#a16207', '#9a3412', '#ca8a04', '#92400e']
const PETAL_COLORS = ['#f9a8c9', '#fbcfe0', '#fde4ee', '#f8b4d0']

export function Seasons() {
  const { settings } = useApp()
  const ref = useRef<HTMLCanvasElement>(null)
  const season: Season = settings.season
  const on = settings.animations && season !== 'summer'

  useEffect(() => {
    const cv = ref.current
    if (!on || !cv) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = cv.getContext('2d')
    if (!ctx) return

    let W = 0
    let H = 0
    let dpr = 1
    const resize = () => {
      dpr = Math.min(devicePixelRatio || 1, 2)
      W = innerWidth
      H = innerHeight
      cv.width = Math.round(W * dpr)
      cv.height = Math.round(H * dpr)
    }
    resize()

    /* ---- window motion → inertial force ---- */
    let wx = screenX
    let wy = screenY
    let wvx = 0
    let wvy = 0
    let fx = 0
    let fy = 0
    let lw = W
    let lh = H
    const track = (dt: number) => {
      const resized = innerWidth !== lw || innerHeight !== lh
      lw = innerWidth
      lh = innerHeight
      const nvx = (screenX - wx) / dt
      const nvy = (screenY - wy) / dt
      wx = screenX
      wy = screenY
      // smoothed velocity so one-pixel steps of a slow drag don't read as a shove
      const svx = wvx * 0.6 + nvx * 0.4
      const svy = wvy * 0.6 + nvy * 0.4
      const ax = resized ? 0 : (svx - wvx) / dt
      const ay = resized ? 0 : (svy - wvy) / dt
      wvx = svx
      wvy = svy
      const dz = (a: number) => (Math.abs(a) < DEADZONE ? 0 : Math.sign(a) * (Math.abs(a) - DEADZONE))
      // the world pushes the opposite way to the window
      fx = fx * 0.55 + clamp(-dz(ax), -MAX_FORCE, MAX_FORCE) * 0.45
      fy = fy * 0.55 + clamp(-dz(ay), -MAX_FORCE, MAX_FORCE) * 0.45
    }

    /* ---- drifting things ---- */
    const drifts: Drift[] = []
    const spawn = (anywhere: boolean): Drift => {
      const y = anywhere ? rnd(-20, H) : rnd(-40, -8)
      const x = rnd(0, W)
      if (season === 'winter') {
        const size = rnd(1, 3.2)
        return { x, y, vx: 0, vy: rnd(28, 70) * (0.6 + size / 4), size, rot: 0, spin: 0, ph: rnd(0, 6.28), sp: rnd(0.6, 1.6), flip: 0, color: '', kind: 'flake' }
      }
      if (season === 'autumn') {
        return { x, y, vx: 0, vy: rnd(34, 62), size: rnd(6, 11), rot: rnd(0, 6.28), spin: rnd(-1.4, 1.4), ph: rnd(0, 6.28), sp: rnd(0.8, 1.7), flip: rnd(0, 6.28), color: LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)]!, kind: 'leaf' }
      }
      return { x, y, vx: 0, vy: rnd(22, 44), size: rnd(3.5, 6.5), rot: rnd(0, 6.28), spin: rnd(-2.2, 2.2), ph: rnd(0, 6.28), sp: rnd(0.7, 1.5), flip: rnd(0, 6.28), color: PETAL_COLORS[Math.floor(Math.random() * PETAL_COLORS.length)]!, kind: 'petal' }
    }
    const driftCount = () => Math.round(clamp((W * H) / (season === 'winter' ? 7000 : season === 'autumn' ? 26000 : 17000), 14, 170))
    const refillDrifts = () => {
      while (drifts.length < driftCount()) drifts.push(spawn(true))
      drifts.length = Math.min(drifts.length, driftCount())
    }
    refillDrifts()

    /* ---- spring drizzle ---- */
    const drops: Drop[] = []
    const splashes: Splash[] = []
    let rainIn = rnd(14, 26) // seconds until the next shower
    let rainLeft = 0
    let rain = 0 // 0..1, eased

    const dark = () => matchMedia('(prefers-color-scheme: dark)').matches

    let raf = 0
    let last = performance.now()
    let t = 0
    const frame = (now: number) => {
      const dt = clamp((now - last) / 1000, 0.001, 0.05)
      last = now
      t += dt
      track(dt)
      const night = dark()

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)

      // wind + sway + fall
      for (const d of drifts) {
        const light = d.kind === 'flake' ? 0.22 : 0.4
        d.vx += fx * dt * light
        d.vx *= Math.pow(0.12, dt) // air drag
        const sway = Math.sin(t * d.sp + d.ph) * (d.kind === 'leaf' ? 46 : d.kind === 'petal' ? 30 : 16)
        const drift = d.kind === 'petal' ? 18 : 0
        d.x += (sway + drift + d.vx) * dt
        d.y += d.vy * dt
        d.rot += d.spin * dt
        d.flip += dt * 2.4
        if (d.y > H + 14 || d.x < -30 || d.x > W + 30) Object.assign(d, spawn(false), { x: rnd(0, W) })
      }

      if (season === 'winter') {
        ctx.fillStyle = night ? 'rgba(255,255,255,0.85)' : 'rgba(110,150,195,0.85)'
        for (const d of drifts) {
          ctx.globalAlpha = 0.45 + d.size / 6
          ctx.beginPath()
          ctx.arc(d.x, d.y, d.size, 0, 6.2832)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      } else if (season === 'autumn') {
        for (const d of drifts) {
          ctx.save()
          ctx.translate(d.x, d.y)
          ctx.rotate(d.rot)
          ctx.scale(1, 0.25 + Math.abs(Math.cos(d.flip)) * 0.75)
          const s = d.size
          ctx.fillStyle = d.color
          ctx.beginPath()
          ctx.moveTo(0, -s)
          ctx.quadraticCurveTo(s * 0.95, -s * 0.15, 0, s)
          ctx.quadraticCurveTo(-s * 0.95, -s * 0.15, 0, -s)
          ctx.fill()
          ctx.strokeStyle = 'rgba(0,0,0,0.28)'
          ctx.lineWidth = 0.8
          ctx.beginPath()
          ctx.moveTo(0, -s)
          ctx.lineTo(0, s * 1.15)
          ctx.stroke()
          ctx.restore()
        }
      } else if (season === 'spring') {
        for (const d of drifts) {
          ctx.save()
          ctx.translate(d.x, d.y)
          ctx.rotate(d.rot)
          ctx.scale(1, 0.35 + Math.abs(Math.cos(d.flip)) * 0.65)
          ctx.globalAlpha = 0.9
          ctx.fillStyle = d.color
          ctx.beginPath()
          ctx.ellipse(0, 0, d.size * 0.62, d.size, 0, 0, 6.2832)
          ctx.fill()
          ctx.restore()
        }
        ctx.globalAlpha = 1

        // the occasional drizzle
        if (rainLeft > 0) { rainLeft -= dt; if (rainLeft <= 0) rainIn = rnd(26, 50) }
        else { rainIn -= dt; if (rainIn <= 0) rainLeft = rnd(8, 14) }
        rain += ((rainLeft > 0 ? 1 : 0) - rain) * Math.min(1, dt * 0.7)
        const spawnRate = 190 * rain * (W / 1100)
        const n = Math.floor(spawnRate * dt + Math.random())
        for (let i = 0; i < n; i++) drops.push({ x: rnd(-20, W + 20), y: rnd(-30, -4), vy: rnd(620, 820), len: rnd(9, 15) })
        ctx.strokeStyle = night ? 'rgba(165,205,255,0.5)' : 'rgba(60,120,210,0.5)'
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let i = drops.length - 1; i >= 0; i--) {
          const o = drops[i]!
          o.y += o.vy * dt
          o.x -= o.vy * dt * 0.1
          if (o.y >= H - 2) {
            if (Math.random() < 0.35) splashes.push({ x: o.x, y: H - 2, age: 0 })
            drops.splice(i, 1)
            continue
          }
          ctx.moveTo(o.x, o.y)
          ctx.lineTo(o.x + o.len * 0.1, o.y - o.len)
        }
        ctx.stroke()
        ctx.lineWidth = 1
        for (let i = splashes.length - 1; i >= 0; i--) {
          const s = splashes[i]!
          s.age += dt
          if (s.age > 0.45) { splashes.splice(i, 1); continue }
          ctx.strokeStyle = night ? `rgba(165,205,255,${0.5 * (1 - s.age / 0.45)})` : `rgba(60,120,210,${0.5 * (1 - s.age / 0.45)})`
          ctx.beginPath()
          ctx.ellipse(s.x, s.y, 2 + s.age * 16, 0.8 + s.age * 3, 0, 0, 6.2832)
          ctx.stroke()
        }
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    const onResize = () => {
      resize()
      refillDrifts()
    }
    addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', onResize)
    }
  }, [on, season])

  if (!on) return null
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-40 h-full w-full" />
}
