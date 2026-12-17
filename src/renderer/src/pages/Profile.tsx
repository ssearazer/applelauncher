// The player's page: the applelauncher.site profile (cover, avatar, badges) and play statistics from this computer.
import { CalendarDays, ChevronLeft, Clock, Flame, Gamepad2, ImageUp, Loader2, MessageSquare, Pencil, Play, Search, Trophy, UserRound } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ForumAuthor, GameSession, OwnProfile, PublicUser } from '../../../shared/types'
import { hoursText, playStats } from '../../../shared/stats'
import { ProfileIcon } from '../components/Library'
import { useSiteProfile } from '../components/Shell'
import { SITE, SiteAvatar, SiteNick } from '../components/SiteUser'
import { openTopic, shrinkImage, takeUser } from '../components/people'
import { api, useApp } from '../state'
import { Button, Empty, Modal, PageHeader, Skeleton, cx } from '../ui'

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

type CardUser = { id: number | null; nick: string | null; avatar: number; frame?: string; color?: string; cover: number; owner?: boolean; mod?: boolean; rank?: 'moder' | 'helper' | 'tester'; supporter?: boolean; tenure: number; mc?: string }

function Card({ u, children }: { u: CardUser; children?: React.ReactNode }) {
  const { t } = useApp()
  const owner = !!u.owner
  return (
    <section className={cx('relative isolate overflow-hidden rounded-[24px] border', owner ? 'profile-sky border-[#2b2f55]' : 'border-line bg-card')}>
      {owner && <Sky />}
      {!owner && u.cover && u.id ? <img src={`${SITE}/api/acc/cover/${u.id}?v=${u.cover}`} alt="" className="absolute inset-x-0 top-0 -z-10 h-[150px] w-full object-cover opacity-70" /> : null}
      {!owner && <div className="absolute inset-x-0 top-0 -z-10 h-[150px] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--accent)_22%,transparent),transparent)]" />}
      <div className="flex items-end gap-5 px-6 pt-[86px] pb-6">
        <span className={cx('shrink-0 rounded-full', owner ? 'profile-ring p-1' : 'border-4 border-card')}>
          {u.id ? <SiteAvatar user={{ id: u.id, nick: u.nick ?? '', avatar: u.avatar, frame: u.frame }} size={96} /> : <span className="grid size-24 place-items-center rounded-full bg-press text-muted"><UserRound size={36} /></span>}
        </span>
        <div className="min-w-0 flex-1 pb-1">
          <h2 className={cx('truncate text-[30px] leading-tight font-bold tracking-[-0.02em]', owner ? 'profile-nick' : u.color && `nc-${u.color}`)}>{u.nick || t('accounts.none')}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
            {owner ? <span className="profile-badge relative overflow-hidden rounded-full border border-[#ffd60a]/60 bg-[#ffd60a]/15 px-2.5 py-0.5 font-semibold text-[#ffd60a]">{t('badge.owner')}</span>
              : u.mod ? <span className="rounded-full border border-[#ff453a]/60 bg-[#ff453a]/15 px-2.5 py-0.5 font-semibold text-[#ff6961]">Admin</span>
              : u.rank ? <span className={cx('rounded-full border px-2.5 py-0.5 font-semibold', RANK[u.rank])}>{t(`badge.${u.rank}`)}</span> : null}
            {u.supporter && <span className="rounded-full border border-accent/50 px-2.5 py-0.5 font-semibold text-accent">{t('sup.badge')}</span>}
            {u.mc && <span className={owner ? 'text-[#c9cde8]' : 'text-muted'}>Minecraft: {u.mc}</span>}
            {u.tenure > 0 && <span className={owner ? 'text-[#c9cde8]' : 'text-muted'}>· {t('acc.tenureValue', { n: u.tenure })}</span>}
          </div>
        </div>
        {children}
      </div>
    </section>
  )
}

