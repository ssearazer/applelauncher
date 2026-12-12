/* Server tools of 1.7 in Hosting: the World tab (rules, time, weather, worlds) and the player lists. */
import { AlertTriangle, CalendarPlus, Check, CloudLightning, CloudRain, Download, FolderOpen, Globe2, Moon, Plus, Sun, Sunrise, Sunset, Trash2, Upload, UserMinus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { WORLD_NAME, WORLD_RULES, type HostSample, type HostSchedule, type HostStatus, type HostedServer, type PlayerLists, type RuleId, type RulesState, type ServerWorld, type WorldType } from '../../../shared/hosting'
import type { ChatEntry } from '../../../shared/types'
import type { Key } from '../i18n'
import { api, useApp } from '../state'
import { Button, Group, Input, Modal, Row, Segmented, Toggle, cx } from '../ui'

/* ---------- world: rules, time, weather ---------- */

export function WorldRules({ server, status }: { server: HostedServer; status: HostStatus }) {
  const { t, attempt, toast } = useApp()
  const live = status.state === 'running'
  const [state, setState] = useState<RulesState>()
  const [sleep, setSleep] = useState('')
  const load = useCallback(() => {
    void api.server.rules(server.id).then((s) => {
      setState(s)
      setSleep(String(s.values.sleep ?? ''))
    }, () => setState({ live: false, values: {}, ids: [] }))
  }, [server.id])
  // reread when the server comes up or goes down: running servers answer with their real values
  useEffect(load, [load, live])
  const set = (id: RuleId, v: boolean | number) =>
    void attempt(async () => {
      await api.server.setRule(server.id, id, v)
      setState((s) => (s ? { ...s, values: { ...s.values, [id]: v } } : s))
      toast(live ? t('world.applied') : t('world.saved'))
    })
  const run = (p: Promise<void>) => void attempt(async () => (await p, toast(t('host.done'))))
  if (!state) return <div className="skeleton h-80 rounded-[16px]" />
  if (!state.ids.length) return <Group title={t('world.rules')}><div className="px-4 py-6 text-center text-[13px] text-muted">{t('world.tooOld')}</div></Group>
  return (
    <>
      <Group title={t('world.now')}>
        <Row label={t('world.time')} hint={live ? undefined : t('world.needRunning')}>
          {([['morning', Sunrise], ['day', Sun], ['evening', Sunset], ['night', Moon]] as const).map(([k, I]) => (
            <Button key={k} size="sm" disabled={!live} onClick={() => run(api.server.time(server.id, k))}><I size={13} /> {t(`world.t.${k}`)}</Button>
          ))}
        </Row>
        <Row label={t('world.weather')}>
          {([['clear', Sun], ['rain', CloudRain], ['thunder', CloudLightning]] as const).map(([k, I]) => (
            <Button key={k} size="sm" disabled={!live} onClick={() => run(api.server.weather(server.id, k))}><I size={13} /> {t(`world.w.${k}`)}</Button>
          ))}
        </Row>
      </Group>
      <Group title={t('world.rules')}>
        {WORLD_RULES.filter((r) => state.ids.includes(r.id)).map((r) =>
          r.kind === 'bool' ? (
            <Row key={r.id} label={t(`world.r.${r.id}` as Key)} hint={t(`world.rh.${r.id}` as Key)}>
              <Toggle label={t(`world.r.${r.id}` as Key)} checked={!!state.values[r.id]} onChange={(v) => set(r.id, v)} />
            </Row>
          ) : (
            <Row key={r.id} label={t(`world.r.${r.id}` as Key)} hint={t(`world.rh.${r.id}` as Key)}>
              <Input value={sleep} onChange={(e) => setSleep(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" className="w-16" aria-label={t(`world.r.${r.id}` as Key)} />
              <span className="text-[13px] text-muted">%</span>
              <Button size="sm" disabled={!sleep || Number(sleep) > 100 || Number(sleep) === state.values.sleep} onClick={() => set('sleep', Number(sleep))}>{t('world.apply')}</Button>
            </Row>
          )
        )}
        <div className="px-4 py-2.5 text-[12px] text-muted">{state.live ? t('world.liveNote') : t('world.offNote')}</div>
      </Group>
    </>
  )
}

/* ---------- player lists ---------- */

export type ListTab = 'ops' | 'whitelist' | 'bans'

export function PlayerListView({ server, status, kind }: { server: HostedServer; status: HostStatus; kind: ListTab }) {
  const { t, attempt, toast } = useApp()
  const live = status.state === 'running'
  const [lists, setLists] = useState<PlayerLists>()
  const [nick, setNick] = useState('')
  const load = useCallback(() => void api.server.lists(server.id).then(setLists, () => undefined), [server.id])
  useEffect(load, [load, live, status.players.length])
  const act = (p: () => Promise<PlayerLists>, done: string) =>
    void attempt(async () => {
      setLists(await p())
      toast(done)
    })
  if (!lists) return <div className="skeleton h-40 rounded-[16px]" />
  const rows = lists[kind]
  const valid = /^[A-Za-z0-9_]{3,16}$/.test(nick)
  return (
    <>
      <Group title={t(`lists.${kind}`, { n: rows.length })}>
        {rows.length === 0 && <div className="px-4 py-6 text-center text-[13px] text-muted">{t(`lists.empty.${kind}`)}</div>}
        {rows.map((p) => (
          <div key={p.name} className="flex items-center gap-3 px-4 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-hover text-[13px] font-semibold text-muted">{p.name[0]}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-medium">{p.name}</div>
              <div className="truncate text-[12px] text-muted">
                {kind === 'ops' && p.level !== undefined && t('lists.level', { n: p.level })}
                {kind === 'bans' && [p.reason && p.reason !== 'Banned by an operator.' ? `«${p.reason}»` : '', p.created ? new Date(p.created.replace(' ', 'T').replace(/ ([+-]\d{4})$/, '$1')).toLocaleDateString() : '', p.source && p.source !== 'Server' && p.source !== 'Console' ? t('lists.by', { name: p.source }) : ''].filter(Boolean).join(' · ')}
              </div>
            </div>
            <Button size="sm" onClick={() => act(() => api.server.listRemove(server.id, kind, p.name), t('host.done'))}>
              <UserMinus size={13} /> {t(`lists.remove.${kind}`)}
            </Button>
          </div>
        ))}
        {kind !== 'bans' && (
          <div className="flex items-center gap-2 px-4 py-2.5">
            <Input value={nick} onChange={(e) => setNick(e.target.value)} placeholder={t('host.nick')} maxLength={16} className="w-44" />
            <Button size="sm" disabled={!live || !valid} onClick={() => act(async () => { const r = await api.server.listAdd(server.id, kind, nick); setNick(''); return r }, t('host.done'))}>{t('lists.add')}</Button>
            {!live && <span className="text-[12px] text-muted">{t('lists.addNeedsRun')}</span>}
          </div>
        )}
      </Group>
      {kind === 'whitelist' && (
        <Group>
          <Row label={t('lists.wlOn')} hint={t('lists.wlOnHint')}>
            <Toggle label={t('lists.wlOn')} checked={lists.whitelistOn} onChange={(v) => act(() => api.server.whitelist(server.id, v), v ? t('lists.wlEnabled') : t('lists.wlDisabled'))} />
          </Row>
        </Group>
      )}
      <p className="mt-2 px-1 text-[12px] text-muted">{t('lists.note')}</p>
    </>
  )
}

/* ---------- schedule ---------- */

const DAYS = [1, 2, 3, 4, 5, 6, 0]
const DEFAULT: Required<HostSchedule> = {
  backup: { on: false, hours: 6, keep: 5 },
  start: { on: false, days: [5, 6, 0], time: '18:00' },
  stop: { on: false, time: '23:30' },
  restart: { on: false, time: '05:00' },
  idle: { on: false, minutes: 30 }
}
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/

export function ScheduleTab({ server, onChanged }: { server: HostedServer; onChanged: () => void }) {
  const { t, attempt, toast } = useApp()
  const [sc, setSc] = useState<Required<HostSchedule>>({ ...DEFAULT, ...server.schedule })
  useEffect(() => setSc({ ...DEFAULT, ...server.schedule }), [server.id])
  const save = (next: Required<HostSchedule>) => {
    setSc(next)
    const ok = TIME.test(next.start.time) && TIME.test(next.stop.time) && TIME.test(next.restart.time)
    if (!ok) return
    void attempt(async () => {
      await api.server.schedule(server.id, next)
      onChanged()
      toast(t('sched.saved'))
    })
  }
  const set = <K extends keyof HostSchedule>(k: K, p: Partial<Required<HostSchedule>[K]>) => save({ ...sc, [k]: { ...sc[k], ...p } })
  const timeInput = (v: string, on: (v: string) => void, label: string) => (
    <Input type="time" value={v} onChange={(e) => on(e.target.value)} className="w-[92px]" aria-label={label} />
  )
  const num = (v: number, min: number, max: number, on: (v: number) => void, label: string) => (
    <Input inputMode="numeric" value={String(v)} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); if (n >= min && n <= max) on(n) }} className="w-14 text-center" aria-label={label} />
  )
  return (
    <>
      <Group title={t('sched.backups')}>
        <Row label={t('sched.backup')} hint={t('sched.backupHint')}>
          <Toggle label={t('sched.backup')} checked={sc.backup.on} onChange={(on) => set('backup', { on })} />
        </Row>
        {sc.backup.on && (
          <Row label={t('sched.every')}>
            {num(sc.backup.hours, 1, 168, (hours) => set('backup', { hours }), t('sched.every'))}
            <span className="text-[13px] text-muted">{t('sched.hours')}</span>
            <span className="ml-3 text-[13px] text-muted">{t('sched.keep')}</span>
            {num(sc.backup.keep, 1, 50, (keep) => set('backup', { keep }), t('sched.keep'))}
          </Row>
        )}
      </Group>
      <Group title={t('sched.onOff')}>
        <Row label={t('sched.start')} hint={t('sched.startHint')}>
          <Toggle label={t('sched.start')} checked={sc.start.on} onChange={(on) => set('start', { on })} />
        </Row>
        {sc.start.on && (
          <Row label={t('sched.days')}>
            <div className="flex gap-1">
              {DAYS.map((d) => (
                <button
                  key={d}
                  onClick={() => set('start', { days: sc.start.days.includes(d) ? sc.start.days.filter((x) => x !== d) : [...sc.start.days, d] })}
                  className={cx('h-7 w-8 rounded-[8px] text-[12px] font-medium transition-colors', sc.start.days.includes(d) ? 'bg-fg text-bg' : 'bg-hover text-muted hover:text-fg')}
                >
                  {t(`sched.d${d}` as Key)}
                </button>
              ))}
            </div>
            {timeInput(sc.start.time, (time) => set('start', { time }), t('sched.start'))}
          </Row>
        )}
        <Row label={t('sched.stop')} hint={t('sched.stopHint')}>
          {sc.stop.on && timeInput(sc.stop.time, (time) => set('stop', { time }), t('sched.stop'))}
          <Toggle label={t('sched.stop')} checked={sc.stop.on} onChange={(on) => set('stop', { on })} />
        </Row>
        <Row label={t('sched.restart')} hint={t('sched.restartHint')}>
          {sc.restart.on && timeInput(sc.restart.time, (time) => set('restart', { time }), t('sched.restart'))}
          <Toggle label={t('sched.restart')} checked={sc.restart.on} onChange={(on) => set('restart', { on })} />
        </Row>
        <Row label={t('sched.idle')} hint={t('sched.idleHint')}>
          {sc.idle.on && (
            <>
              {num(sc.idle.minutes, 5, 1440, (minutes) => set('idle', { minutes }), t('sched.idle'))}
              <span className="text-[13px] text-muted">{t('sched.min')}</span>
            </>
          )}
          <Toggle label={t('sched.idle')} checked={sc.idle.on} onChange={(on) => set('idle', { on })} />
        </Row>
      </Group>
      <p className="mt-2 px-1 text-[12px] text-muted">{t('sched.note')}</p>
    </>
  )
}

