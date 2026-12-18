import { AnimatePresence, motion, type TargetAndTransition, type Transition } from 'framer-motion'
import { useEffect, useState } from 'react'
import { playIntroSound } from '../intro-sound'
import { themeDef } from '../../../shared/themes'
import { useApp } from '../state'
import { brand } from '../brand'
import type { Look } from '../../../shared/brand'

// Geometry comes from assets/icon.svg (viewBox 0 0 64 64): the ring is tilted -16° around the apple.
const APPLE = 'M32 23C27 19.6 18.5 20.2 17 28.5 15.6 37 20.5 46.6 25.8 49.2 28.2 50.3 30 49.4 32 49.4S35.8 50.3 38.2 49.2C43.5 46.6 48.4 37 47 28.5 45.5 20.2 37 19.6 32 23Z'
const STEM = 'M32 23C32 19.6 32.8 17.2 34.6 15.2'
const LEAF = 'M34 18.4C35.6 14.4 39.6 12.9 43.6 13.8 42.3 17.6 38.2 19.4 34 18.4Z'
// the line travels left → over the top → right → under the apple → back to the left
const RING_BACK = 'M10 37A22 6 0 0 1 54 37'
const RING_FRONT = 'M54 37A22 6 0 0 1 10 37'

const ease = [0.22, 1, 0.36, 1] as const
// the apple is finished at ~2.2 s; then it slides left while the name unfolds beside it
const NAME_AT = 2.2
const NAME = [{ text: 'Apple', weight: 'font-semibold' }, { text: 'Launcher', weight: 'font-light' }]
// when each letter appears; the animation and the sound both read this, so they never drift apart
const letterDelay = (part: number, i: number) => NAME_AT + 0.3 + (part ? 5 : 0) * 0.05 + i * 0.05
const LETTER_TIMES = NAME.flatMap((part, p) => [...part.text].map((_, i) => letterDelay(p, i)))
let played = false // StrictMode mounts twice in dev; the intro (and its sound) runs once per launch

