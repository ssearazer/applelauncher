import { AnimatePresence, motion } from 'framer-motion'
import {
  ArchiveRestore, CalendarPlus, ArrowLeft, Blocks, Box, Check, CircleHelp, Radar, Copy, Download, ExternalLink, FolderOpen, Gamepad2, Globe, Layers, Play, Plus, Puzzle,
  RotateCcw, Send, ServerCog, Sparkles, Square, Terminal, Trash2, Users, Wand2,
  Ban, ChevronRight, Eraser, Gift, Heart, LogOut, MessageCircle, Navigation, ShieldCheck, Skull, Utensils
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  CORES, CORE_IDS, PROPERTY_FIELDS, compareMc, recommend, starterSet,
  type Content, type CoreBuild, type CoreId, type HostBackup, type HostInfo, type HostStatus, type HostedServer, type ModStyle
} from '../../../shared/hosting'
import type { ChatEntry } from '../../../shared/types'
import type { Key } from '../i18n'
import { api, formatBytes, useApp } from '../state'
import { Button, Empty, Group, IconButton, Input, Modal, PageHeader, Progress, Row, SearchField, Segmented, Select, Toggle, cx } from '../ui'
import { EventDialog, LoadPanel, PlayerListView, ScheduleTab, WorldRules, WorldsList, type ListTab } from '../components/ServerTools'
import vanillaLogo from '../assets/cores/vanilla.png'
import paperLogo from '../assets/cores/paper.png'
import purpurLogo from '../assets/cores/purpur.png'
import fabricLogo from '../assets/cores/fabric.png'
import forgeLogo from '../assets/cores/forge.jpg'
import neoforgeLogo from '../assets/cores/neoforge.png'
import mohistLogo from '../assets/cores/mohist.png'

/*
 * Хостинг: Minecraft servers on this computer. A quiz (or the expert picker) chooses the core, the launcher downloads it
 * with the right Java, and the panel runs it: console, players, mods/plugins, settings, backups.
 */

type View = { kind: 'list' } | { kind: 'new'; expert?: boolean } | { kind: 'server'; id: string }

export function Hosting() {
  const { t } = useApp()
  const [servers, setServers] = useState<HostedServer[]>()
  const [statuses, setStatuses] = useState<Record<string, HostStatus>>({})
  const [info, setInfo] = useState<HostInfo>({ totalMemory: 8192, lanIp: '127.0.0.1' })
  const [view, setView] = useState<View>({ kind: 'list' })

  const reload = useCallback(async () => {
    const [list, st] = await Promise.all([api.hosting.list(), api.hosting.statuses()])
    setServers(list)
    setStatuses(Object.fromEntries(st.map((s) => [s.id, s])))
  }, [])
  useEffect(() => {
    void reload()
    void api.hosting.info().then(setInfo)
    return api.hosting.onStatus((s) => setStatuses((m) => ({ ...m, [s.id]: s })))
  }, [reload])

  const statusOf = (id: string): HostStatus => statuses[id] ?? { id, state: 'stopped', players: [] }

  if (view.kind === 'new')
    return (
      <NewServer
        expert={!!view.expert}
        info={info}
        taken={servers?.map((s) => s.port) ?? []}
        onBack={() => setView({ kind: 'list' })}
        onCreated={(s) => {
          void reload()
          setView({ kind: 'server', id: s.id })
        }}
      />
    )
  if (view.kind === 'server') {
    const s = servers?.find((x) => x.id === view.id)
    if (s)
      return (
        <ServerPanel
          server={s}
          status={statusOf(s.id)}
          info={info}
          onBack={() => setView({ kind: 'list' })}
          onChanged={reload}
          onRemoved={() => {
            void reload()
            setView({ kind: 'list' })
          }}
        />
      )
  }

  const list = servers ?? []
  const live = list.filter((s) => statusOf(s.id).state !== 'stopped')
  const hero = live[0] ?? list[0]
  return (
    <div className="pt-1 pb-8">
      <PageHeader title={t('host.title')} subtitle={t('host.subtitle')}>
        <Button onClick={() => setView({ kind: 'new', expert: true })}>{t('host.expert')}</Button>
        <Button variant="primary" onClick={() => setView({ kind: 'new' })}>
          <Plus size={14} /> {t('host.new')}
        </Button>
      </PageHeader>

      {servers && list.length === 0 && <Welcome onQuiz={() => setView({ kind: 'new' })} onExpert={() => setView({ kind: 'new', expert: true })} />}

      {hero && (
        <>
          <Hero server={hero} status={statusOf(hero.id)} info={info} onOpen={() => setView({ kind: 'server', id: hero.id })} />
          <Stats server={hero} status={statusOf(hero.id)} />
        </>
      )}
      {list.length > 1 && (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-[18px] border border-line bg-card">
          {list
            .filter((s) => s.id !== hero?.id)
            .map((s) => (
              <ServerRow key={s.id} server={s} status={statusOf(s.id)} onOpen={() => setView({ kind: 'server', id: s.id })} />
            ))}
        </ul>
      )}
    </div>
  )
}

/* ---------- pieces ---------- */

/** Each core's own logo (the projects' GitHub avatars; the Minecraft grass block for vanilla). `bg` sits behind see-through logos; `pad` keeps small glyphs off the edge. */
const LOGOS: Record<CoreId, { src: string; bg: string; pad: number }> = {
  vanilla: { src: vanillaLogo, bg: '#1c1c1e', pad: 0.14 },
  paper: { src: paperLogo, bg: '#1c1c1e', pad: 0.06 },
  purpur: { src: purpurLogo, bg: '#1a1424', pad: 0.12 },
  fabric: { src: fabricLogo, bg: '#2b2723', pad: 0.08 },
  forge: { src: forgeLogo, bg: '#1f2a44', pad: 0 },
  neoforge: { src: neoforgeLogo, bg: '#d9d9d9', pad: 0 },
  mohist: { src: mohistLogo, bg: '#f2f2f2', pad: 0.14 },
  // Youer is MohistMC's NeoForge hybrid and has no logo of its own
  youer: { src: mohistLogo, bg: '#f2f2f2', pad: 0.14 }
}
function CoreTile({ core, size = 52 }: { core: CoreId; size?: number }) {
  const l = LOGOS[core]
  return (
    <div
      style={{ width: size, height: size, background: l.bg, padding: size * l.pad }}
      className="grid shrink-0 place-items-center overflow-hidden rounded-[26%] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.3)]"
      aria-hidden
    >
      <img src={l.src} alt="" draggable={false} className={cx('size-full object-contain', (core === 'vanilla' || core === 'fabric' || core === 'neoforge') && '[image-rendering:pixelated]')} />
    </div>
  )
}

function StatePill({ state }: { state: HostStatus['state'] }) {
  const { t } = useApp()
  const on = state === 'running'
  const busy = state === 'starting' || state === 'stopping'
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-hover px-2 py-[3px] text-[11px] font-semibold text-muted">
      <span className={cx('size-[7px] rounded-full', on ? 'bg-[#30d158] shadow-[0_0_10px_#30d158]' : busy ? 'animate-pulse bg-[#ffd60a]' : 'bg-[#636366]')} />
      {t(`host.state.${state}`)}
    </span>
  )
}