/* ---------- worlds ---------- */

const mb = (b: number) => (b > 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} ГБ` : `${Math.max(1, Math.round(b / 1024 ** 2))} МБ`)

export function WorldsList({ server, status }: { server: HostedServer; status: HostStatus }) {
  const { t, attempt, toast, jobs } = useApp()
  const [list, setList] = useState<ServerWorld[]>()
  const [create, setCreate] = useState(false)
  const [single, setSingle] = useState(false)
  const [drag, setDrag] = useState(false)
  const [confirm, setConfirm] = useState<string>()
  const stopped = status.state === 'stopped'
  const load = useCallback(() => void api.server.worlds(server.id).then(setList, () => setList([])), [server.id])
  useEffect(load, [load, stopped])
  const busy = !!jobs['server:world'] && !jobs['server:world'].done
  const imported = (name?: string) => {
    if (!name) return
    toast(t('worlds2.imported', { name }))
    load()
  }
  return (
    <Group title={t('worlds2.title')}>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          const f = e.dataTransfer.files[0]
          if (f) void attempt(async () => imported(await api.server.importWorld(server.id, api.server.pathOf(f))))
        }}
        className={cx(drag && 'bg-hover')}
      >
        {!list && <div className="skeleton m-3 h-14 rounded-[12px]" />}
        {list?.map((w) => (
          <div key={w.name} className="flex items-center gap-3 px-4 py-2.5">
            <span className={cx('grid size-9 shrink-0 place-items-center rounded-[10px]', w.current ? 'bg-fg text-bg' : 'bg-hover text-muted')}><Globe2 size={16} aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 truncate text-[13.5px] font-medium">{w.name}{w.current && <span className="rounded-full bg-hover px-2 py-px text-[11px] text-muted">{t('worlds2.current')}</span>}</div>
              <div className="text-[12px] text-muted">{w.size ? `${mb(w.size)} · ${new Date(w.modified).toLocaleDateString()}` : t('worlds2.notYet')}</div>
            </div>
            {w.size > 0 && (
              <Button size="sm" onClick={() => void attempt(async () => (await api.server.exportWorld(server.id, w.name)) && toast(t('worlds2.exported')))}><Download size={13} /> {t('worlds2.zip')}</Button>
            )}
            {!w.current && (
              <>
                <Button size="sm" disabled={!stopped} title={stopped ? undefined : t('worlds2.stopFirst')} onClick={() => void attempt(async () => { await api.server.useWorld(server.id, w.name); toast(t('worlds2.switched', { name: w.name })); load() })}><Check size={13} /> {t('worlds2.use')}</Button>
                {confirm === w.name ? (
                  <Button size="sm" onClick={() => void attempt(async () => { await api.server.removeWorld(server.id, w.name); setConfirm(undefined); toast(t('worlds2.removed')); load() })} className="text-[#ff6b6b]"><Trash2 size={13} /> {t('worlds2.removeSure')}</Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(w.name)} aria-label={t('worlds2.remove')}><Trash2 size={13} /></Button>
                )}
              </>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
          <Button size="sm" disabled={!stopped} onClick={() => setCreate(true)}><Plus size={13} /> {t('worlds2.new')}</Button>
          <Button size="sm" disabled={busy} onClick={() => void attempt(async () => imported(await api.server.importWorld(server.id)))}><Upload size={13} /> {t('worlds2.upload')}</Button>
          <Button size="sm" disabled={busy} onClick={() => setSingle(true)}><FolderOpen size={13} /> {t('worlds2.fromSingle')}</Button>
          <span className="text-[12px] text-muted">{busy ? t('worlds2.busy') : stopped ? t('worlds2.drop') : t('worlds2.stopFirst')}</span>
        </div>
      </div>
      <NewWorldDialog open={create} server={server} onClose={() => setCreate(false)} onDone={load} />
      <SingleDialog open={single} server={server} onClose={() => setSingle(false)} onDone={imported} />
    </Group>
  )
}

function NewWorldDialog({ open, server, onClose, onDone }: { open: boolean; server: HostedServer; onClose: () => void; onDone: () => void }) {
  const { t, attempt, toast } = useApp()
  const [name, setName] = useState('')
  const [seed, setSeed] = useState('')
  const [type, setType] = useState<WorldType>('normal')
  const ok = WORLD_NAME.test(name.trim())
  return (
    <Modal open={open} onClose={onClose} title={t('worlds2.new')} footer={
      <>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" disabled={!ok} onClick={() => void attempt(async () => { await api.server.newWorld(server.id, { name: name.trim(), seed, type }); toast(t('worlds2.created')); onDone(); onClose(); setName(''); setSeed('') })}>{t('worlds2.create')}</Button>
      </>
    }>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[12px] text-muted">{t('worlds2.name')}<Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus /></label>
        <label className="flex flex-col gap-1 text-[12px] text-muted">{t('worlds2.seed')}<Input value={seed} onChange={(e) => setSeed(e.target.value)} maxLength={64} placeholder={t('worlds2.seedHint')} /></label>
        <Segmented label={t('worlds2.type')} value={type} onChange={setType} options={[{ value: 'normal', label: t('worlds2.normal') }, { value: 'flat', label: t('worlds2.flat') }, { value: 'large_biomes', label: t('worlds2.large') }]} />
        <p className="text-[12px] text-muted">{t('worlds2.newNote')}</p>
      </div>
    </Modal>
  )
}

function SingleDialog({ open, server, onClose, onDone }: { open: boolean; server: HostedServer; onClose: () => void; onDone: (name: string) => void }) {
  const { t, attempt } = useApp()
  const [list, setList] = useState<{ instance: string; instanceName: string; world: string; modified: number }[]>()
  useEffect(() => {
    if (open) void api.server.singleWorlds().then(setList, () => setList([]))
  }, [open])
  return (
    <Modal open={open} onClose={onClose} title={t('worlds2.fromSingle')}>
      <div className="flex max-h-[360px] flex-col overflow-auto">
        {list?.length === 0 && <p className="py-6 text-center text-[13px] text-muted">{t('worlds2.noSingle')}</p>}
        {list?.map((w) => (
          <button key={`${w.instance}/${w.world}`} onClick={() => void attempt(async () => { onDone(await api.server.importSingle(server.id, w.instance, w.world)); onClose() })} className="flex items-center gap-3 rounded-[10px] px-3 py-2 text-left hover:bg-hover">
            <Globe2 size={16} className="text-muted" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium">{w.world}</span>
              <span className="block truncate text-[12px] text-muted">{w.instanceName} · {new Date(w.modified).toLocaleDateString()}</span>
            </span>
          </button>
        ))}
      </div>
    </Modal>
  )
}

/* ---------- load panel next to the console ---------- */

function Spark({ data, max }: { data: (number | undefined)[]; max: number }) {
  const pts = data.map((v, i) => (v === undefined ? undefined : [(i / Math.max(1, data.length - 1)) * 100, 30 - (Math.min(v, max) / max) * 28])).filter(Boolean) as number[][]
  if (pts.length < 2) return <div className="grid h-[34px] place-items-center text-[11px] text-muted">…</div>
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-[34px] w-full" aria-hidden>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} ч ${min % 60} мин` : `${min} мин`)

