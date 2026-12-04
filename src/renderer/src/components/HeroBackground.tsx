import { useEffect, useRef, useState } from 'react'
import type { HeroStyle } from '../../../shared/types'
import heroUrl from '../assets/hero.jpg'
import { api, useApp } from '../state'
import { cx } from '../ui'

/** The picture area of the launch card: the right two thirds, fading into the card on the left. */
const AREA = 'absolute inset-y-0 right-0 h-full w-[68%] [mask-image:linear-gradient(to_right,transparent,black_42%)]'

/** Twinkling stars in the theme's text colour, with a shooting star now and then. Static when animations are off. */
function Stars({ animate }: { animate: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const g = c.getContext('2d')!
    let raf = 0
    const dpr = window.devicePixelRatio || 1
    const stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.3 + 0.3, p: Math.random() * Math.PI * 2, s: Math.random() * 1.5 + 0.5 }))
    let shoot: { x: number; y: number; t: number } | undefined
    let next = performance.now() + 2500
    const draw = (now: number) => {
      const w = c.width, h = c.height
      const color = getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#fff'
      g.clearRect(0, 0, w, h)
      g.fillStyle = color
      for (const s of stars) {
        g.globalAlpha = animate ? 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(s.p + (now / 1000) * s.s)) : 0.6
        g.beginPath()
        g.arc(s.x * w, s.y * h, s.r * dpr, 0, Math.PI * 2)
        g.fill()
      }
      if (animate) {
        if (!shoot && now > next) shoot = { x: 0.3 + Math.random() * 0.6, y: Math.random() * 0.35, t: now }
        if (shoot) {
          const k = (now - shoot.t) / 900
          if (k >= 1) {
            shoot = undefined
            next = now + 4000 + Math.random() * 5000
          } else {
            const x = (shoot.x - k * 0.25) * w, y = (shoot.y + k * 0.18) * h
            g.globalAlpha = 1 - k
            g.strokeStyle = color
            g.lineWidth = 1.5 * dpr
            g.beginPath()
            g.moveTo(x, y)
            g.lineTo(x + 0.08 * w, y - 0.058 * h)
            g.stroke()
          }
        }
        raf = requestAnimationFrame(draw)
      }
    }
    // resizing clears the canvas: draw again, which matters when the stars stand still
    const resize = () => {
      c.width = c.clientWidth * dpr
      c.height = c.clientHeight * dpr
      if (!animate) draw(performance.now())
    }
    const ro = new ResizeObserver(resize)
    ro.observe(c)
    resize()
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [animate])
  return <canvas ref={ref} className={AREA} aria-hidden />
}

/** Behind the title of the launch card. Everything but the classic picture needs an active supporter code. */
export function HeroBackground() {
  const { settings, supporter } = useApp()
  const style: HeroStyle = supporter.active ? settings.heroStyle : 'classic'
  const animate = settings.animations
  const [own, setOwn] = useState<string>()
  useEffect(() => {
    if (style !== 'custom') return
    let live = true
    api.supporter.heroImage().then((u) => live && setOwn(u), () => undefined)
    return () => {
      live = false
    }
  }, [style, settings.heroImage])

  if (style === 'stars') return <Stars animate={animate} />
  if (style === 'aurora') {
    return (
      <div className={cx(AREA, 'overflow-hidden')} aria-hidden>
        <div className={cx('hero-aurora absolute -inset-[20%]', animate && 'hero-aurora-move')} />
      </div>
    )
  }
  const src = style === 'custom' && own ? own : heroUrl
  return <img src={src} alt="" draggable={false} className={cx(AREA, 'object-cover object-left', style === 'pan' && animate && 'hero-pan')} />
}
