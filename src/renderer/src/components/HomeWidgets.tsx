import { Activity, Camera, ChevronDown, Plus, Sparkles } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { QuickActionId } from '../../../shared/home-layout'
import type { ChangelogEntry, ScreenshotItem } from '../../../shared/types'
import { useServerStatus } from '../server-status'
import { api, useApp } from '../state'
import { Button, Skeleton, cx } from '../ui'
import { ACTION_ICON } from './home-meta'
import { Markdown } from './Markdown'
import { ServerIcon, StatusLine } from './ServerParts'
import { RecapDialog, SessionsDialog } from './Recap'

export interface HomeAction { run: () => void; disabled?: boolean }

/** Card with a title and an optional action in the corner; the frame of every widget on the home page. */
export function SectionCard({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="shrink-0 rounded-[24px] border border-line bg-card p-5">
      <header className="mb-4 flex min-h-8 items-center justify-between gap-3 px-1">
        <h2 className="text-[22px] leading-tight font-bold tracking-[-0.025em]">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  )
}

/* ---------- quick actions ---------- */

export function QuickSection({ ids, actions }: { ids: QuickActionId[]; actions: Record<QuickActionId, HomeAction> }) {
  const { t } = useApp()
  return (
    <SectionCard title={t('sect.quick')}>
      {ids.length === 0 ? (
        <p className="px-1 text-[13px] text-muted">{t('homeEdit.noQuick')}</p>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          {ids.map((id) => {
            const Icon = ACTION_ICON[id]
            const a = actions[id]
            return (
              <button
                key={id}
                onClick={a.run}
                disabled={a.disabled}
                className="flex h-[60px] min-w-0 items-center gap-3.5 rounded-[16px] border border-line bg-hover px-4 text-left text-[14px] font-medium transition-colors hover:bg-press disabled:opacity-40 disabled:hover:bg-hover"
              >
                <Icon size={20} className="shrink-0" aria-hidden />
                <span className="truncate">{t(`home.act.${id}`)}</span>
              </button>
            )
          })}
        </div>
      )}
    </SectionCard>
  )
}

/* ---------- servers ---------- */

function ServerMini({ id }: { id: string }) {
  const { t, servers, join } = useApp()
  const server = servers.find((s) => s.id === id)!
  const { status, loading } = useServerStatus(server)
  return (
    <li className="flex h-[60px] items-center gap-3.5 rounded-[16px] border border-line bg-hover py-2 pr-2.5 pl-3">
      <ServerIcon status={status} size={40} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{server.name}</div>
        <div className="truncate text-[12px] text-muted">{server.address}</div>
      </div>
      <StatusLine status={status} loading={loading} className="hidden shrink-0 sm:flex" />
      <Button variant="primary" className="h-9 px-4" onClick={() => join.open(server.id)}>{t('servers.join')}</Button>
    </li>
  )
}

export function ServersSection() {
  const { t, servers, go } = useApp()
  // the server played last comes first
  const shown = [...servers].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) || b.created - a.created).slice(0, 4)
  return (
    <SectionCard title={t('sect.servers')} action={<Button size="sm" variant="ghost" onClick={() => go('servers')}>{servers.length > shown.length ? t('servers.all') : t('servers.add')}</Button>}>
      {shown.length === 0 ? (
        <div className="flex items-center justify-between gap-4 px-1">
          <p className="text-[13px] text-muted">{t('servers.emptyText')}</p>
          <Button className="shrink-0" onClick={() => go('servers')}><Plus size={14} /> {t('servers.add')}</Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {shown.map((s) => <ServerMini key={s.id} id={s.id} />)}
        </ul>
      )}
    </SectionCard>
  )
}

/* ---------- news: the launcher's latest releases ---------- */

