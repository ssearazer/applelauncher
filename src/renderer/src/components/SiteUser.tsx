import type { SiteUser } from '../../../shared/types'
import { cx } from '../ui'

export const SITE = 'https://applelauncher.site'

/** Avatar of an applelauncher.site profile, with the supporter's frame when there is one. */
export function SiteAvatar({ user, size = 32 }: { user: Pick<SiteUser, 'id' | 'nick' | 'avatar' | 'frame'>; size?: number }) {
  const cls = cx('shrink-0 rounded-full object-cover', user.frame && `fr-${user.frame}`)
  if (user.avatar) return <img src={`${SITE}/api/acc/avatar/${user.id}?v=${user.avatar}`} width={size} height={size} alt="" draggable={false} className={cls} style={{ width: size, height: size }} />
  return (
    <span aria-hidden className={cx(cls, 'grid place-items-center bg-press font-semibold text-fg')} style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {(user.nick || '?').slice(0, 1).toUpperCase()}
    </span>
  )
}

/** Nickname in the supporter's colour. */
export const SiteNick = ({ user, className }: { user: Pick<SiteUser, 'nick' | 'color'>; className?: string }) => (
  <span className={cx(user.color && `nc-${user.color}`, className)}>{user.nick}</span>
)
