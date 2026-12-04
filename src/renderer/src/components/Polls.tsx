import { Check, Vote } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Poll } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Group, cx } from '../ui'

/** Votes the developer opens in the panel; supporters answer here and the results go to the developer's Telegram. */
export function Polls() {
  const { t, attempt, dialogs, settings: s } = useApp()
  const [data, setData] = useState<{ canVote: boolean; polls: Poll[] }>()
  const [busy, setBusy] = useState(0)
  useEffect(() => {
    void api.account.polls().then(setData, () => undefined)
  }, [])
  if (!data?.polls.length) return null
  const vote = async (p: Poll, option: number) => {
    setBusy(p.id)
    const r = await attempt(() => api.account.vote(p.id, option))
    setBusy(0)
    if (r) setData((d) => d && { ...d, polls: d.polls.map((x) => (x.id === r.id ? r : x)) })
  }
  const date = (ms: number) => new Date(ms).toLocaleDateString(s.language === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long' })
  return (
    <Group title={t('poll.title')}>
      {!data.canVote && (
        <div className="flex items-center justify-between gap-3 p-4 text-[12.5px] text-muted">
          <span>{t('poll.onlySupporters')}</span>
          <Button size="sm" onClick={() => dialogs.setSupport('perks')}>{t('poll.support')}</Button>
        </div>
      )}
      {data.polls.map((p) => (
        <div key={p.id} className="flex flex-col gap-2 border-t border-line p-4 first:border-t-0">
          <div className="flex items-start gap-2">
            <Vote size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium">{p.title}</div>
              {p.about && <div className="mt-0.5 text-[12px] whitespace-pre-line text-muted">{p.about}</div>}
              <div className="mt-0.5 text-[11.5px] text-muted">{p.open ? (p.closes ? t('poll.until', { date: date(p.closes) }) : t('poll.open')) : t('poll.closed')}{p.total !== null ? ` · ${t('poll.votes', { n: p.total })}` : ''}</div>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            {p.options.map((o, i) => {
              const n = p.counts?.[i] ?? 0
              const pct = p.counts && p.total ? Math.round((n / p.total) * 100) : 0
              const mine = p.mine === i
              const can = data.canVote && p.open && busy !== p.id
              return (
                <button
                  key={i}
                  disabled={!can}
                  onClick={() => !mine && void vote(p, i)}
                  aria-pressed={mine}
                  className={cx('relative flex h-9 items-center overflow-hidden rounded-[10px] border px-3 text-left text-[12.5px] transition-colors', mine ? 'border-accent' : 'border-line', can && !mine && 'hover:bg-hover', !can && 'cursor-default')}
                >
                  {p.counts && <span aria-hidden className="absolute inset-y-0 left-0 bg-hover" style={{ width: `${pct}%` }} />}
                  <span className="relative flex flex-1 items-center gap-2">
                    {mine && <Check size={13} aria-hidden />}
                    {o}
                  </span>
                  {p.counts && <span className="relative text-[11.5px] text-muted">{pct}%</span>}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </Group>
  )
}