export function NewsSection() {
  const { t, settings } = useApp()
  const [items, setItems] = useState<ChangelogEntry[]>()
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(0)
  useEffect(() => {
    let alive = true
    api.app.news().then((l) => alive && setItems(l), () => alive && setFailed(true))
    return () => { alive = false }
  }, [])
  const date = (d: string) => (d ? new Date(d).toLocaleDateString(settings.language === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' }) : '')
  return (
    <SectionCard title={t('sect.news')}>
      {failed ? (
        <p className="px-1 text-[13px] text-muted">{t('news.error')}</p>
      ) : !items ? (
        <Skeleton className="h-16 w-full rounded-[16px]" />
      ) : items.length === 0 ? (
        <p className="px-1 text-[13px] text-muted">{t('news.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((n, i) => (
            <li key={n.version} className="overflow-hidden rounded-[16px] border border-line bg-hover">
              <button onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{n.title}</span>
                <span className="shrink-0 text-[12px] text-muted">{date(n.date)}</span>
                <ChevronDown size={16} aria-hidden className={cx('shrink-0 text-muted transition-transform', open === i && 'rotate-180')} />
              </button>
              {open === i && n.body && (
                <div className="max-h-[260px] overflow-y-auto border-t border-line px-4 py-3">
                  <Markdown text={n.body} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}

/* ---------- statistics ---------- */

export function StatsSection() {
  const { t, instances, settings } = useApp()
  const [open, setOpen] = useState<'recap' | 'graphs'>()
  // in December (and January, for the year that ended) the recap is new until the player opens it
  const now = new Date()
  const recapYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()
  const recapNew = (now.getMonth() === 11 || now.getMonth() === 0) && settings.recapSeen < recapYear
  const total = instances.reduce((n, i) => n + (i.playtime ?? 0), 0)
  const launches = instances.reduce((n, i) => n + (i.launches ?? 0), 0)
  const fav = [...instances].sort((a, b) => (b.playtime ?? 0) - (a.playtime ?? 0))[0]
  const minutes = Math.floor(total / 60_000)
  const time = minutes >= 60 ? t('stats.hours', { h: Math.floor(minutes / 60), m: minutes % 60 }) : t('stats.minutes', { m: minutes })
  const tiles: [string, string][] = [
    [t('stats.playtime'), time],
    [t('stats.launches'), String(launches)],
    [t('stats.packs'), String(instances.length)],
    [t('stats.favorite'), fav && (fav.playtime ?? 0) > 0 ? fav.name : t('stats.none')]
  ]
  return (
    <SectionCard
      title={t('sect.stats')}
      action={
        <div className="flex gap-2">
          <Button size="sm" variant={recapNew ? 'primary' : 'secondary'} onClick={() => setOpen('recap')}><Sparkles size={13} /> {t('recap.button', { year: recapYear })}</Button>
          <Button size="sm" onClick={() => setOpen('graphs')}><Activity size={13} /> {t('graph.button')}</Button>
        </div>
      }
    >
      <RecapDialog open={open === 'recap'} onClose={() => setOpen(undefined)} />
      <SessionsDialog open={open === 'graphs'} onClose={() => setOpen(undefined)} />
      <dl className="grid grid-cols-4 gap-3">
        {tiles.map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-[16px] border border-line bg-hover px-4 py-3">
            <dd className="truncate text-[20px] leading-tight font-semibold tracking-[-0.02em]" title={value}>{value}</dd>
            <dt className="mt-1 truncate text-[12px] text-muted">{label}</dt>
          </div>
        ))}
      </dl>
    </SectionCard>
  )
}

/* ---------- screenshots ---------- */

export function ScreenshotsSection() {
  const { t, selected, attempt } = useApp()
  const [shots, setShots] = useState<ScreenshotItem[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    api.screenshots.list(4).then((l) => alive && setShots(l), () => alive && setFailed(true))
    return () => { alive = false }
  }, [])
  return (
    <SectionCard
      title={t('sect.screenshots')}
      action={<Button size="sm" variant="ghost" disabled={!selected} onClick={() => selected && void attempt(() => api.screenshots.folder(selected.id))}><Camera size={13} /> {t('shots.folder')}</Button>}
    >
      {failed ? (
        <p className="px-1 text-[13px] text-muted">{t('shots.error')}</p>
      ) : !shots ? (
        <Skeleton className="h-24 w-full rounded-[16px]" />
      ) : shots.length === 0 ? (
        <p className="px-1 text-[13px] text-muted">{t('shots.empty')}</p>
      ) : (
        <ul className="grid grid-cols-4 gap-3">
          {shots.map((s) => (
            <li key={`${s.instanceId}/${s.file}`}>
              <button onClick={() => void attempt(() => api.screenshots.open(s.instanceId, s.file))} title={s.file} className="block aspect-video w-full overflow-hidden rounded-[14px] border border-line bg-hover transition-opacity hover:opacity-85">
                <img src={s.thumb} alt={s.file} draggable={false} className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}
