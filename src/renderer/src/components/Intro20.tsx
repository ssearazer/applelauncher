import { useEffect, useRef } from 'react'
import { playSplash } from '../al20/al20.js'
import '../al20/al20.css'

export { SPLASH_END as INTRO20_END } from '../al20/al20.js'

/**
 * AppleLauncher 2.0 splash (al20.js, shared with the site's download page): the jump to light speed and the flash from the
 * site's owner profile, the apple and its orbit drawn by light, "1.9" rolling over to "2.0", and the tagline.
 */
export function Intro20({ en }: { en: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => (host.current ? playSplash(host.current, { en }) : undefined), [en])
  return <div ref={host} />
}