export function LoadPanel({ server, status }: { server: HostedServer; status: HostStatus }) {
  const { t } = useApp()
  const live = status.state === 'running'
  const [hist, setHist] = useState<HostSample[]>([])
  const [play, setPlay] = useState<Record<string, number>>({})
  useEffect(() => {
    const get = () => {
      void api.server.load(server.id).then(setHist, () => undefined)
      void api.server.playtime(server.id).then(setPlay, () => undefined)
    }
    get()
    const i = setInterval(get, 30_000)
    return () => clearInterval(i)
  }, [server.id, live, status.players.length])
  const tps = status.tps
  const lag = live && tps !== undefined && tps < 17
  const top = Object.entries(play).sort((a, b) => b[1] - a[1]).slice(0, 4)
  return (
    <div className="rounded-[18px] border border-line bg-card p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t('load.title')}</span>
        <span className={cx('text-[20px] font-semibold tabular-nums', lag && 'text-[#ff9f0a]')}>{live && tps !== undefined ? tps.toFixed(1) : '—'}<span className="ml-1 text-[11px] font-normal text-muted">TPS</span></span>
      </div>
      <div className={cx('mt-1', lag ? 'text-[#ff9f0a]' : 'text-muted')}><Spark data={hist.map((h) => h.tps)} max={20} /></div>
      {lag && <p className="mb-1 flex items-center gap-1.5 text-[12px] text-[#ff9f0a]"><AlertTriangle size={13} aria-hidden /> {t('load.lag')}</p>}
      <div className="grid grid-cols-2 gap-y-1 text-[12px]">
        <span className="text-muted">{t('load.cpu')}</span><span className="text-right tabular-nums">{live && status.cpu !== undefined ? `${status.cpu}%` : '—'}</span>
        <span className="text-muted">{t('load.mem')}</span><span className="text-right tabular-nums">{live && status.mem ? `${(status.mem / 1024).toFixed(1)} / ${(server.memory / 1024).toFixed(1)} ГБ` : `— / ${(server.memory / 1024).toFixed(1)} ГБ`}</span>
        <span className="text-muted">{t('host.stat.players')}</span><span className="text-right tabular-nums">{live ? status.players.length : '—'}</span>
      </div>
      {top.length > 0 && (
        <div className="mt-3 border-t border-line pt-2">
          <div className="mb-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t('load.playtime')}</div>
          {top.map(([n, m]) => (
            <div key={n} className="flex justify-between text-[12px]"><span className="truncate">{n}</span><span className="text-muted tabular-nums">{hm(m)}</span></div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- "play together" ---------- */

const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function EventDialog({ server, open, onClose }: { server: HostedServer; open: boolean; onClose: () => void }) {
  const { t, attempt, toast } = useApp()
  const [chats, setChats] = useState<ChatEntry[]>()
  const [pick, setPick] = useState<number[]>([])
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(localDate(new Date(Date.now() + 86_400_000)))
  const [time, setTime] = useState('19:00')
  const [auto, setAuto] = useState(true)
  useEffect(() => {
    if (open) void api.chat.list().then(setChats, () => setChats([]))
  }, [open])
  const at = new Date(`${date}T${time}`).getTime()
  const ok = title.trim() && pick.length && Number.isFinite(at) && at > Date.now() + 60_000
  return (
    <Modal open={open} onClose={onClose} title={t('event.new')} width={480} footer={
      <>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" disabled={!ok} onClick={() => void attempt(async () => {
          const r = await api.server.event(server.id, pick, title.trim(), at, auto)
          toast(r.invite ? t('event.sent') : t('event.sentNoJoin'))
          onClose()
        })}><CalendarPlus size={14} /> {t('event.send')}</Button>
      </>
    }>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[12px] text-muted">{t('event.title')}<Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder={t('event.titleHint')} autoFocus /></label>
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1 text-[12px] text-muted">{t('event.date')}<Input type="date" value={date} min={localDate(new Date())} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="flex w-[120px] flex-col gap-1 text-[12px] text-muted">{t('event.time')}<Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        <div className="text-[12px] text-muted">{t('event.who')}</div>
        <div className="flex max-h-[180px] flex-col overflow-auto rounded-[12px] border border-line">
          {chats?.length === 0 && <p className="py-4 text-center text-[13px] text-muted">{t('event.noChats')}</p>}
          {chats?.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-hover">
              <input type="checkbox" checked={pick.includes(c.id)} onChange={() => setPick((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))} className="accent-current" />
              <span className="truncate text-[13px]">{c.title}</span>
              <span className="ml-auto text-[11px] text-muted">{c.kind === 'group' ? t('event.group', { n: c.members.length }) : ''}</span>
            </label>
          ))}
        </div>
        <Row label={t('event.auto')} hint={t('event.autoHint')}>
          <Toggle label={t('event.auto')} checked={auto} onChange={setAuto} />
        </Row>
      </div>
    </Modal>
  )
}
