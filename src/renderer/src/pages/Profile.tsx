// The player's page: the applelauncher.site profile (cover, avatar, badges) and play statistics from this computer.
import { CalendarDays, Clock, Flame, Gamepad2, Play, Trophy, UserRound } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameSession, SiteProfile } from '../../../shared/types'
import { hoursText, playStats } from '../../../shared/stats'
import { ProfileIcon } from '../components/Library'
import { useSiteProfile } from '../components/Shell'
import { SITE, SiteAvatar } from '../components/SiteUser'
import { api, useApp } from '../state'
import { Button, Empty, PageHeader, cx } from '../ui'

const RANK = { moder: 'border-[#64d2ff]/60 text-[#64d2ff]', helper: 'border-[#30d158]/60 text-[#30d158]', tester: 'border-[#bf5af2]/60 text-[#bf5af2]' } as const

/** The night sky of the owner's card, like on the site: slow twinkling stars and now and then a falling one. */
function Sky() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    const g = c?.getContext('2d')
    if (!c || !g) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    let w = 0, h = 0, raf = 0, next = 0
    const stars = Array.from({ length: 140 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + 0.3, p: Math.random() * 6.28 }))
    let fall: { x: number; y: number; t: number } | null = null
    const size = () => {
      w = c.clientWidth
      h = c.clientHeight
      c.width = w * dpr
      c.height = h * dpr
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(c)
    const draw = (t: number) => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      for (const s of stars) {
        g.globalAlpha = still ? 0.7 : 0.35 + 0.45 * Math.sin(t / 900 + s.p) ** 2
        g.fillStyle = '#fff'
        g.beginPath()
        g.arc(s.x * w, s.y * h, s.r, 0, 6.28)
        g.fill()
      }
      if (!still) {
        if (!fall && t > next) fall = { x: Math.random() * w * 0.7 + w * 0.2, y: Math.random() * h * 0.4, t }
        if (fall) {
          const k = (t - fall.t) / 900
          const x = fall.x - k * 260, y = fall.y + k * 120
          const grad = g.createLinearGradient(x, y, x + 70, y - 32)
          grad.addColorStop(0, 'rgba(255,255,255,0.9)')
          grad.addColorStop(1, 'rgba(255,255,255,0)')
          g.globalAlpha = 1 - k
          g.strokeStyle = grad
          g.lineWidth = 1.6
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(x + 70, y - 32)
          g.stroke()
          if (k >= 1) { fall = null; next = t + 2500 + Math.random() * 4000 }
        }
        raf = requestAnimationFrame(draw)
      }
    }
    raf = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [])
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />
}

function Card({ site }: { site: SiteProfile | null }) {
  const { t, account, supporter, go } = useApp()
  const owner = !!site?.owner
  const nick = site?.nick || account?.name || t('accounts.none')
  return (
    <section className={cx('relative isolate overflow-hidden rounded-[24px] border', owner ? 'profile-sky border-[#2b2f55]' : 'border-line bg-card')}>
      {owner && <Sky />}
      {!owner && site?.cover ? <img src={`${SITE}/api/acc/cover/${site.id}?v=${site.cover}`} alt="" className="absolute inset-x-0 top-0 -z-10 h-[150px] w-full object-cover opacity-70" /> : null}
      {!owner && <div className="absolute inset-x-0 top-0 -z-10 h-[150px] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--accent)_22%,transparent),transparent)]" />}
      <div className="flex items-end gap-5 px-6 pt-[86px] pb-6">
        <span className={cx('shrink-0 rounded-full', owner ? 'profile-ring p-1' : 'border-4 border-card')}>
          {site?.id ? <SiteAvatar user={{ id: site.id, nick: site.nick ?? '', avatar: site.avatar, frame: site.frame }} size={96} /> : <span className="grid size-24 place-items-center rounded-full bg-press text-muted"><UserRound size={36} /></span>}
        </span>
        <div className="min-w-0 flex-1 pb-1">
          <h2 className={cx('truncate text-[30px] leading-tight font-bold tracking-[-0.02em]', owner ? 'profile-nick' : site?.nickColor && `nc-${site.nickColor}`)}>{nick}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
            {owner ? <span className="profile-badge relative overflow-hidden rounded-full border border-[#ffd60a]/60 bg-[#ffd60a]/15 px-2.5 py-0.5 font-semibold text-[#ffd60a]">{t('badge.owner')}</span>
              : site?.mod ? <span className="rounded-full border border-[#ff453a]/60 bg-[#ff453a]/15 px-2.5 py-0.5 font-semibold text-[#ff6961]">Admin</span>
              : site?.rank ? <span className={cx('rounded-full border px-2.5 py-0.5 font-semibold', RANK[site.rank])}>{t(`badge.${site.rank}`)}</span> : null}
            {(supporter.active || site?.supporter) && <span className="rounded-full border border-accent/50 px-2.5 py-0.5 font-semibold text-accent">{t('sup.badge')}</span>}
            {account && <span className={owner ? 'text-[#c9cde8]' : 'text-muted'}>Minecraft: {account.name}</span>}
            {site && site.tenure > 0 && <span className={owner ? 'text-[#c9cde8]' : 'text-muted'}>· {t('acc.tenureValue', { n: site.tenure })}</span>}
          </div>
        </div>
        {!site?.id && <Button size="sm" onClick={() => go('settings')}>{t('prof.link')}</Button>}
      </div>
    </section>
  )
}

