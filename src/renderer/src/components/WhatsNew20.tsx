import { useEffect } from 'react'
import { playTour, SPLASH_END } from '../al20/al20.js'
import '../al20/al20.css'

import { brand } from '../brand'
import { api, useApp } from '../state'

const SEEN = 'al20-tour' // once per computer
const PREVIEW = 'al20-preview' // set to '1' to see the clips on every start (testing before the 2.0 release)

/**
 * "What's new in 2.0": on the first start of version 2.x the clips (al20.js, the same ones the site shows while the installer
 * downloads) play right after the splash. AppleLauncher only: made launchers never show them.
 */
export function WhatsNew20() {
  const { settings, go, update } = useApp()
  const en = settings.language === 'en'
  useEffect(() => {
    if (brand) return
    let stop: (() => void) | undefined
    let timer = 0
    let off = false
    const preview = localStorage.getItem(PREVIEW) === '1'
    api.app.info().then(({ version }) => {
      if (off || (!preview && (Number(version.split('.')[0]) < 2 || localStorage.getItem(SEEN)))) return
      // the splash plays first (unless animations are off); the clips follow it
      const splash = settings.animations && !matchMedia('(prefers-reduced-motion: reduce)').matches
      timer = window.setTimeout(() => {
        localStorage.setItem(SEEN, '1')
        stop = playTour(document.body, {
          en,
          // the clips stand in for the release notes of 2.0, so that window does not open on top of the builder afterwards
          onClose: update.closeChangelog,
          sound: settings.animations,
          end: {
            text: en ? 'Everything is in the Launcher builder in the sidebar.' : 'Всё это — в «Конструкторе лаунчера» в боковом меню.',
            primary: { label: en ? 'Open the builder' : 'Открыть конструктор', onClick: () => go('builder') },
            secondary: { label: en ? 'Later' : 'Позже' }
          }
        })
      }, splash ? (SPLASH_END - 0.2) * 1000 : 600)
    }, () => undefined)
    return () => {
      off = true
      clearTimeout(timer)
      stop?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}
