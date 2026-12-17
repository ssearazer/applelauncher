import { cue } from '../sounds'
// "Speed up": an icon with speed streaks, a button that shines on hover, and the jump to light speed from the owner's
// profile on the site (streaks rush out of the centre, a soft flash, then calm), played after a pack was sped up.
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from '../ui'

/** A bolt with three speed streaks behind it; the streaks slide when the parent .boost-btn is hovered. */
export function BoostIcon({ size = 15, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cx('boost-ico shrink-0', className)}>
      <g className="boost-streaks">
        <path d="M2 8h4.5" />
        <path d="M1 12h5" />
        <path d="M2 16h4" />
      </g>
      <path d="M14.5 2.5 8.5 13h5l-1.5 8.5 7-11.5h-5l1.5-7.5z" fill="currentColor" fillOpacity={0.18} />
    </svg>
  )
}

/** A button that looks like the others but carries the speed-up shine and the icon. */
export function BoostButton({ children, className, primary = false, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode; primary?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'boost-btn relative inline-flex h-8 items-center gap-1.5 overflow-hidden rounded-[10px] px-3 text-[12.5px] font-semibold transition-[transform,background-color,box-shadow] duration-200 active:scale-[0.97] disabled:opacity-50',
        primary ? 'bg-accent text-accent-fg' : 'border border-line bg-card hover:border-accent/50 hover:shadow-[0_6px_24px_-10px_var(--color-accent)]',
        className
      )}
    >
      <BoostIcon size={15} />
      <span className="relative">{children}</span>
    </button>
  )
}

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const BOLT = '<svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g class="boost-streaks"><path d="M2 8h4.5"/><path d="M1 12h5"/><path d="M2 16h4"/></g><path d="M14.5 2.5 8.5 13h5l-1.5 8.5 7-11.5h-5l1.5-7.5z" fill="currentColor" fill-opacity="0.25"/></svg>'

/** The "Boosted" badge, built like the launcher's opening: the bolt pops in alone in the middle, then the word slides
 * out of it (the row grows, pushing the bolt left) and its letters rise out of a blur one by one; a line below; then all
 * fades (about 4.4 s). A dark pool behind it keeps the text readable over any page. */
function showBadge(title: string, sub?: string) {
  const el = document.createElement('div')
  el.className = 'warp-badge'
  el.setAttribute('role', 'status')
  el.setAttribute('aria-label', sub ? `${title}. ${sub}` : title)
  const box = document.createElement('div')
  box.className = 'wb-box'
  const row = document.createElement('div')
  row.className = 'wb-row'
  const ico = document.createElement('span')
  ico.className = 'wb-ico'
  ico.innerHTML = BOLT
  const name = document.createElement('span')
  name.className = 'wb-name'
  const inner = document.createElement('strong')
  inner.className = 'wb-title'
  inner.setAttribute('aria-hidden', 'true')
  ;[...title].forEach((ch, i) => {
    const l = document.createElement('span')
    l.textContent = ch
    l.style.animationDelay = `${1.62 + i * 0.055}s`
    inner.append(l)
  })
  name.append(inner)
  row.append(ico, name)
  box.append(row)
  if (sub) {
    const p = document.createElement('span')
    p.className = 'wb-sub'
    p.textContent = sub
    p.setAttribute('aria-hidden', 'true')
    box.append(p)
  }
  el.append(box)
  document.body.append(el)
  // the word's real width, so the row can grow from 0 to exactly that, like the opening's name
  name.style.setProperty('--w', `${inner.scrollWidth}px`)
  setTimeout(() => el.remove(), 4600)
}

/** Plays the jump to light speed over the whole window (about 1.7 s) and the "Boosted" badge, then removes itself. */
export function playWarp(badge?: { title: string; sub?: string }) {
  if (document.querySelector('canvas.warp-fx')) return
  cue('boost')
  if (still()) return void (badge && showBadge(badge.title, badge.sub))
  if (badge) showBadge(badge.title, badge.sub)
  const canvas = document.createElement('canvas')
  canvas.className = 'warp-fx'
  canvas.setAttribute('aria-hidden', 'true')
  const flash = document.createElement('div')
  flash.className = 'warp-flash'
  flash.setAttribute('aria-hidden', 'true')
  document.body.append(canvas, flash)
  const g = canvas.getContext('2d')
  if (!g) return canvas.remove(), flash.remove()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = window.innerWidth, h = window.innerHeight
  canvas.width = w * dpr
  canvas.height = h * dpr
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#b9c6ff'
  const stars = Array.from({ length: 380 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() * 0.9 + 0.1 }))
  let t0 = -1
  const draw = (t: number) => {
    if (t0 < 0) t0 = t
    const age = t - t0
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    if (age > 1900) return canvas.remove(), setTimeout(() => flash.remove(), 400)
    const cx = w / 2, cy = h / 2, f = Math.max(w, h) * 0.5
    const out = age > 1100 ? 1 - (age - 1100) / 600 : 1
    const speed = age < 1100 ? 0.012 + (age / 1100) * 0.034 : 0.046 * out
    // the window dims a little while the streaks fly, like the night sky on the site
    g.fillStyle = `rgba(0,0,0,${0.45 * Math.min(1, age / 250) * out})`
    g.fillRect(0, 0, w, h)
    g.lineCap = 'round'
    for (const p of stars) {
      const px = cx + (p.x / p.z) * f, py = cy + (p.y / p.z) * f
      p.z -= speed
      if (p.z <= 0.02) {
        p.x = Math.random() * 2 - 1
        p.y = Math.random() * 2 - 1
        p.z = 1
        continue
      }
      g.globalAlpha = Math.min(1, (1 - p.z) * 1.4) * out
      g.strokeStyle = p.z < 0.3 ? '#fff' : accent
      g.lineWidth = (1 - p.z) * 2.2
      g.beginPath()
      g.moveTo(px, py)
      g.lineTo(cx + (p.x / p.z) * f, cy + (p.y / p.z) * f)
      g.stroke()
    }
    g.globalAlpha = 1
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
}

// dev builds only: lets the effect be replayed from DevTools without changing a modpack
if (import.meta.env.DEV) Object.assign(window, { __warp: playWarp })