/** Finding a player by nickname; picking one opens their profile here. */
function PlayerSearch({ onPick }: { onPick: (id: number) => void }) {
  const { t } = useApp()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<ForumAuthor[]>([])
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) return setHits([])
    const id = setTimeout(() => void api.account.findUsers(term).then((r) => setHits(r.users), () => setHits([])), 250)
    return () => clearTimeout(id)
  }, [q])
  return (
    <div className="relative">
      <label className="flex h-10 items-center gap-2 rounded-[12px] border border-line bg-card px-3 transition-colors focus-within:border-accent/60">
        <Search size={15} className="text-muted" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('prof.find')} aria-label={t('prof.find')} className="min-w-0 flex-1 bg-transparent text-[13px] outline-none" />
      </label>
      {hits.length > 0 && (
        <ul className="glass absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-[14px] border border-line p-1 shadow-[var(--shadow-pop)]">
          {hits.map((u) => (
            <li key={u.id}>
              <button type="button" onClick={() => { setQ(''); setHits([]); onPick(u.id) }} className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] hover:bg-hover">
                <SiteAvatar user={{ id: u.id, nick: u.nick ?? '', avatar: u.avatar ?? 0, frame: u.frame }} size={26} />
                <SiteNick user={{ nick: u.nick ?? '', color: u.color }} className="font-medium" />
                {u.mc && u.mc.toLowerCase() !== (u.nick ?? '').toLowerCase() && <span className="text-[12px] text-muted">· {u.mc}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Someone else's page: what the site shows about them, and their newest topics. */
function OtherProfile({ id, onBack }: { id: number; onBack: () => void }) {
  const { t, settings, go } = useApp()
  const [u, setU] = useState<PublicUser | null>()
  useEffect(() => { setU(undefined); void api.account.user(id).then(setU, () => setU(null)) }, [id])
  const lang = settings.language === 'en' ? 'en' : 'ru'
  if (u === undefined) return <Skeleton className="h-[220px] rounded-[24px]" />
  if (u === null) return <Empty icon={<UserRound size={20} />} title={t('prof.notFound')} text={t('prof.notFoundText')} action={<Button onClick={onBack}>{t('prof.back')}</Button>} />
  return (
    <div className="flex flex-col gap-4">
      <Card u={{ id: u.id, nick: u.nick, avatar: u.avatar ?? 0, frame: u.frame, color: u.color, cover: u.cover, owner: u.owner, mod: u.mod, rank: u.rank, supporter: u.supporter, tenure: u.tenure ?? 0, mc: u.mc }} />
      <div className="grid grid-cols-2 gap-3 min-[1100px]:grid-cols-4">
        <Tile icon={<MessageSquare size={14} />} label={t('prof.posts')} value={String(u.posts)} />
        <Tile icon={<CalendarDays size={14} />} label={t('prof.joined')} value={new Date(u.joined).toLocaleDateString(lang)} />
      </div>
      {(u.about || u.hobbies.length > 0) && (
        <section className="rounded-[20px] border border-line bg-card p-5">
          {u.about && <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap">{u.about}</p>}
          {u.hobbies.length > 0 && <div className={cx('flex flex-wrap gap-1.5', u.about && 'mt-3')}>{u.hobbies.map((h) => <span key={h} className="rounded-full bg-press px-2.5 py-1 text-[12px]">{h}</span>)}</div>}
        </section>
      )}
      {u.topics.length > 0 && (
        <section className="rounded-[20px] border border-line bg-card p-2">
          <h3 className="px-3 pt-2 pb-1 text-[13px] font-semibold">{t('prof.topics')}</h3>
          {u.topics.map((x) => (
            <button key={x.id} type="button" onClick={() => { openTopic(x.id); go('forum') }} className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2 text-left text-[13px] hover:bg-hover">
              <span className="min-w-0 flex-1 truncate">{x.title}</span>
              <span className="shrink-0 text-[12px] text-muted">{t('forum.replies', { n: x.replies })}</span>
            </button>
          ))}
        </section>
      )}
    </div>
  )
}

/** Editing the own site profile right here: nickname, about, interests, Minecraft name, avatar and cover. */
export function EditProfile({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { t, toast, supporter } = useApp()
  const [p, setP] = useState<OwnProfile>()
  const [nick, setNick] = useState('')
  const [about, setAbout] = useState('')
  const [hobbies, setHobbies] = useState('')
  const [mc, setMc] = useState('')
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  const fill = (x: OwnProfile) => { setP(x); setNick(x.nick ?? ''); setAbout(x.about); setHobbies(x.hobbies.join(', ')); setMc(x.mc) }
  useEffect(() => { if (open) { setError(undefined); void api.account.ownFull().then(fill, (e: Error) => setError(e.message)) } }, [open])
  const done = (x: OwnProfile) => { setP(x); window.dispatchEvent(new Event('al-site-account')); onSaved() }
  const run = async (key: string, f: () => Promise<OwnProfile>) => {
    setBusy(key)
    setError(undefined)
    try { done(await f()); return true } catch (e) { setError((e as Error).message === 'too_big' ? t('prof.tooBig') : (e as Error).message); return false } finally { setBusy(undefined) }
  }
  const pick = (kind: 'avatar' | 'cover') => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = kind === 'avatar' && supporter.active ? 'image/png,image/jpeg,image/webp,image/gif' : 'image/png,image/jpeg,image/webp'
    input.onchange = () => {
      const f = input.files?.[0]
      if (f) void run(kind, async () => api.account.setPicture(kind, kind === 'avatar' ? await shrinkImage(f, 256, 256, 145_000) : await shrinkImage(f, 1200, 400, 290_000)))
    }
    input.click()
  }
  const save = async () => {
    const ok = await run('save', () => api.account.saveProfile({ nick: nick.trim(), about, hobbies: hobbies.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8), mc: mc.trim() }))
    if (ok) { toast(t('prof.saved')); onClose() }
  }
  const field = 'w-full rounded-[10px] border border-line bg-card px-3 py-2 text-[13px] outline-none transition-colors focus:border-accent/60'
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={t('prof.edit')} width={540}
      footer={<><Button onClick={onClose} disabled={!!busy}>{t('common.cancel')}</Button><Button variant="primary" disabled={!!busy || !p} onClick={() => void save()}>{busy === 'save' ? <Loader2 size={14} className="upd-spin" /> : null}{t('common.save')}</Button></>}>
      {!p ? (error ? <p role="alert" className="text-[13px] text-[#ff6961]">{error}</p> : <Skeleton className="h-[260px] rounded-[14px]" />) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            {p.id ? <SiteAvatar user={{ id: p.id, nick: p.nick ?? '', avatar: p.avatar, frame: p.frame }} size={56} /> : <span className="grid size-14 place-items-center rounded-full bg-press"><UserRound size={22} /></span>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={!!busy} onClick={() => pick('avatar')}>{busy === 'avatar' ? <Loader2 size={13} className="upd-spin" /> : <ImageUp size={13} />} {t('prof.avatar')}</Button>
              {p.avatar > 0 && <Button size="sm" disabled={!!busy} onClick={() => void run('avatar', () => api.account.removePicture('avatar'))}>{t('prof.remove')}</Button>}
              <Button size="sm" disabled={!!busy || !supporter.active} title={supporter.active ? undefined : t('prof.coverSup')} onClick={() => pick('cover')}>{busy === 'cover' ? <Loader2 size={13} className="upd-spin" /> : <ImageUp size={13} />} {t('prof.cover')}</Button>
              {p.cover > 0 && <Button size="sm" disabled={!!busy} onClick={() => void run('cover', () => api.account.removePicture('cover'))}>{t('prof.removeCover')}</Button>}
            </div>
          </div>
          <label className="flex flex-col gap-1 text-[12px] text-muted">{t('prof.nick')}<input className={field} value={nick} maxLength={20} onChange={(e) => setNick(e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-[12px] text-muted">{t('prof.about')}<textarea className={cx(field, 'min-h-[84px] resize-y')} value={about} maxLength={300} onChange={(e) => setAbout(e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-[12px] text-muted">{t('prof.hobbies')}<input className={field} value={hobbies} onChange={(e) => setHobbies(e.target.value)} placeholder={t('prof.hobbiesHint')} /></label>
          <label className="flex flex-col gap-1 text-[12px] text-muted">{t('prof.mc')}<input className={field} value={mc} maxLength={16} onChange={(e) => setMc(e.target.value)} /></label>
          {error && <p role="alert" className="text-[13px] text-[#ff6961]">{error}</p>}
        </div>
      )}
    </Modal>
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
  const { t, settings, instances, setSettings, attempt, account, dialogs, go, supporter } = useApp()
  const [viewing, setViewing] = useState<number | undefined>(takeUser)
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    const on = () => setViewing(takeUser())
    window.addEventListener('al-open-user', on)
    return () => window.removeEventListener('al-open-user', on)
  }, [])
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
      <PageHeader title={t('nav.profile')} subtitle={t('prof.subtitle')}>
        <div className="w-64"><PlayerSearch onPick={setViewing} /></div>
      </PageHeader>
      {viewing !== undefined && viewing !== site?.id ? (
        <>
          <button type="button" onClick={() => setViewing(undefined)} className="-mb-2 flex w-fit items-center gap-1 rounded-[8px] px-1.5 py-1 text-[13px] text-muted hover:text-fg"><ChevronLeft size={15} /> {t('prof.back')}</button>
          <OtherProfile id={viewing} onBack={() => setViewing(undefined)} />
        </>
      ) : <>
      <Card u={{ id: site?.id ?? null, nick: site?.nick || account?.name || null, avatar: site?.avatar ?? 0, frame: site?.frame, color: site?.nickColor, cover: site?.cover ?? 0, owner: site?.owner, mod: site?.mod, rank: site?.rank, supporter: supporter.active || site?.supporter, tenure: site?.tenure ?? 0, mc: account?.name }}>
        {site?.id ? <Button size="sm" onClick={() => setEditing(true)}><Pencil size={13} /> {t('prof.edit')}</Button> : <Button size="sm" onClick={() => go('settings')}>{t('prof.link')}</Button>}
      </Card>
      <EditProfile open={editing} onClose={() => setEditing(false)} onSaved={() => undefined} />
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
      </>}
    </div>
  )
}