const address = (s: HostedServer, info: HostInfo) => `${info.lanIp}${s.port === 25565 ? '' : `:${s.port}`}`

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const i = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(i)
  }, [active])
  return now
}
function uptime(ms: number) {
  const m = Math.floor(ms / 60000)
  const h = Math.floor(m / 60)
  return h ? `${h}:${String(m % 60).padStart(2, '0')}` : `${m}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
}

function Controls({ server, status }: { server: HostedServer; status: HostStatus }) {
  const { t, attempt } = useApp()
  const busy = status.state === 'starting' || status.state === 'stopping'
  return status.state === 'stopped' ? (
    <Button variant="primary" onClick={() => attempt(() => api.hosting.start(server.id))}>
      <Play size={14} /> {t('host.start')}
    </Button>
  ) : (
    <>
      <Button disabled={busy} onClick={() => attempt(() => api.hosting.restart(server.id))}>
        <RotateCcw size={14} /> {t('host.restart')}
      </Button>
      <Button variant="primary" disabled={status.state === 'stopping'} onClick={() => attempt(() => api.hosting.stop(server.id))}>
        <Square size={12} fill="currentColor" /> {t('host.stop')}
      </Button>
    </>
  )
}

function Hero({ server, status, info, onOpen }: { server: HostedServer; status: HostStatus; info: HostInfo; onOpen: () => void }) {
  const { t, toast } = useApp()
  return (
    <div className="relative overflow-hidden rounded-[22px] border border-line bg-[radial-gradient(120%_140%_at_0%_0%,var(--hover)_0%,transparent_60%)] bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button onClick={onOpen} className="flex min-w-0 items-center gap-4 text-left">
          <CoreTile core={server.core} size={56} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-[18px] font-semibold tracking-[-0.01em]">{server.name}</span>
              <StatePill state={status.state} />
            </div>
            <div className="mt-0.5 truncate text-[13px] text-muted">
              {CORES[server.core].name} {server.minecraft} · {t('host.playersN', { n: status.players.length })} · {address(server, info)}
            </div>
          </div>
        </button>
        <div className="flex items-center gap-2">
          <Button
            onClick={async () => {
              await api.share.copy(address(server, info))
              toast(t('host.copied'))
            }}
          >
            <Copy size={14} /> {t('host.copyIp')}
          </Button>
          <Button onClick={onOpen}>
            <Terminal size={14} /> {t('host.console')}
          </Button>
          <Controls server={server} status={status} />
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value, sub, bar }: { label: string; value: ReactNode; sub?: ReactNode; bar?: number }) {
  return (
    <div className="rounded-[18px] border border-line bg-card p-4">
      <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{label}</div>
      <div className="mt-1 text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{value}</div>
      {bar !== undefined && <Progress value={bar} className="mt-2.5" />}
      {sub && <div className="mt-2 text-[12px] text-muted">{sub}</div>}
    </div>
  )
}

function Stats({ server, status }: { server: HostedServer; status: HostStatus }) {
  const { t } = useApp()
  const live = status.state !== 'stopped'
  const now = useNow(live)
  return (
    <div className="mt-3 grid grid-cols-4 gap-3">
      <Stat label={t('host.stat.players')} value={live ? status.players.length : '—'} sub={status.players.slice(0, 3).join(', ') || t('host.nobody')} />
      <Stat label={t('host.stat.memory')} value={`${Math.round(server.memory / 102.4) / 10} ${t('host.gb')}`} sub={t('host.allocated')} />
      <Stat label={t('host.stat.uptime')} value={live && status.startedAt ? uptime(now - status.startedAt) : '—'} sub={t(`host.state.${status.state}`)} />
      <Stat label={t('host.stat.core')} value={CORES[server.core].name} sub={`${server.minecraft}${server.build ? ` · ${server.build}` : ''}`} />
    </div>
  )
}

function ServerRow({ server, status, onOpen }: { server: HostedServer; status: HostStatus; onOpen: () => void }) {
  const { t } = useApp()
  return (
    <li className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-hover">
      <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-4 text-left">
        <CoreTile core={server.core} size={40} />
        <div className="min-w-0">
          <div className="truncate text-[14px] font-semibold">{server.name}</div>
          <div className="truncate text-[12px] text-muted">
            {CORES[server.core].name} {server.minecraft} · {Math.round(server.memory / 102.4) / 10} {t('host.gb')}
          </div>
        </div>
      </button>
      <StatePill state={status.state} />
      <Controls server={server} status={status} />
    </li>
  )
}

function Welcome({ onQuiz, onExpert }: { onQuiz: () => void; onExpert: () => void }) {
  const { t } = useApp()
  const perks: [typeof Wand2, Key, Key][] = [
    [Wand2, 'host.perk.quiz', 'host.perk.quizText'],
    [Download, 'host.perk.cores', 'host.perk.coresText'],
    [Puzzle, 'host.perk.catalog', 'host.perk.catalogText'],
    [ArchiveRestore, 'host.perk.backups', 'host.perk.backupsText']
  ]
  return (
    <div className="overflow-hidden rounded-[24px] border border-line bg-card">
      <div className="bg-[radial-gradient(90%_120%_at_0%_0%,var(--hover)_0%,transparent_65%)] px-8 pt-10 pb-8">
        <div className="grid size-14 place-items-center rounded-[16px] border border-line bg-bg">
          <ServerCog size={26} />
        </div>
        <h2 className="mt-5 text-[26px] font-semibold tracking-[-0.02em]">{t('host.welcome')}</h2>
        <p className="mt-1 max-w-lg text-[14px] text-muted">{t('host.welcomeText')}</p>
        <div className="mt-6 flex gap-2">
          <Button variant="primary" onClick={onQuiz}>
            <Sparkles size={14} /> {t('host.pickForMe')}
          </Button>
          <Button onClick={onExpert}>{t('host.iKnow')}</Button>
        </div>
      </div>
      <div className="grid grid-cols-4 border-t border-line">
        {perks.map(([Icon, title, text]) => (
          <div key={title} className="border-l border-line p-5 first:border-l-0">
            <Icon size={18} className="text-muted" />
            <div className="mt-3 text-[13px] font-semibold">{t(title)}</div>
            <div className="mt-0.5 text-[12px] text-muted">{t(text)}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- new server ---------- */

function NewServer({ expert, info, taken, onBack, onCreated }: { expert: boolean; info: HostInfo; taken: number[]; onBack: () => void; onCreated: (s: HostedServer) => void }) {
  const { t, attempt, jobs } = useApp()
  const [mode, setMode] = useState<'quiz' | 'expert'>(expert ? 'expert' : 'quiz')
  const [step, setStep] = useState(0)
  const [supported, setSupported] = useState<Partial<Record<CoreId, string[]>>>({})
  const [minecraft, setMinecraft] = useState('')
  const [content, setContent] = useState<Content>()
  const [modStyle, setModStyle] = useState<ModStyle>()
  const [players, setPlayers] = useState(5)
  // the result (quiz) or the picker (expert)
  const [core, setCore] = useState<CoreId>('paper')
  const [build, setBuild] = useState('')
  const [builds, setBuilds] = useState<CoreBuild[]>()
  const [memory, setMemory] = useState(4096)
  const [name, setName] = useState('')
  const [port, setPort] = useState(() => {
    let p = 25565
    while (taken.includes(p)) p++
    return p
  })
  const [eula, setEula] = useState(false)
  const [starter, setStarter] = useState<string[]>(() => starterSet('paper').filter((s) => s.picked).map((s) => s.slug))
  const [creating, setCreating] = useState(false)
  const job = jobs['hosting:create']

  useEffect(() => {
    for (const c of CORE_IDS)
      void api.hosting
        .versions(c)
        .then((v) => setSupported((m) => ({ ...m, [c]: v })))
        .catch(() => undefined)
  }, [])
  const releases = supported.vanilla ?? []
  useEffect(() => {
    if (!minecraft && releases[0]) setMinecraft(releases[0])
  }, [releases, minecraft])

  const pick = useMemo(() => (content && minecraft ? recommend({ minecraft, content, modStyle, players }, supported, info.totalMemory) : undefined), [content, minecraft, modStyle, players, supported, info.totalMemory])
  const choose = (c: CoreId) => {
    setCore(c)
    setStarter(starterSet(c).filter((s) => s.picked).map((s) => s.slug))
  }
  // quiz: the result screen starts on the recommended core
  useEffect(() => {
    if (mode === 'quiz' && pick && step === 3) {
      choose(pick.core)
      setMemory(pick.memory)
    }
  }, [pick, step, mode])
  // expert: a version the chosen core has
  const versions = supported[core] ?? []
  useEffect(() => {
    if (mode === 'expert' && versions.length && !versions.includes(minecraft)) setMinecraft(versions[0])
  }, [mode, versions, minecraft])
  useEffect(() => {
    setBuilds(undefined)
    setBuild('')
    if (!minecraft || core === 'vanilla') return setBuilds([])
    let live = true
    api.hosting
      .builds(core, minecraft)
      .then((b) => live && setBuilds(b))
      .catch(() => live && setBuilds([]))
    return () => {
      live = false
    }
  }, [core, minecraft])

  const create = async () => {
    setCreating(true)
    const s = await attempt(() =>
      api.hosting.create({ name: name.trim() || t('host.defaultName'), core, minecraft, build: build || undefined, memory, port, starter, eula: true })
    )
    setCreating(false)
    if (s) onCreated(s)
  }

  const memMax = Math.max(2048, Math.floor((info.totalMemory * 0.75) / 512) * 512)
  const coreOk = !supported[core] || supported[core]!.includes(minecraft)
  const finish = (
    <>
      <Group title={t('host.basics')}>
        <Row label={t('host.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('host.defaultName')} maxLength={60} className="w-64" />
        </Row>
        <Row label={t('host.memory')} hint={t('host.memoryHint', { n: Math.round(info.totalMemory / 1024) })}>
          <input type="range" min={1024} max={memMax} step={512} value={memory} onChange={(e) => setMemory(Number(e.target.value))} className="w-48 accent-[var(--accent)]" aria-label={t('host.memory')} />
          <span className="w-16 text-right text-[13px] tabular-nums">{Math.round(memory / 102.4) / 10} {t('host.gb')}</span>
        </Row>
        <Row label={t('host.port')} hint={taken.includes(port) ? t('host.portTaken') : undefined}>
          <Input type="number" min={1024} max={65535} value={port} onChange={(e) => setPort(Number(e.target.value) || 25565)} className="w-28" />
        </Row>
      </Group>
      {starterSet(core).length > 0 && (
        <Group title={t(CORES[core].kind === 'mods' ? 'host.starterMods' : 'host.starterPlugins')}>
          <div className="flex flex-wrap gap-2 p-4">
            {starterSet(core).map(({ slug }) => {
              const on = starter.includes(slug)
              return (
                <button
                  key={slug}
                  onClick={() => setStarter((l) => (on ? l.filter((x) => x !== slug) : [...l, slug]))}
                  className={cx('inline-flex h-7 items-center gap-1 rounded-full border px-3 text-[12px] font-medium transition-colors', on ? 'border-transparent bg-accent text-accent-fg' : 'border-line text-muted hover:text-fg')}
                >
                  {on && <Check size={12} />} {slug}
                </button>
              )
            })}
          </div>
        </Group>
      )}
      <label className="flex cursor-pointer items-center gap-3 rounded-[14px] border border-line bg-card px-4 py-3">
        <Toggle checked={eula} onChange={setEula} label={t('host.eula')} />
        <span className="text-[13px]">
          {t('host.eulaText')}{' '}
          <a href="https://aka.ms/MinecraftEULA" target="_blank" rel="noreferrer" className="underline">
            Minecraft EULA
          </a>
        </span>
      </label>
      {creating && job && !job.done && (
        <div className="mt-4 rounded-[14px] border border-line bg-card p-4">
          <div className="mb-2 text-[13px]">{job.title}</div>
          <Progress value={job.progress || undefined} />
        </div>
      )}
      <div className="mt-6 flex justify-between">
        <Button onClick={() => (mode === 'quiz' ? setStep(2) : onBack())} disabled={creating}>
          <ArrowLeft size={14} /> {t('host.back')}
        </Button>
        <Button variant="primary" disabled={!eula || creating || !minecraft || !coreOk || builds === undefined} onClick={create}>
          {creating ? t('host.creating') : t('host.create')}
        </Button>
      </div>
    </>
  )

  if (mode === 'expert')
    return (
      <div className="pt-1 pb-8">
        <PageHeader title={t('host.expertTitle')} subtitle={t('host.expertText')}>
          <Button onClick={onBack}>
            <ArrowLeft size={14} /> {t('host.back')}
          </Button>
        </PageHeader>
        <div className="mb-4 grid grid-cols-4 gap-3">
          {CORE_IDS.map((c) => (
            <button
              key={c}
              onClick={() => choose(c)}
              className={cx('flex items-center gap-3 rounded-[16px] border bg-card p-3 text-left transition-colors hover:bg-hover', core === c ? 'border-fg shadow-[inset_0_0_0_1px_var(--text)]' : 'border-line')}
            >
              <CoreTile core={c} size={36} />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold">{CORES[c].name}</div>
                <div className="truncate text-[11px] text-muted">{t(`host.kind.${CORES[c].kind}`)}</div>
              </div>
            </button>
          ))}
        </div>
        <Group title={t('host.coreTitle', { core: CORES[core].name })}>
          <Row label={t('host.version')}>
            <Select label={t('host.version')} value={minecraft} options={versions.map((v) => ({ value: v, label: v }))} onChange={setMinecraft} searchable loading={!supported[core]} className="w-44" />
          </Row>
          {core !== 'vanilla' && (
            <Row label={t('host.build')} hint={t('host.buildHint')}>
              <Select
                label={t('host.build')}
                value={build}
                options={[{ value: '', label: t('host.latest') }, ...(builds ?? []).map((b) => ({ value: b.id, label: b.label, hint: b.stable ? undefined : 'beta' }))]}
                onChange={setBuild}
                loading={builds === undefined}
                className="w-44"
              />
            </Row>
          )}
        </Group>
        {finish}
      </div>
    )

  const STEPS = 4
  const contentOptions: [Content, typeof Box][] = [
    ['vanilla', Box],
    ['plugins', Layers],
    ['mods', Blocks],
    ['both', Sparkles]
  ]
  const styles: ModStyle[] = ['light', 'content', 'fabric', 'forge', 'neoforge']
  const sizes = [2, 5, 10, 20, 40]
  return (
    <div className="pt-1 pb-8">
      <div className="mb-1 flex items-center justify-between">
        <div className="text-[12px] text-muted">{t('host.stepOf', { n: step + 1, total: STEPS })}</div>
        <Button size="sm" variant="ghost" onClick={onBack}>
          {t('common.cancel')}
        </Button>
      </div>
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">{t(`host.q${step}` as Key)}</h1>
      <div className="my-5 flex gap-1.5">
        {Array.from({ length: STEPS }, (_, i) => (
          <motion.i key={i} className="h-[3px] flex-1 rounded-full" animate={{ backgroundColor: i <= step ? 'var(--text)' : 'var(--border)' }} />
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>
          {step === 0 && (
            <>
              <div className="grid grid-cols-5 gap-3">
                {releases.slice(0, 10).map((v) => (
                  <Choice key={v} on={minecraft === v} onClick={() => setMinecraft(v)} title={v} text={v === releases[0] ? t('host.newest') : ''} />
                ))}
              </div>
              <div className="mt-3 flex items-center gap-3">
                <span className="text-[13px] text-muted">{t('host.otherVersion')}</span>
                <Select label={t('host.version')} value={minecraft} options={releases.map((v) => ({ value: v, label: v }))} onChange={setMinecraft} searchable loading={!releases.length} className="w-40" />
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <div className="grid grid-cols-4 gap-3">
                {contentOptions.map(([c, Icon]) => (
                  <Choice key={c} on={content === c} onClick={() => setContent(c)} icon={<Icon size={22} />} title={t(`host.content.${c}`)} text={t(`host.content.${c}Text`)} />
                ))}
              </div>
              {content === 'mods' && (
                <div className="mt-5">
                  <div className="mb-2 text-[12px] font-medium text-muted">{t('host.modStyleQ')}</div>
                  <Segmented label={t('host.modStyleQ')} value={modStyle ?? 'light'} onChange={setModStyle} options={styles.map((s) => ({ value: s, label: t(`host.style.${s}`) }))} />
                </div>
              )}
              <ExpertHint onExpert={() => setMode('expert')} />
            </>
          )}
          {step === 2 && (
            <div className="grid grid-cols-5 gap-3">
              {sizes.map((n, i) => (
                <Choice key={n} on={players === n} onClick={() => setPlayers(n)} icon={<Users size={20} />} title={t(`host.size${i}` as Key)} text={t(`host.size${i}Text` as Key)} />
              ))}
            </div>
          )}
          {step === 3 && pick && (
            <>
              <div className="flex items-center justify-between gap-4 rounded-[22px] border border-line bg-[radial-gradient(120%_140%_at_0%_0%,var(--hover)_0%,transparent_60%)] bg-card p-6">
                <div className="flex items-center gap-4">
                  <CoreTile core={core} size={56} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[19px] font-semibold">
                        {CORES[core].name} {minecraft}
                      </span>
                      {core === pick.core && <span className="rounded-[6px] bg-accent px-1.5 py-0.5 text-[10px] font-bold tracking-[0.03em] text-accent-fg uppercase">{t('host.recommended')}</span>}
                    </div>
                    <div className="mt-0.5 max-w-md text-[13px] text-muted">{t(`host.why.${core}`)}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t(`host.size${sizes.indexOf(players)}` as Key)}</div>
                  <div className="text-[22px] font-semibold tabular-nums">
                    {Math.round(memory / 102.4) / 10} {t('host.gb')}
                  </div>
                </div>
              </div>
              {pick.fallback && <div className="mt-3 rounded-[14px] border border-line bg-card px-4 py-3 text-[13px] text-muted">{t('host.noHybrid', { v: minecraft })}</div>}
              {pick.alternatives.length > 0 && (
                <>
                  <div className="mt-5 mb-2 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t('host.alsoFits')}</div>
                  <div className="mb-5 grid grid-cols-3 gap-3">
                    {[pick.core, ...pick.alternatives]
                      .filter((c) => c !== core)
                      .map((c) => (
                        <button key={c} onClick={() => choose(c)} className="flex items-center gap-3 rounded-[16px] border border-line bg-card p-3 text-left transition-colors hover:bg-hover">
                          <CoreTile core={c} size={32} />
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold">{CORES[c].name}</div>
                            <div className="truncate text-[12px] text-muted">{t(`host.why.${c}`)}</div>
                          </div>
                        </button>
                      ))}
                  </div>
                </>
              )}
              {finish}
            </>
          )}
        </motion.div>
      </AnimatePresence>
      {step < 3 && (
        <div className="mt-8 flex justify-between">
          <Button onClick={() => (step ? setStep(step - 1) : onBack())}>
            <ArrowLeft size={14} /> {t('host.back')}
          </Button>
          <Button variant="primary" disabled={(step === 0 && !minecraft) || (step === 1 && !content)} onClick={() => setStep(step + 1)}>
            {t('host.next')}
          </Button>
        </div>
      )}
    </div>
  )
}

function Choice({ on, onClick, icon, title, text }: { on: boolean; onClick: () => void; icon?: ReactNode; title: string; text: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={cx('rounded-[18px] border bg-card p-4 text-left transition-[background-color,border-color] hover:bg-hover', on ? 'border-fg shadow-[inset_0_0_0_1px_var(--text)]' : 'border-line')}
    >
      {icon && <div className="mb-3 text-fg">{icon}</div>}
      <div className="text-[15px] font-semibold tracking-[-0.01em]">{title}</div>
      {text && <div className="mt-1 text-[12px] leading-snug text-muted">{text}</div>}
    </button>
  )
}

function ExpertHint({ onExpert }: { onExpert: () => void }) {
  const { t } = useApp()
  return (
    <div className="mt-6 flex items-center justify-between rounded-[16px] border border-line bg-card px-5 py-4">
      <div>
        <div className="text-[13px] font-semibold">{t('host.knowCore')}</div>
        <div className="text-[12px] text-muted">{t('host.knowCoreText')}</div>
      </div>
      <Button onClick={onExpert}>{t('host.expert')} →</Button>
    </div>
  )
}

/* ---------- server panel ---------- */

type Tab = 'console' | 'players' | 'world' | 'schedule' | 'addons' | 'settings' | 'backups'

function ServerPanel({ server, status, info, onBack, onChanged, onRemoved }: { server: HostedServer; status: HostStatus; info: HostInfo; onBack: () => void; onChanged: () => void; onRemoved: () => void }) {
  const { t, toast, attempt, jobs } = useApp()
  const [tab, setTab] = useState<Tab>('console')
  const [sendOpen, setSendOpen] = useState(false)
  const [eventOpen, setEventOpen] = useState(false)
  const tabs: Tab[] = ['console', 'players', 'world', 'schedule', ...(CORES[server.core].kind === 'vanilla' ? [] : (['addons'] as Tab[])), 'settings', 'backups']
  return (
    <div className="flex h-full flex-col pt-1 pb-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-[260px] flex-1 items-center gap-3">
          <IconButton label={t('host.back')} onClick={onBack}>
            <ArrowLeft size={16} />
          </IconButton>
          <CoreTile core={server.core} size={44} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[22px] font-semibold tracking-[-0.02em]">{server.name}</h1>
              <StatePill state={status.state} />
            </div>
            <button
              className="text-[12px] text-muted hover:text-fg"
              onClick={async () => {
                await api.share.copy(address(server, info))
                toast(t('host.copied'))
              }}
            >
              {CORES[server.core].name} {server.minecraft} · {address(server, info)} <Copy size={11} className="inline" />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setEventOpen(true)}>
            <CalendarPlus size={14} /> {t('event.button')}
          </Button>
          <Button onClick={() => setSendOpen(true)}>
            <Send size={14} /> {t('host.sendFriend')}
          </Button>
          <Button
            disabled={!!jobs.join && !jobs.join.done}
            onClick={() =>
              void attempt(async () => {
                const r = await api.hosting.play(server.id)
                if (r.skipped.length) toast(t('host.skipped', { n: r.skipped.length }))
                return true
              })
            }
          >
            <Gamepad2 size={14} /> {t('host.play')}
          </Button>
          <Controls server={server} status={status} />
        </div>
      </header>
      <InternetBar server={server} status={status} onChanged={onChanged} />
      <SendDialog server={server} open={sendOpen} onClose={() => setSendOpen(false)} />
      <EventDialog server={server} open={eventOpen} onClose={() => setEventOpen(false)} />
      <nav className="mb-4 flex gap-5 border-b border-line">
        {tabs.map((x) => (
          <button key={x} onClick={() => setTab(x)} className={cx('relative pb-2.5 text-[13px] font-medium transition-colors', tab === x ? 'text-fg' : 'text-muted hover:text-fg')}>
            {t(`host.tab.${x}`)}
            {tab === x && <motion.span layoutId="host-tab" className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-fg" />}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1">
        {tab === 'console' && <ConsoleTab server={server} status={status} info={info} />}
        {tab === 'players' && <PlayersTab server={server} status={status} />}
        {tab === 'world' && (<div className="pb-4"><WorldsList server={server} status={status} /><WorldRules server={server} status={status} /></div>)}
        {tab === 'schedule' && <ScheduleTab server={server} onChanged={onChanged} />}
        {tab === 'addons' && <AddonsTab server={server} />}
        {tab === 'settings' && <SettingsTab server={server} status={status} info={info} onChanged={onChanged} onRemoved={onRemoved} />}
        {tab === 'backups' && <BackupsTab server={server} status={status} />}
      </div>
    </div>
  )
}

/** Playit: the server's public address, or the one button that sets it up */
function InternetBar({ server, status, onChanged }: { server: HostedServer; status: HostStatus; onChanged: () => void }) {
  const { t, attempt, toast, jobs } = useApp()
  const [linked, setLinked] = useState<boolean>()
  useEffect(() => void api.hosting.playitStatus().then((s) => setLinked(s.linked), () => setLinked(false)), [])
  // the address arrives a few seconds after the server starts
  const live = status.state !== 'stopped'
  useEffect(() => {
    if (!live || !server.playit) return
    const a = setTimeout(onChanged, 4000)
    const b = setTimeout(onChanged, 15000)
    return () => {
      clearTimeout(a)
      clearTimeout(b)
    }
  }, [live, server.playit, onChanged])
  const linking = !!jobs['playit:link'] && !jobs['playit:link'].done
  const busy = !!jobs[`hosting:playit:${server.id}`] && !jobs[`hosting:playit:${server.id}`].done
  const enable = () =>
    attempt(async () => {
      if (!linked) {
        await api.hosting.playitLink()
        setLinked(true)
      }
      await api.hosting.setPlayit(server.id, true)
      onChanged()
      return true
    })
  const on = !!server.playit && linked
  const [guide, setGuide] = useState(false)
  const [reach, setReach] = useState(false)
  return (
    <div className="mb-4 flex items-center gap-3.5 rounded-[16px] border border-line bg-card px-4 py-3">
      <PlayitGuide open={guide} onClose={() => setGuide(false)} />
      <ReachCheck open={reach} onClose={() => setReach(false)} server={server} live={live} on={!!on} onGuide={() => { setReach(false); setGuide(true) }} />
      <span className={cx('grid size-9 shrink-0 place-items-center rounded-[10px]', on ? 'bg-[#30d158]/15 text-[#30d158]' : 'bg-hover text-muted')}>
        <Globe size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t('host.net.title')}</div>
        {linking ? (
          <div className="text-[13px]">{t('host.net.waiting')}</div>
        ) : on ? (
          server.address ? (
            <div className="truncate font-mono text-[15px] font-semibold">{server.address}</div>
          ) : (
            <div className="text-[13px] text-muted">{live ? t('host.net.making') : t('host.net.onStart')}</div>
          )
        ) : (
          <div className="text-[13px] text-muted">{t('host.net.hint')}</div>
        )}
      </div>
      <IconButton label={t('host.guide.open')} onClick={() => setGuide(true)}><CircleHelp size={16} /></IconButton>
      {!linking && <Button size="sm" onClick={() => setReach(true)}><Radar size={13} /> {t('host.reach.btn')}</Button>}
      {linking ? (
        <Button size="sm" onClick={() => void api.hosting.playitCancel()}>{t('common.cancel')}</Button>
      ) : on ? (
        <>
          {server.address && (
            <Button
              size="sm"
              onClick={async () => {
                await api.share.copy(server.address!)
                toast(t('host.copied'))
              }}
            >
              <Copy size={13} /> {t('host.net.copy')}
            </Button>
          )}
          {!server.address && live && (
            <Button size="sm" disabled={busy} onClick={() => attempt(() => api.hosting.setPlayit(server.id, true).then(() => (onChanged(), true)))}>
              {t('chat.m.retry')}
            </Button>
          )}
          <Button size="sm" disabled={busy} onClick={() => attempt(() => api.hosting.setPlayit(server.id, false).then(() => (onChanged(), true)))}>
            {t('host.net.off')}
          </Button>
        </>
      ) : (
        <Button size="sm" variant="primary" disabled={busy || linked === undefined} onClick={() => void enable()}>
          {t('host.net.enable')}
        </Button>
      )}
    </div>
  )
}

type ReachStep = { ok: boolean | null; title: string; text?: string }
/** "Can friends see me?": the server is running, the tunnel has an address, and that address answers from the internet */
function ReachCheck({ open, onClose, server, live, on, onGuide }: { open: boolean; onClose: () => void; server: HostedServer; live: boolean; on: boolean; onGuide: () => void }) {
  const { t } = useApp()
  const [steps, setSteps] = useState<ReachStep[]>()
  const run = useCallback(async () => {
    const out: ReachStep[] = [{ ok: live, title: t(live ? 'host.reach.running' : 'host.reach.stopped'), text: live ? undefined : t('host.reach.stoppedText') }]
    out.push(on && server.address ? { ok: true, title: t('host.reach.tunnel', { a: server.address }) } : { ok: false, title: t('host.reach.noTunnel'), text: t('host.reach.noTunnelText') })
    if (!live || !on || !server.address) {
      out.push({ ok: null, title: t('host.reach.skipped') })
      return setSteps(out)
    }
    setSteps([...out, { ok: null, title: t('host.reach.pinging') }])
    const s = await api.hosting.reach(server.address).catch(() => ({ online: false }) as { online: boolean; ping?: number })
    out.push(s.online ? { ok: true, title: t('host.reach.ok', { ms: s.ping ?? '—' }), text: t('host.reach.okText') } : { ok: false, title: t('host.reach.fail'), text: t('host.reach.failText') })
    setSteps(out)
  }, [live, on, server.address, t])
  useEffect(() => {
    if (open) void run()
    else setSteps(undefined)
  }, [open])
  const busy = steps?.some((s) => s.ok === null && s.title === t('host.reach.pinging'))
  return (
    <Modal open={open} onClose={onClose} title={t('host.reach.title')} width={480}>
      <ul className="flex flex-col gap-3">
        {(steps ?? []).map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className={cx('mt-[5px] size-2 shrink-0 rounded-full', s.ok === true ? 'bg-[#30d158]' : s.ok === false ? 'bg-[#ff9f0a]' : 'bg-line')} />
            <div className="min-w-0">
              <div className="text-[13px] font-medium break-words">{s.title}</div>
              {s.text && <div className="mt-0.5 text-[12.5px] leading-[1.5] text-muted">{s.text}</div>}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onGuide}><CircleHelp size={13} /> {t('host.guide.open')}</Button>
        <Button size="sm" disabled={busy} onClick={() => void run()}>{t('host.reach.again')}</Button>
      </div>
    </Modal>
  )
}

const GUIDE_STEPS = ['s1', 's2', 's3', 's4', 's5', 's6'] as const
const GUIDE_TROUBLE = ['sock', 'ver', 'addr'] as const

/** step by step: from a running server to the address friends type in */
function PlayitGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useApp()
  return (
    <Modal open={open} onClose={onClose} title={t('host.guide.title')} width={560}>
      <p className="mb-3 text-[13px] text-muted">{t('host.guide.intro')}</p>
      <Button size="sm" className="mb-5" onClick={() => void api.app.openLink('https://playit.gg/account/tunnels')}><ExternalLink size={13} /> {t('host.guide.site')}</Button>
      <ol className="flex flex-col gap-3.5">
        {GUIDE_STEPS.map((k, i) => (
          <li key={k} className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line text-[12px] font-semibold text-muted">{i + 1}</span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold">{t(`host.guide.${k}.t` as Key)}</div>
              <div className="mt-0.5 text-[12.5px] leading-[1.5] text-muted">{t(`host.guide.${k}` as Key)}</div>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-5 mb-2 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t('host.guide.trouble')}</div>
      <div className="flex flex-col divide-y divide-line rounded-[12px] border border-line">
        {GUIDE_TROUBLE.map((k) => (
          <div key={k} className="px-3.5 py-2.5">
            <div className="text-[13px] font-semibold">{t(`host.guide.${k}.t` as Key)}</div>
            <div className="mt-0.5 text-[12.5px] leading-[1.5] text-muted">{t(`host.guide.${k}` as Key)}</div>
          </div>
        ))}
      </div>
    </Modal>
  )
}

/** sends the server to a chat as an invite card: the friend's launcher installs the same pack and joins */
function SendDialog({ server, open, onClose }: { server: HostedServer; open: boolean; onClose: () => void }) {
  const { t, attempt, toast } = useApp()
  const [chats, setChats] = useState<ChatEntry[]>()
  const [pick, setPick] = useState<number>()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setPick(undefined)
    api.chat.list().then(setChats, () => setChats([]))
  }, [open])
  return (
    <Modal open={open} onClose={onClose} title={t('host.sendTitle')} width={420}>
      <p className="mb-3 text-[13px] text-muted">{t('host.sendHint')}</p>
      {!server.playit && <p className="mb-3 rounded-[10px] border border-dashed border-line px-3 py-2 text-[12px] text-muted">{t('host.sendNeedsNet')}</p>}
      <div className="flex max-h-[300px] flex-col overflow-y-auto">
        {chats === undefined && <p className="py-6 text-center text-[13px] text-muted">…</p>}
        {chats?.length === 0 && <p className="py-6 text-center text-[13px] text-muted">{t('chat.none')}</p>}
        {chats?.map((c) => (
          <button key={c.id} onClick={() => setPick(c.id)} className={cx('flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left hover:bg-hover', pick === c.id && 'bg-hover')}>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-hover text-muted">{c.kind === 'group' ? <Users size={15} /> : c.title.slice(0, 1).toUpperCase()}</span>
            <span className="flex-1 truncate text-[13px] font-medium">{c.title}</span>
            <span className={cx('grid size-[18px] place-items-center rounded-full border', pick === c.id ? 'border-transparent bg-fg text-bg' : 'border-line')}>{pick === c.id && <Check size={11} />}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="primary"
          disabled={!pick || busy}
          onClick={async () => {
            setBusy(true)
            const ok = await attempt(() => api.hosting.send(server.id, pick!).then(() => true))
            setBusy(false)
            if (ok) {
              toast(t('host.sent'))
              onClose()
            }
          }}
        >
          <Send size={13} /> {t('host.sendGo')}
        </Button>
      </div>
    </Modal>
  )
}

function lineClass(l: string) {
  if (l.startsWith('> ')) return 'text-fg'
  if (l.startsWith('[AppleLauncher]')) return 'text-[#64d2ff]'
  if (/\b(ERROR|SEVERE|FATAL|Exception)\b/.test(l)) return 'text-[#ff6961]'
  if (/\bWARN(ING)?\b/.test(l)) return 'text-[#ffd60a]'
  if (/\bDone \(/.test(l) || /joined the game/.test(l)) return 'text-[#30d158]'
  return 'text-[#c7c7cc]'
}

function ConsoleTab({ server, status, info }: { server: HostedServer; status: HostStatus; info: HostInfo }) {
  const [guide, setGuide] = useState(false)
  const { t, attempt } = useApp()
  const [lines, setLines] = useState<string[]>([])
  const [cmd, setCmd] = useState('')
  const history = useRef<string[]>([])
  const pos = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  useEffect(() => {
    let live = true
    void api.hosting.log(server.id).then((l) => live && setLines(l))
    const off = api.hosting.onLog((e) => e.id === server.id && setLines((l) => (l.length > 1500 ? [...l.slice(-1200), e.line] : [...l, e.line])))
    return () => {
      live = false
      off()
    }
  }, [server.id])
  useEffect(() => {
    if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight })
  }, [lines])
  const send = async () => {
    const c = cmd.trim().replace(/^\//, '')
    if (!c) return
    history.current = [...history.current.filter((x) => x !== c), c].slice(-50)
    pos.current = history.current.length
    setCmd('')
    await attempt(() => api.hosting.command(server.id, c))
  }
  const live = status.state !== 'stopped'
  return (
    <div className="grid h-full grid-cols-[1fr_250px] gap-3">
      <div className="flex min-h-0 flex-col">
        <div
          ref={box}
          onScroll={(e) => {
            const el = e.currentTarget
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          }}
          className="h-[380px] overflow-auto rounded-[16px] border border-line bg-[#050505] px-4 py-3 font-mono text-[12px] leading-[1.6] select-text"
        >
          {lines.length === 0 ? (
            <div className="text-[#6e6e73]">{t('host.consoleEmpty')}</div>
          ) : (
            lines.map((l, i) => (
              <div key={i} className={cx('break-all whitespace-pre-wrap', lineClass(l))}>
                {l}
              </div>
            ))
          )}
        </div>
        <form
          className="mt-2.5 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <Input
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' && history.current.length) {
                pos.current = Math.max(0, pos.current - 1)
                setCmd(history.current[pos.current] ?? '')
              } else if (e.key === 'ArrowDown') {
                pos.current = Math.min(history.current.length, pos.current + 1)
                setCmd(history.current[pos.current] ?? '')
              }
            }}
            disabled={!live}
            placeholder={live ? t('host.cmdPlaceholder') : t('host.cmdOffline')}
            className="h-9 flex-1 font-mono"
            maxLength={500}
          />
          <Button variant="primary" type="submit" disabled={!live || !cmd.trim()} className="h-9">
            {t('host.send')}
          </Button>
        </form>
      </div>
      <div className="flex flex-col gap-3">
        <LoadPanel server={server} status={status} />
        <div className="rounded-[18px] border border-line bg-card p-4">
          <div className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t('host.friendsTitle')}</div>
          <div className="mt-1.5 text-[12px] text-muted">{t('host.friendsText', { ip: address(server, info), port: server.port })}</div>
          <button onClick={() => setGuide(true)} className="mt-2 flex items-center gap-1 text-[12px] font-medium text-fg hover:underline"><CircleHelp size={13} aria-hidden />{t('host.guide.open')}</button>
          <PlayitGuide open={guide} onClose={() => setGuide(false)} />
        </div>
      </div>
    </div>
  )
}

const NICK = /^[A-Za-z0-9_]{3,16}$/
const EFFECTS = ['speed', 'night_vision', 'strength', 'invisibility', 'fire_resistance', 'slow_falling'] as const
const KITS: { id: string; item: string; n: number; since?: string }[] = [
  { id: 'diamonds', item: 'diamond', n: 64 },
  { id: 'food', item: 'cooked_beef', n: 32 },
  { id: 'sword', item: 'netherite_sword', n: 1, since: '1.16' },
  { id: 'elytra', item: 'elytra', n: 1 },
  { id: 'totem', item: 'totem_of_undying', n: 1 }
]
const MODES = ['survival', 'creative', 'adventure', 'spectator'] as const
/** one line of text for a command: no line breaks, so nothing can start a second command */
const oneLine = (s: string, max: number) => s.replace(/[\r\n\u2028\u2029]+/g, ' ').trim().slice(0, max)

function PlayersTab({ server, status }: { server: HostedServer; status: HostStatus }) {
  const { t, attempt, toast } = useApp()
  const [nick, setNick] = useState('')
  const [open, setOpen] = useState<string>()
  const [view, setView] = useState<'online' | ListTab>('online')
  const live = status.state === 'running'
  const run = (c: string) => attempt(async () => {
    await api.hosting.command(server.id, c)
    toast(t('host.done'))
  })
  const valid = NICK.test(nick)
  // the window closes by itself when the player leaves
  useEffect(() => {
    if (open && !status.players.includes(open)) setOpen(undefined)
  }, [open, status.players])
  const switcher = (
    <div className="mb-4">
      <Segmented label={t('host.tab.players')} value={view} onChange={setView} options={[{ value: 'online', label: t('lists.tab.online', { n: status.players.length }) }, { value: 'ops', label: t('lists.tab.ops') }, { value: 'whitelist', label: t('lists.tab.whitelist') }, { value: 'bans', label: t('lists.tab.bans') }]} />
    </div>
  )
  if (view !== 'online') return <>{switcher}<PlayerListView server={server} status={status} kind={view} /></>
  return (
    <>
      {switcher}
      <Group title={t('host.online', { n: status.players.length })}>
        {status.players.length === 0 ? (
          <div className="px-4 py-6 text-center text-[13px] text-muted">{live ? t('host.nobody') : t('host.cmdOffline')}</div>
        ) : (
          status.players.map((p) => (
            <button key={p} type="button" onClick={() => setOpen(p)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-hover">
              <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-hover text-[13px] font-semibold text-muted">{p[0]}</span>
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{p}</span>
              <span className="text-[12px] text-muted">{t('host.pl.manage')}</span>
              <ChevronRight size={15} className="text-muted" aria-hidden />
            </button>
          ))
        )}
      </Group>
      <Group title={t('host.byNick')}>
        <Row label={t('host.nick')} hint={t('host.byNickHint')}>
          <Input value={nick} onChange={(e) => setNick(e.target.value)} placeholder="Steve" maxLength={16} className="w-40" />
          {(['op', 'deop', 'whitelist add', 'pardon'] as const).map((c) => (
            <Button key={c} size="sm" disabled={!live || !valid} onClick={() => run(`${c} ${nick}`)}>
              {t(`host.cmd.${c.replace(' ', '_') as 'op' | 'deop' | 'whitelist_add' | 'pardon'}`)}
            </Button>
          ))}
        </Row>
      </Group>
      {open && <PlayerDialog server={server} player={open} others={status.players.filter((p) => p !== open)} onClose={() => setOpen(undefined)} />}
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-line py-3">
      <div className="mb-2 text-[11.5px] font-semibold text-muted">{title}</div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  )
}
function ActionButton({ onClick, children, red, busy }: { onClick: () => void; children: ReactNode; red?: boolean; busy: boolean }) {
  return <Button size="sm" disabled={busy} onClick={onClick} className={red ? 'text-[#ff6961]' : undefined}>{children}</Button>
}

type Danger = { kind: 'kill' | 'clear' | 'kick' | 'ban'; reason: string }

function PlayerDialog({ server, player, others, onClose }: { server: HostedServer; player: string; others: string[]; onClose: () => void }) {
  const { t, attempt, toast } = useApp()
  // effects, heal, feed and xp use the 1.13 command syntax; older servers get the rest
  const modern = compareMc(server.minecraft, '1.13') >= 0
  const [target, setTarget] = useState(others[0] ?? '')
  const [item, setItem] = useState('diamond')
  const [count, setCount] = useState('64')
  const [msg, setMsg] = useState('')
  const [danger, setDanger] = useState<Danger>()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!others.includes(target)) setTarget(others[0] ?? '')
  }, [others, target])
  // plugin servers (Paper, Purpur, Mohist): plugins such as EssentialsX replace /xp, /give, /tell with their own syntax,
  // so the game's own commands are called by their full name
  const bukkit = CORES[server.core].pluginLoaders.length > 0
  const send = async (cmds: string[], done = t('host.done')) => {
    setBusy(true)
    const ok = await attempt(async () => {
      for (const c of cmds) await api.hosting.command(server.id, bukkit ? `minecraft:${c}` : c)
      return true
    })
    setBusy(false)
    if (ok) toast(done)
    return ok
  }
  const itemId = item.trim().toLowerCase().replace(/^minecraft:/, '')
  const itemOk = /^[a-z0-9_.]{1,64}$/.test(itemId)
  const n = Math.max(1, Math.min(6400, Math.round(Number(count)) || 1))
  const confirmDanger = async () => {
    if (!danger) return
    const reason = oneLine(danger.reason, 120)
    const cmd = { kill: `kill ${player}`, clear: `clear ${player}`, kick: `kick ${player}${reason ? ' ' + reason : ''}`, ban: `ban ${player}${reason ? ' ' + reason : ''}` }[danger.kind]
    if (await send([cmd])) {
      setDanger(undefined)
      if (danger.kind === 'kick' || danger.kind === 'ban') onClose()
    }
  }
  const B = (p: { onClick: () => void; children: ReactNode; red?: boolean }) => <ActionButton {...p} busy={busy} />
  // the confirmation sits in the dialog's fixed footer, so it is in view however far the list is scrolled
  const confirmCard = danger && (
        <div className="w-full rounded-[12px] border border-[#ff453a44] bg-[#ff453a14] p-3 text-[12.5px]">
          <div className="font-semibold">{t(`host.pl.confirm.${danger.kind}`, { name: player })}</div>
          <div className="mt-0.5 text-muted">{t(`host.pl.confirmText.${danger.kind}`)}</div>
          {(danger.kind === 'kick' || danger.kind === 'ban') && (
            <Input value={danger.reason} onChange={(e) => setDanger({ ...danger, reason: e.target.value })} placeholder={t('host.pl.reason')} maxLength={120} className="mt-2 w-full" autoFocus />
          )}
          <div className="mt-2.5 flex justify-end gap-1.5">
            <Button size="sm" onClick={() => setDanger(undefined)}>{t('common.cancel')}</Button>
            <Button size="sm" disabled={busy} onClick={() => void confirmDanger()} className="text-[#ff6961]">{t(`host.pl.do.${danger.kind}`)}</Button>
          </div>
        </div>
  )
  return (
    <Modal open onClose={onClose} title={player} width={600} footer={confirmCard || undefined}>
      <div className="-mt-1 mb-2 flex items-center gap-2 text-[12.5px] text-muted">
        <span className="size-2 rounded-full bg-[#30d158]" aria-hidden /> {t('host.pl.online')}
        {!modern && <span>· {t('host.pl.legacy')}</span>}
      </div>
      {modern && (
        <Section title={t('host.pl.health')}>
          <B onClick={() => void send([`effect give ${player} minecraft:instant_health 1 10`, `effect give ${player} minecraft:regeneration 5 2`], t('host.pl.healed', { name: player }))}><Heart size={13} /> {t('host.pl.heal')}</B>
          <B onClick={() => void send([`effect give ${player} minecraft:saturation 1 20`], t('host.pl.fed', { name: player }))}><Utensils size={13} /> {t('host.pl.feed')}</B>
          <B onClick={() => void send([`effect clear ${player}`])}><Eraser size={13} /> {t('host.pl.clearFx')}</B>
          <B red onClick={() => setDanger({ kind: 'kill', reason: '' })}><Skull size={13} /> {t('host.pl.kill')}</B>
        </Section>
      )}
      <Section title={t('host.pl.mode')}>
        {MODES.map((m) => (
          <B key={m} onClick={() => void send([`gamemode ${m} ${player}`])}>{t(`host.opt.${m}`)}</B>
        ))}
      </Section>
      {modern && (
        <Section title={t('host.pl.effects')}>
          {EFFECTS.map((e) => (
            <B key={e} onClick={() => void send([`effect give ${player} minecraft:${e} 300 ${e === 'speed' || e === 'strength' ? 1 : 0}`])}>{t(`host.fx.${e}`)}</B>
          ))}
        </Section>
      )}
      <Section title={t('host.pl.move')}>
        {others.length ? (
          <>
            <span className="text-[12px] text-muted">{t('host.pl.tpTo')}</span>
            <Select label={t('host.pl.tpTo')} value={target} onChange={setTarget} options={others.map((o) => ({ value: o, label: o }))} className="w-40" />
            <B onClick={() => void send([`tp ${player} ${target}`])}><Navigation size={13} /> {t('host.pl.tp')}</B>
            <B onClick={() => void send([`tp @a ${player}`])}>{t('host.pl.summonAll')}</B>
          </>
        ) : (
          <span className="text-[12px] text-muted">{t('host.pl.alone')}</span>
        )}
      </Section>
      <Section title={t('host.pl.items')}>
        <Input value={item} onChange={(e) => setItem(e.target.value)} placeholder="diamond" maxLength={74} className="w-40" aria-label={t('host.pl.item')} />
        <Input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={4} className="w-16" aria-label={t('host.pl.count')} />
        <B onClick={() => itemOk && void send([`give ${player} minecraft:${itemId} ${n}`])}><Gift size={13} /> {t('host.pl.give')}</B>
        {modern && <B onClick={() => void send([`xp add ${player} 10 levels`])}>{t('host.pl.xp')}</B>}
        <B red onClick={() => setDanger({ kind: 'clear', reason: '' })}><Trash2 size={13} /> {t('host.pl.clearInv')}</B>
        <div className="flex w-full flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11.5px] text-muted">{t('host.pl.quick')}</span>
          {KITS.filter((k) => !k.since || compareMc(server.minecraft, k.since) >= 0).map((k) => (
            <button key={k.id} type="button" disabled={busy} onClick={() => void send([`give ${player} minecraft:${k.item} ${k.n}`])} className="rounded-full border border-line px-2 py-0.5 text-[11.5px] text-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-40">
              {t(`host.kit.${k.id}` as Key)}
            </button>
          ))}
        </div>
      </Section>
      <Section title={t('host.pl.rights')}>
        <B onClick={() => void send([`op ${player}`])}><ShieldCheck size={13} /> {t('host.cmd.op')}</B>
        <B onClick={() => void send([`deop ${player}`])}>{t('host.cmd.deop')}</B>
        <B onClick={() => void send([`whitelist add ${player}`])}>{t('host.cmd.whitelist_add')}</B>
        <B onClick={() => setDanger({ kind: 'kick', reason: '' })}><LogOut size={13} /> {t('host.pl.kick')}</B>
        <B red onClick={() => setDanger({ kind: 'ban', reason: '' })}><Ban size={13} /> {t('host.pl.ban')}</B>
      </Section>
      <Section title={t('host.pl.message')}>
        <Input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t('host.pl.messagePh')} maxLength={200} className="min-w-0 flex-1" />
        <B onClick={() => { const m = oneLine(msg, 200); if (m) void send([`tell ${player} ${m}`], t('host.pl.sent')).then((ok) => ok && setMsg('')) }}><MessageCircle size={13} /> {t('host.pl.send')}</B>
      </Section>
    </Modal>
  )
}

function AddonsTab({ server }: { server: HostedServer }) {
  const { t, attempt, toast } = useApp()
  const kinds: ('mods' | 'plugins')[] = [...(CORES[server.core].modLoaders.length ? (['mods'] as const) : []), ...(CORES[server.core].pluginLoaders.length ? (['plugins'] as const) : [])]
  const [kind, setKind] = useState(kinds[0])
  const [view, setView] = useState<'catalog' | 'installed'>('catalog')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ id: string; slug: string; title: string; description: string; icon?: string; downloads: number; author: string }[]>()
  const [installed, setInstalled] = useState<Awaited<ReturnType<typeof api.hosting.addons>>>([])
  const [busy, setBusy] = useState<string>()
  const reload = useCallback(() => void api.hosting.addons(server.id).then(setInstalled), [server.id])
  useEffect(reload, [reload])
  useEffect(() => {
    setHits(undefined)
    const timer = setTimeout(() => {
      api.hosting
        .searchAddons(server.id, kind, q, 0)
        .then((r) => setHits(r.hits))
        .catch(() => setHits([]))
    }, q ? 300 : 0)
    return () => clearTimeout(timer)
  }, [server.id, kind, q])
  const have = new Set(installed.map((a) => a.project).filter(Boolean))
  const mine = installed.filter((a) => a.kind === kind)
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Segmented label={t('host.tab.addons')} value={view} onChange={setView} options={[{ value: 'catalog', label: t('host.catalog') }, { value: 'installed', label: t('host.installedN', { n: mine.length }) }]} />
          {kinds.length > 1 && <Segmented label={t('host.kindLabel')} value={kind} onChange={setKind} options={kinds.map((k) => ({ value: k, label: t(`host.addon.${k}`) }))} />}
        </div>
        {view === 'catalog' && <SearchField value={q} onChange={setQ} placeholder={t(kind === 'mods' ? 'host.searchMods' : 'host.searchPlugins')} className="w-72" />}
      </div>
      {view === 'catalog' ? (
        hits === undefined ? (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skeleton h-[76px] rounded-[16px]" />
            ))}
          </div>
        ) : hits.length === 0 ? (
          <Empty icon={<Puzzle size={20} />} title={t('common.nothingFound')} text={t('host.nothingText')} />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {hits.map((h) => (
              <div key={h.id} className="flex gap-3 rounded-[16px] border border-line bg-card p-3.5">
                {h.icon ? <img src={h.icon} alt="" className="size-11 shrink-0 rounded-[11px] object-cover" /> : <div className="grid size-11 shrink-0 place-items-center rounded-[11px] bg-hover"><Puzzle size={18} className="text-muted" /></div>}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{h.title}</div>
                  <div className="line-clamp-2 text-[12px] leading-snug text-muted">{h.description}</div>
                  <div className="mt-1 text-[11px] text-muted">↓ {Intl.NumberFormat(undefined, { notation: 'compact' }).format(h.downloads)} · {h.author}</div>
                </div>
                {have.has(h.id) ? (
                  <Button size="sm" disabled>
                    <Check size={12} /> {t('host.installed')}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy === h.id}
                    onClick={async () => {
                      setBusy(h.id)
                      const r = await attempt(() => api.hosting.installAddon(server.id, kind, h.id))
                      setBusy(undefined)
                      if (r) {
                        toast(t('host.installedToast', { name: h.title }))
                        reload()
                      }
                    }}
                  >
                    {busy === h.id ? '…' : t('host.install')}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )
      ) : mine.length === 0 ? (
        <Empty icon={<Puzzle size={20} />} title={t('host.noneInstalled')} text={t('host.noneInstalledText')} />
      ) : (
        <Group>
          {mine.map((a) => (
            <Row key={a.file} label={a.file.replace(/\.disabled$/, '')} hint={formatBytes(a.size)}>
              <Toggle checked={a.enabled} label={a.file} onChange={() => attempt(() => api.hosting.toggleAddon(server.id, a.kind, a.file)).then(reload)} />
              <IconButton label={t('common.remove')} onClick={() => attempt(() => api.hosting.removeAddon(server.id, a.kind, a.file)).then(reload)}>
                <Trash2 size={15} />
              </IconButton>
            </Row>
          ))}
        </Group>
      )}
      <div className="mt-3 text-[12px] text-muted">{t('host.restartNote')}</div>
    </>
  )
}

function SettingsTab({ server, status, info, onChanged, onRemoved }: { server: HostedServer; status: HostStatus; info: HostInfo; onChanged: () => void; onRemoved: () => void }) {
  const { t, attempt, toast } = useApp()
  const [props, setProps] = useState<Record<string, string>>()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [name, setName] = useState(server.name)
  const [memory, setMemory] = useState(server.memory)
  const [port, setPort] = useState(server.port)
  const [removing, setRemoving] = useState(false)
  useEffect(() => void api.hosting.properties(server.id).then(setProps), [server.id])
  const val = (k: string) => draft[k] ?? props?.[k] ?? ''
  const set = (k: string, v: string) => setDraft((d) => ({ ...d, [k]: v }))
  const dirty = Object.keys(draft).length > 0 || name !== server.name || memory !== server.memory || port !== server.port
  const memMax = Math.max(2048, Math.floor((info.totalMemory * 0.75) / 512) * 512)
  const save = async () => {
    const ok = await attempt(async () => {
      await api.hosting.update(server.id, { name: name.trim() || server.name, memory, port })
      if (Object.keys(draft).length) setProps(await api.hosting.setProperties(server.id, draft))
      return true
    })
    if (ok) {
      setDraft({})
      onChanged()
      toast(status.state === 'stopped' ? t('host.saved') : t('host.savedRestart'))
    }
  }
  return (
    <div className="pb-4">
      <Group title={t('host.basics')}>
        <Row label={t('host.name')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="w-64" />
        </Row>
        <Row label={t('host.memory')} hint={t('host.memoryHint', { n: Math.round(info.totalMemory / 1024) })}>
          <input type="range" min={1024} max={memMax} step={512} value={memory} onChange={(e) => setMemory(Number(e.target.value))} className="w-48 accent-[var(--accent)]" aria-label={t('host.memory')} />
          <span className="w-16 text-right text-[13px] tabular-nums">{Math.round(memory / 102.4) / 10} {t('host.gb')}</span>
        </Row>
        <Row label={t('host.port')}>
          <Input type="number" min={1024} max={65535} value={port} onChange={(e) => setPort(Number(e.target.value) || 25565)} className="w-28" />
        </Row>
      </Group>
      <Group title={t('host.world')}>
        {/* once the server has written its full file, show only keys this version has (26.x moved pvp to a game rule) */}
        {PROPERTY_FIELDS.filter((f) => !props || Object.keys(props).length < 10 || f.key in props).map((f) => (
          <Row key={f.key} label={t(`host.prop.${f.key}`)}>
            {f.kind === 'bool' ? (
              <Toggle checked={val(f.key) === 'true'} onChange={(v) => set(f.key, String(v))} label={t(`host.prop.${f.key}`)} />
            ) : f.kind === 'enum' ? (
              <Select label={t(`host.prop.${f.key}`)} value={val(f.key) || f.options[0]} options={f.options.map((o) => ({ value: o, label: t(`host.opt.${o}`) }))} onChange={(v) => set(f.key, v)} className="w-40" />
            ) : (
              <Input value={val(f.key)} onChange={(e) => set(f.key, e.target.value)} type={f.kind === 'number' ? 'number' : 'text'} className={f.kind === 'number' ? 'w-24' : 'w-64'} maxLength={120} />
            )}
          </Row>
        ))}
      </Group>
      <div className="mb-6 flex items-center justify-between">
        <Button onClick={() => attempt(() => api.hosting.open(server.id))}>
          <FolderOpen size={14} /> {t('common.openFolder')}
        </Button>
        <Button variant="primary" disabled={!dirty} onClick={save}>
          {t('common.save')}
        </Button>
      </div>
      <Group title={t('host.danger')}>
        <Row label={t('host.remove')} hint={t('host.removeHint')}>
          <Button disabled={status.state !== 'stopped'} onClick={() => setRemoving(true)} className="text-[#ff453a]">
            <Trash2 size={14} /> {t('common.remove')}
          </Button>
        </Row>
      </Group>
      <Modal
        open={removing}
        onClose={() => setRemoving(false)}
        title={t('host.removeTitle', { name: server.name })}
        footer={
          <>
            <Button onClick={() => setRemoving(false)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              onClick={async () => {
                setRemoving(false)
                if (await attempt(() => api.hosting.remove(server.id).then(() => true))) onRemoved()
              }}
            >
              {t('common.remove')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-muted">{t('host.removeText')}</p>
      </Modal>
    </div>
  )
}

function BackupsTab({ server, status }: { server: HostedServer; status: HostStatus }) {
  const { t, attempt, toast, jobs } = useApp()
  const [list, setList] = useState<HostBackup[]>()
  const [restoring, setRestoring] = useState<HostBackup>()
  const reload = useCallback(() => void api.hosting.backups(server.id).then(setList), [server.id])
  useEffect(reload, [reload])
  const job = jobs[`hosting:backup:${server.id}`]
  const working = !!job && !job.done
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <div className="text-[13px] text-muted">{t('host.backupsText')}</div>
        <Button
          variant="primary"
          disabled={working}
          onClick={async () => {
            if ((await attempt(() => api.hosting.backup(server.id))) !== undefined) {
              toast(t('host.backupDone'))
              reload()
            }
          }}
        >
          <ArchiveRestore size={14} /> {working ? t('host.backingUp') : t('host.backupNow')}
        </Button>
      </div>
      {list && list.length === 0 ? (
        <Empty icon={<ArchiveRestore size={20} />} title={t('host.noBackups')} text={t('host.noBackupsText')} />
      ) : (
        <Group>
          {(list ?? []).map((b) => (
            <Row key={b.id} label={new Date(b.time).toLocaleString()} hint={formatBytes(b.size)}>
              <Button size="sm" disabled={status.state !== 'stopped'} onClick={() => setRestoring(b)}>
                {t('host.restore')}
              </Button>
              <IconButton label={t('common.remove')} onClick={() => attempt(() => api.hosting.removeBackup(server.id, b.id)).then(reload)}>
                <Trash2 size={15} />
              </IconButton>
            </Row>
          ))}
        </Group>
      )}
      {status.state !== 'stopped' && <div className="mt-3 text-[12px] text-muted">{t('host.restoreStopped')}</div>}
      <Modal
        open={!!restoring}
        onClose={() => setRestoring(undefined)}
        title={t('host.restoreTitle')}
        footer={
          <>
            <Button onClick={() => setRestoring(undefined)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              onClick={async () => {
                const b = restoring!
                setRestoring(undefined)
                if (await attempt(() => api.hosting.restore(server.id, b.id).then(() => true))) toast(t('host.restored'))
              }}
            >
              {t('host.restore')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-muted">{t('host.restoreText', { date: restoring ? new Date(restoring.time).toLocaleString() : '' })}</p>
      </Modal>
    </>
  )
}