function Tile({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[18px] border border-line bg-card p-4">
      <div className="flex items-center gap-2 text-[12px] text-muted">{icon}{label}</div>
      <div className="mt-2 text-[24px] font-semibold tracking-[-0.02em] tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 truncate text-[12px] text-muted">{hint}</div>}
    </div>
  )
}

export function Profile() {
  const site = useSiteProfile()
  const { t, settings, instances, setSettings, attempt, account, dialogs, go } = useApp()
  const [list, setList] = useState<GameSession[]>()
  useEffect(() => void api.sessions.list().then(setList, () => setList([])), [])
  const lang = settings.language === 'en' ? 'en' : 'ru'
  const st = useMemo(() => (list ? playStats(list) : undefined), [list])
  const byId = useMemo(() => new Map(instances.map((i) => [i.id, i])), [instances])
  const days = lang === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
  const maxDay = st ? Math.max(1, ...st.weekdays) : 1
  const maxPack = st?.packs[0]?.ms || 1
  const diff = st && st.month.prev ? Math.round(((st.month.ms - st.month.prev) / st.month.prev) * 100) : null
  const play = async (id: string) => {
    if (!account) return dialogs.setAccounts(true)
    await setSettings({ selectedInstance: id })
    await attempt(() => api.launch.start(id))
  }
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('nav.profile')} subtitle={t('prof.subtitle')} />
      <Card site={site} />
      {!st ? null : st.sessions === 0 ? (
        <Empty icon={<Gamepad2 size={20} />} title={t('prof.empty')} text={t('prof.emptyText')} action={<Button variant="primary" onClick={() => go('packs')}>{t('nav.packs')}</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 min-[1100px]:grid-cols-4">
            <Tile icon={<Clock size={14} />} label={t('prof.total')} value={hoursText(st.total, lang)} hint={t('prof.sessions', { n: st.sessions })} />
            <Tile icon={<CalendarDays size={14} />} label={t('prof.month')} value={hoursText(st.month.ms, lang)} hint={diff === null ? t('prof.monthDays', { n: st.month.days }) : t(diff >= 0 ? 'prof.more' : 'prof.less', { n: Math.abs(diff) })} />
            <Tile icon={<Trophy size={14} />} label={t('prof.longest')} value={st.longest ? hoursText(st.longest.dur, lang) : '—'} hint={st.longest ? `${st.longest.name}, ${new Date(st.longest.at).toLocaleDateString(lang)}` : undefined} />
            <Tile icon={<Flame size={14} />} label={t('prof.streak')} value={t('prof.streakValue', { n: st.streak })} hint={st.month.top ? t('prof.monthTop', { name: st.month.top }) : undefined} />
          </div>
          <div className="grid gap-3 min-[1100px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <section className="rounded-[18px] border border-line bg-card p-5">
              <h3 className="mb-4 text-[14px] font-semibold">{t('prof.byPack')}</h3>
              <ul className="flex flex-col gap-3">
                {st.packs.slice(0, 6).map((p, i) => {
                  const inst = byId.get(p.id)
                  return (
                    <li key={p.id} className="flex items-center gap-3">
                      {inst ? <ProfileIcon inst={inst} size={34} /> : <span className="grid size-[34px] place-items-center rounded-[10px] border border-line text-muted"><Gamepad2 size={15} /></span>}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3 text-[13px]"><span className="truncate font-medium">{inst?.name ?? p.name}</span><span className="shrink-0 text-muted tabular-nums">{hoursText(p.ms, lang)}</span></div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-hover"><div className="stat-bar h-full rounded-full bg-accent" style={{ width: `${Math.max(3, (p.ms / maxPack) * 100)}%`, animationDelay: `${i * 70}ms` }} /></div>
                      </div>
                      {inst && <button type="button" onClick={() => void play(inst.id)} aria-label={t('packs.open')} title={t('packs.open')} className="grid size-8 place-items-center rounded-[9px] text-muted hover:bg-hover hover:text-fg"><Play size={14} fill="currentColor" /></button>}
                    </li>
                  )
                })}
              </ul>
            </section>
            <section className="rounded-[18px] border border-line bg-card p-5">
              <h3 className="mb-4 text-[14px] font-semibold">{t('prof.byDay')}</h3>
              <div className="flex h-[150px] items-end gap-2" role="img" aria-label={days.map((d, i) => `${d}: ${hoursText(st.weekdays[i], lang)}`).join(', ')}>
                {st.weekdays.map((v, i) => (
                  <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${days[i]}: ${hoursText(v, lang)}`}>
                    <div className={cx('stat-col w-full rounded-[6px]', v === maxDay ? 'bg-accent' : 'bg-press')} style={{ height: `${Math.max(4, (v / maxDay) * 100)}%`, animationDelay: `${i * 50}ms` }} />
                    <span className="text-[11px] text-muted">{days[i]}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[12px] text-muted">{t('prof.note')}</p>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