/** Launch animation: the apple appears, a line orbits it, the leaf grows, then the apple slides aside and the name appears. Click or any key skips it. */
export function Intro({ sound }: { sound: boolean }) {
  const [show, setShow] = useState(() => {
    if (played) return false
    played = true
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  // On a transparent theme the animation plays alone over the desktop: the page underneath is hidden (not removed) until it ends
  const { settings } = useApp()
  const clear = !!themeDef(settings.theme).material
  useEffect(() => {
    if (!show || !clear) return
    document.documentElement.dataset.intro = '1'
    return () => { delete document.documentElement.dataset.intro }
  }, [show, clear])

  // a made launcher opens with its own name and icon, in the style its author chose
  const own = brand ? { kind: brand.look.intro, name: brand.name, icon: brand.icon } : undefined
  const ownTimes = own ? introTimes(own.kind, own.name) : undefined
  useEffect(() => {
    if (!show) return
    if (own?.kind === 'none') return void setShow(false)
    const stopSound = sound ? playIntroSound(ownTimes ?? { nameAt: NAME_AT, letters: LETTER_TIMES }) : undefined
    const end = setTimeout(() => setShow(false), ownTimes ? ownTimes.end * 1000 : 4300)
    const skip = () => setShow(false)
    window.addEventListener('keydown', skip)
    return () => {
      stopSound?.()
      clearTimeout(end)
      window.removeEventListener('keydown', skip)
    }
  }, [show, sound])

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="intro"
          data-intro-layer
          className={`no-drag fixed inset-0 z-[100] flex items-center justify-center ${clear ? '' : 'bg-bg'}`}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.04 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          onClick={() => setShow(false)}
          aria-hidden
        >
          {own ? <BrandIntroArt kind={own.kind} name={own.name} icon={own.icon} /> : <>
          <motion.svg viewBox="0 0 64 64" width="168" height="168" fill="none" stroke="var(--text)" strokeLinecap="round" overflow="visible">
            <defs>
              <linearGradient id="intro-fruit" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--text)" />
                <stop offset="1" stopColor="var(--text)" stopOpacity=".62" />
              </linearGradient>
            </defs>
            <g transform="rotate(-16 32 37)" strokeWidth="1.7">
              <motion.path d={RING_BACK} initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 0.35 }} transition={{ pathLength: { duration: 0.55, delay: 0.55, ease: 'easeInOut' }, opacity: { duration: 0.1, delay: 0.55 } }} />
            </g>
            <motion.path
              d={APPLE}
              fill="url(#intro-fruit)"
              stroke="none"
              style={{ transformOrigin: '32px 38px' }}
              initial={{ opacity: 0, scale: 0.8, y: 3 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.1, ease }}
            />
            <motion.path d={STEM} strokeWidth="2" stroke="var(--text)" strokeOpacity=".85" initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.3, delay: 1.5, ease: 'easeOut' }} />
            <g transform="rotate(-16 32 37)" strokeWidth="1.7">
              <motion.path d={RING_FRONT} initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ pathLength: { duration: 0.6, delay: 1.05, ease: 'easeInOut' }, opacity: { duration: 0.1, delay: 1.05 } }} />
            </g>
            <motion.path
              d={LEAF}
              fill="var(--text)"
              stroke="none"
              fillOpacity=".92"
              style={{ transformOrigin: '34px 18.4px' }}
              initial={{ opacity: 0, scale: 0, rotate: -40 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 170, damping: 14, delay: 1.7 }}
            />
          </motion.svg>
          {/* the row is centred, so while this block grows from 0 the apple is pushed to the left by itself */}
          <motion.div
            className="overflow-hidden whitespace-nowrap"
            initial={{ width: 0 }}
            animate={{ width: 'auto' }}
            transition={{ duration: 0.95, delay: NAME_AT, ease }}
          >
            <div className="flex items-baseline pl-5 pr-1 text-[46px] leading-none tracking-tight text-fg" style={{ color: 'var(--text)' }}>
              {NAME.map((part, p) => (
                <span key={part.text} className={part.weight} style={p ? { opacity: 0.78 } : undefined}>
                  {[...part.text].map((ch, i) => (
                    <motion.span
                      key={i}
                      className="inline-block"
                      initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      transition={{ duration: 0.55, delay: letterDelay(p, i), ease }}
                    >
                      {ch}
                    </motion.span>
                  ))}
                </span>
              ))}
            </div>
          </motion.div>
          </>}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ---------- the start animations of made launchers ---------- */

type Kind = Exclude<Look['intro'], 'none'>
/** When each letter appears and when the whole animation ends, per style (the sound follows the same letters). */
export function introTimes(kind: Look['intro'], name: string): { nameAt: number; letters: number[]; end: number } {
  const n = [...name].length
  const at = { reveal: 1.0, zoom: 0.9, type: 0.6, blocks: 0.45, none: 0 }[kind]
  const step = { reveal: 0.05, zoom: 0.045, type: 0.085, blocks: 0.09, none: 0 }[kind]
  const letters = [...name].map((_, i) => at + 0.3 + i * step)
  return { nameAt: at, letters, end: (letters[n - 1] ?? at) + 1.3 }
}

const letterSize = (name: string) => ([...name].length > 16 ? 34 : [...name].length > 10 ? 40 : 48)

function IntroIcon({ icon, size }: { icon?: string; size: number }) {
  return icon
    ? <img src={icon} alt="" width={size} height={size} draggable={false} style={{ borderRadius: size * 0.22 }} className="shadow-2xl" />
    : <span className="grid place-items-center font-bold text-accent-fg" style={{ width: size, height: size, borderRadius: size * 0.22, background: 'var(--accent)', fontSize: size * 0.45 }}>✦</span>
}

