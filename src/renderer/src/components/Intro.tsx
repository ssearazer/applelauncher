import { AnimatePresence, motion, type TargetAndTransition, type Transition } from 'framer-motion'
import { useEffect, useState } from 'react'
import { playIntroSound } from '../intro-sound'
import { playIntro20Sound } from '../intro20-sound'
import { INTRO20_END, Intro20 } from './Intro20'
import { themeDef } from '../../../shared/themes'
import { useApp } from '../state'
import { brand } from '../brand'
import type { Look } from '../../../shared/brand'

const ease = [0.22, 1, 0.36, 1] as const
let played = false // StrictMode mounts twice in dev; the intro (and its sound) runs once per launch

/** Launch animation: AppleLauncher's 2.0 splash (Intro20), or a made launcher's own animation. Click or any key skips it. */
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
    // AppleLauncher itself opens with the 2.0 splash; made launchers keep their own animation
    const stopSound = !sound ? undefined : ownTimes ? playIntroSound(ownTimes) : playIntro20Sound()
    const end = setTimeout(() => setShow(false), (ownTimes ? ownTimes.end : INTRO20_END) * 1000)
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
          {own ? <BrandIntroArt kind={own.kind} name={own.name} icon={own.icon} /> : <Intro20 en={settings.language === 'en'} />}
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
