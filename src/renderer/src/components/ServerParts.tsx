import { Server as ServerGlyph } from 'lucide-react'
import type { ServerStatus } from '../../../shared/servers'
import { useApp } from '../state'
import { cx } from '../ui'

/** The server's own picture when it has one, otherwise a neutral tile. */
export function ServerIcon({ status, size = 44 }: { status?: ServerStatus; size?: number }) {
  if (status?.icon) return <img src={status.icon} alt="" width={size} height={size} draggable={false} style={{ width: size, height: size }} className="shrink-0 rounded-[12px] border border-line [image-rendering:pixelated]" />
  return (
    <span style={{ width: size, height: size }} className="grid shrink-0 place-items-center rounded-[12px] border border-line bg-hover text-muted">
      <ServerGlyph size={Math.round(size * 0.42)} aria-hidden />
    </span>
  )
}

/** "● 12 of 100 · 34 ms" / "○ Offline" / "Checking…" */
export function StatusLine({ status, loading, className }: { status?: ServerStatus; loading?: boolean; className?: string }) {
  const { t } = useApp()
  if (!status) return <span className={cx('text-[12px] text-muted', className)}>{t('servers.checking')}</span>
  return (
    <span className={cx('flex items-center gap-1.5 text-[12px]', status.online ? 'text-fg' : 'text-muted', loading && 'opacity-60', className)} title={status.online ? undefined : status.error}>
      <span aria-hidden className={cx('size-2 shrink-0 rounded-full', status.online ? 'bg-accent' : 'border border-muted')} />
      {status.online ? (
        <span className="truncate">
          {status.players ? t('servers.players', { online: status.players.online, max: status.players.max }) : ''}
          {status.ping !== undefined && <span className="text-muted">{status.players ? ' · ' : ''}{status.ping} {t('servers.ms')}</span>}
        </span>
      ) : (
        <span className="truncate">{t('servers.offline')}</span>
      )}
    </span>
  )
}