/** The picture of one start animation: the launcher's icon and its name, in one of four styles. */
export function BrandIntroArt({ kind, name, icon }: { kind: Look['intro']; name: string; icon?: string }) {
  if (kind === 'none') return null
  const k: Kind = kind
  const t = introTimes(k, name)
  const chars = [...(name || 'Launcher')]
  const size = letterSize(name)
  const letter = (ch: string, i: number, from: TargetAndTransition, extra?: Transition) => (
    <motion.span key={i} className="inline-block whitespace-pre" initial={from} animate={{ opacity: 1, x: 0, y: 0, scale: 1, filter: 'blur(0px)', rotate: 0 }} transition={{ delay: t.letters[i], ...(extra ?? { duration: 0.55, ease }) }}>
      {ch}
    </motion.span>
  )

  if (k === 'reveal')
    return (
      <div className="flex items-center">
        <motion.div initial={{ opacity: 0, scale: 0.8, y: 4 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.1, ease }}><IntroIcon icon={icon} size={120} /></motion.div>
        <motion.div className="overflow-hidden whitespace-nowrap" initial={{ width: 0 }} animate={{ width: 'auto' }} transition={{ duration: 0.9, delay: t.nameAt, ease }}>
          <div className="flex items-baseline pl-6 pr-1 font-semibold leading-none tracking-tight" style={{ fontSize: size, color: 'var(--text)' }}>
            {chars.map((ch, i) => letter(ch, i, { opacity: 0, y: 14, filter: 'blur(8px)' }))}
          </div>
        </motion.div>
      </div>
    )

  if (k === 'zoom')
    return (
      <div className="relative flex flex-col items-center gap-7">
        <motion.span className="absolute top-[60px] left-1/2 size-40 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: 'var(--accent)' }} initial={{ scale: 0, opacity: 0.7 }} animate={{ scale: 4, opacity: 0 }} transition={{ duration: 1.1, delay: 0.35, ease: 'easeOut' }} />
        <motion.div initial={{ scale: 2.6, opacity: 0, rotate: -8 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 13, delay: 0.15 }}><IntroIcon icon={icon} size={120} /></motion.div>
        <div className="flex flex-col items-center gap-3">
          <div className="flex font-bold leading-none tracking-tight" style={{ fontSize: size, color: 'var(--text)' }}>
            {chars.map((ch, i) => letter(ch, i, { opacity: 0, y: 34, scale: 0.6 }, { type: 'spring', stiffness: 380, damping: 18 }))}
          </div>
          <motion.span className="h-1 rounded-full" style={{ background: 'var(--accent)' }} initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 0.7, delay: t.letters[chars.length - 1] ?? 1, ease }} />
        </div>
      </div>
    )

  if (k === 'type')
    return (
      <div className="flex flex-col items-center gap-6">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: 0.1 }}><IntroIcon icon={icon} size={84} /></motion.div>
        <div className="flex items-center leading-none" style={{ fontSize: size, color: 'var(--text)', fontFamily: '"Cascadia Mono", Consolas, monospace' }}>
          <span className="mr-3 opacity-50">&gt;</span>
          {chars.map((ch, i) => letter(ch, i, { opacity: 0 }, { duration: 0.01 }))}
          <motion.span className="ml-1 inline-block" style={{ width: size * 0.55, height: size * 0.9, background: 'var(--accent)' }} animate={{ opacity: [1, 1, 0, 0] }} transition={{ duration: 0.8, repeat: Infinity, times: [0, 0.5, 0.5, 1] }} />
        </div>
      </div>
    )

  // blocks: the icon and then every letter drop in and bounce, like blocks placed in the game
  return (
    <div className="flex flex-col items-center gap-6">
      <motion.div initial={{ y: -260, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 15, delay: 0.1 }}><IntroIcon icon={icon} size={110} /></motion.div>
      <div className="flex gap-1.5 font-extrabold leading-none" style={{ fontSize: size, color: 'var(--text)' }}>
        {chars.map((ch, i) => (
          <motion.span key={i} className="inline-block whitespace-pre" style={{ textShadow: '0 4px 0 color-mix(in srgb, var(--accent) 70%, transparent)' }}
            initial={{ y: -320, opacity: 0, rotate: i % 2 ? 12 : -12 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 16, delay: t.letters[i] }}>
            {ch}
          </motion.span>
        ))}
      </div>
    </div>
  )
}
