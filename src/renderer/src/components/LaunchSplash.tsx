import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { api, useApp } from '../state'
import { Button } from '../ui'

const LOADING = ['preparing', 'downloading', 'verifying', 'launching'] as const
type Loading = (typeof LOADING)[number]
const isLoading = (p: string): p is Loading => (LOADING as readonly string[]).includes(p)

/** Full-window loading screen with the supporter's own picture while the game is being prepared. */
export function LaunchSplash() {
  const { t, settings, supporter, launch, instances } = useApp()
  const [img, setImg] = useState<string>()
  const [hidden, setHidden] = useState(false)
  const on = supporter.active && settings.splash
  const phase = launch.phase
  const loading = isLoading(phase)

  useEffect(() => {
    if (!on) return
    let live = true
    api.supporter.heroImage().then((u) => live && setImg(u), () => undefined)
    return () => {
      live = false
    }
  }, [on, settings.heroImage])
  // hidden only for the current launch
  useEffect(() => {
    if (!loading) setHidden(false)
  }, [loading])

  const inst = instances.find((i) => i.id === launch.instanceId)
  const pct = launch.progress !== undefined ? Math.round(launch.progress * 100) : undefined
  return (
    <AnimatePresence>
      {on && loading && !hidden && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: settings.animations ? 0.3 : 0 }}
          className="fixed inset-0 z-[60] flex flex-col justify-end overflow-hidden bg-black"
          role="status"
          aria-live="polite"
        >
          {img ? (
            <img src={img} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />
          ) : (
            <div className="hero-aurora absolute -inset-[20%]" aria-hidden />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" aria-hidden />
          <div className="relative flex items-end justify-between gap-6 p-10 text-white">
            <div className="min-w-0 flex-1">
              <p className="mb-1 truncate text-[28px] font-semibold tracking-tight">{inst?.name ?? 'Minecraft'}</p>
              <p className="mb-4 truncate text-[13px] text-white/70">{launch.detail ?? (isLoading(phase) ? t(`splash.${phase}`) : '')}</p>
              <div className="h-1.5 w-full max-w-xl overflow-hidden rounded-full bg-white/20">
                <div className={pct === undefined ? 'h-full w-1/3 animate-pulse rounded-full bg-white/80' : 'h-full rounded-full bg-white transition-[width] duration-300'} style={pct === undefined ? undefined : { width: `${pct}%` }} />
              </div>
            </div>
            <Button size="sm" onClick={() => setHidden(true)}>{t('splash.hide')}</Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
