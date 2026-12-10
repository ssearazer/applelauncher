import { Copy, Download, Lock } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GameSession, Instance } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Modal, Skeleton, cx } from '../ui'

/* ---------- the year recap ---------- */

export interface Recap {
  year: number
  hours: number
  minutes: number
  sessions: number
  days: number
  longest: number
  topPack?: string
  topServer?: string
  packs: number
  /** the hour of the day the player starts most often */
  hour?: number
  /** true when this year's sessions were not logged yet and totals of all time are shown */
  allTime: boolean
}

export function buildRecap(year: number, list: GameSession[], instances: Instance[]): Recap {
  const mine = list.filter((s) => new Date(s.at).getFullYear() === year)
  if (!mine.length) {
    const total = instances.reduce((n, i) => n + (i.playtime ?? 0), 0)
    const fav = [...instances].sort((a, b) => (b.playtime ?? 0) - (a.playtime ?? 0))[0]
    return { year, hours: Math.floor(total / 3_600_000), minutes: Math.floor(total / 60_000) % 60, sessions: instances.reduce((n, i) => n + (i.launches ?? 0), 0), days: 0, longest: 0, topPack: fav && (fav.playtime ?? 0) > 0 ? fav.name : undefined, packs: instances.length, allTime: true }
  }
  const sum = (f: (s: GameSession) => string | undefined) => {
    const m = new Map<string, number>()
    for (const s of mine) {
      const k = f(s)
      if (k) m.set(k, (m.get(k) ?? 0) + s.dur)
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  }
  const total = mine.reduce((n, s) => n + s.dur, 0)
  const hours = new Array(24).fill(0) as number[]
  for (const s of mine) hours[new Date(s.at).getHours()]++
  return {
    year,
    hours: Math.floor(total / 3_600_000),
    minutes: Math.floor(total / 60_000) % 60,
    sessions: mine.length,
    days: new Set(mine.map((s) => new Date(s.at).toDateString())).size,
    longest: Math.max(...mine.map((s) => s.dur)),
    topPack: sum((s) => s.name),
    topServer: sum((s) => s.server),
    packs: new Set(mine.map((s) => s.instanceId)).size,
    hour: hours.indexOf(Math.max(...hours)),
    allTime: false
  }
}

const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback

/** Draws the shareable card (1080×1350, the size feeds and chats show whole). */
function drawCard(c: HTMLCanvasElement, r: Recap, t: ReturnType<typeof useApp>['t'], nick: string) {
  const W = 1080
  const H = 1350
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const accent = css('--accent', '#ffffff')
  const bg = css('--card', '#111111')
  const fg = css('--text', '#ffffff')
  const muted = css('--muted', '#8e8e93')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  const glow = (x: number, y: number, rad: number, a: number) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, rad)
    gr.addColorStop(0, accent)
    gr.addColorStop(1, 'transparent')
    g.globalAlpha = a
    g.fillStyle = gr
    g.fillRect(0, 0, W, H)
    g.globalAlpha = 1
  }
  glow(W * 0.85, 0, 760, 0.35)
  glow(0, H, 620, 0.18)
  const font = (size: number, weight = 600) => `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
  g.textBaseline = 'alphabetic'
  g.fillStyle = muted
  g.font = font(36, 500)
  g.fillText('AppleLauncher', 80, 120)
  g.fillStyle = fg
  g.font = font(96, 800)
  g.fillText(r.allTime ? t('recap.cardAll') : t('recap.cardTitle', { year: r.year }), 80, 250)
  if (nick) {
    g.fillStyle = muted
    g.font = font(40, 500)
    g.fillText(nick, 80, 315)
  }
  g.fillStyle = accent
  g.font = font(220, 800)
  g.fillText(String(r.hours), 80, 560)
  const w = g.measureText(String(r.hours)).width
  g.fillStyle = fg
  g.font = font(56, 600)
  g.fillText(t('recap.hoursUnit', { m: r.minutes }), 100 + w, 560)
  const tiles = ([
    [t('recap.sessions'), String(r.sessions)],
    ...(r.allTime ? [] : ([[t('recap.days'), String(r.days)]] as [string, string][])),
    [t('recap.packs'), String(r.packs)],
    ...(r.longest ? ([[t('recap.longest'), dur(r.longest, t)]] as [string, string][]) : []),
    ...(r.topPack ? ([[t('recap.topPack'), r.topPack]] as [string, string][]) : []),
    ...(r.topServer ? ([[t('recap.topServer'), r.topServer]] as [string, string][]) : []),
    ...(r.hour !== undefined ? ([[t('recap.hour'), `${String(r.hour).padStart(2, '0')}:00`]] as [string, string][]) : [])
  ] as [string, string][]).slice(0, 6)
  const tw = (W - 160 - 40) / 2
  tiles.forEach(([label, value], i) => {
    const x = 80 + (i % 2) * (tw + 40)
    const y = 640 + Math.floor(i / 2) * 200
    g.globalAlpha = 0.08
    g.fillStyle = fg
    g.beginPath()
    g.roundRect(x, y, tw, 170, 32)
    g.fill()
    g.globalAlpha = 1
    g.fillStyle = fg
    g.font = font(52, 700)
    let v = value
    while (g.measureText(v).width > tw - 72 && v.length > 2) v = v.slice(0, -2) + '…'
    g.fillText(v, x + 36, y + 82)
    g.fillStyle = muted
    g.font = font(32, 500)
    g.fillText(label, x + 36, y + 134)
  })
  g.fillStyle = muted
  g.font = font(30, 500)
  g.fillText('applelauncher.site', 80, H - 70)
}

const dur = (ms: number, t: ReturnType<typeof useApp>['t']) => {
  const m = Math.round(ms / 60_000)
  return m >= 60 ? t('stats.hours', { h: Math.floor(m / 60), m: m % 60 }) : t('stats.minutes', { m })
}

export function RecapDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, instances, account, attempt, toast, setSettings } = useApp()
  const [list, setList] = useState<GameSession[]>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<string>()
  // in January the card is still about the year that just ended
  const year = new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear()
  useEffect(() => {
    if (!open) return
    setImg(undefined)
    api.sessions.list().then(setList, () => setList([]))
    void setSettings({ recapSeen: year })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open])
  const recap = useMemo(() => (list ? buildRecap(year, list, instances) : undefined), [list, year, instances])
  useEffect(() => {
    if (!recap || !canvas.current) return
    drawCard(canvas.current, recap, t, account && !account.offline ? account.name : account?.name ?? '')
    setImg(canvas.current.toDataURL('image/png'))
  }, [recap, t, account])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('recap.title', { year })}
      width={520}
      footer={
        <>
          <Button disabled={!img} onClick={async () => img && (await attempt(() => api.app.copyImage(img))) !== undefined && toast(t('recap.copied'))}><Copy size={14} /> {t('recap.copy')}</Button>
          <Button variant="primary" disabled={!img} onClick={async () => img && (await attempt(() => api.app.saveImage(img, t('recap.file', { year })))) && toast(t('recap.saved'))}><Download size={14} /> {t('recap.save')}</Button>
        </>
      }
    >
      <canvas ref={canvas} hidden />
      {img ? <img src={img} alt={t('recap.title', { year })} className="mx-auto w-full max-w-[400px] rounded-[18px] border border-line" /> : <Skeleton className="mx-auto aspect-[4/5] w-full max-w-[400px] rounded-[18px]" />}
      {recap?.allTime && <p className="mt-3 text-center text-[12px] text-muted">{t('recap.allTimeHint')}</p>}
    </Modal>
  )
}

/* ---------- memory over a session (supporters) ---------- */

function MemGraph({ s }: { s: GameSession }) {
  const { t } = useApp()
  const pts = s.mem ?? []
  if (pts.length < 2) return <p className="py-10 text-center text-[13px] text-muted">{t('graph.noData')}</p>
  const W = 520
  const H = 180
  const max = Math.max(...pts) * 1.1
  const step = (s.memStep ?? 5000) / 60_000
  const x = (i: number) => (i / (pts.length - 1)) * W
  const y = (v: number) => H - (v / max) * H
  const line = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const avg = Math.round(pts.reduce((a, b) => a + b, 0) / pts.length)
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 20}`} className="w-full" role="img" aria-label={t('graph.aria', { peak: s.memPeak ?? Math.max(...pts), avg })}>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} stroke="var(--border)" strokeWidth={1} />)}
        <path d={`${line} L${W},${H} L0,${H} Z`} fill="var(--accent)" opacity={0.12} />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
        <text x={0} y={H + 16} fontSize={11} fill="var(--muted)">0</text>
        <text x={W} y={H + 16} fontSize={11} fill="var(--muted)" textAnchor="end">{t('stats.minutes', { m: Math.round((pts.length - 1) * step) })}</text>
        <text x={4} y={12} fontSize={11} fill="var(--muted)">{Math.round(max)} {t('graph.mb')}</text>
      </svg>
      <figcaption className="mt-2 flex gap-4 text-[12px] text-muted">
        <span>{t('graph.peak', { mb: s.memPeak ?? Math.max(...pts) })}</span>
        <span>{t('graph.avg', { mb: avg })}</span>
      </figcaption>
    </figure>
  )
}

export function SessionsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, supporter, dialogs } = useApp()
  const [list, setList] = useState<GameSession[]>()
  const [pick, setPick] = useState(0)
  useEffect(() => {
    if (!open) return
    setPick(0)
    api.sessions.list().then((l) => setList(l.slice(-40).reverse()), () => setList([]))
  }, [open])
  const s = list?.[pick]
  return (
    <Modal open={open} onClose={onClose} title={t('graph.title')} width={640}>
      {!supporter.active ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <Lock size={22} aria-hidden />
          <p className="text-[13px] text-muted">{t('graph.locked')}</p>
          <Button variant="primary" onClick={() => { onClose(); dialogs.setSupport('perks') }}>{t('graph.support')}</Button>
        </div>
      ) : !list ? (
        <Skeleton className="h-[220px] rounded-[14px]" />
      ) : !list.length ? (
        <p className="py-10 text-center text-[13px] text-muted">{t('graph.empty')}</p>
      ) : (
        <div className="flex gap-4">
          <ul className="flex max-h-[340px] w-[200px] shrink-0 flex-col gap-1 overflow-y-auto pr-1">
            {list.map((x, i) => (
              <li key={x.at}>
                <button onClick={() => setPick(i)} className={cx('w-full rounded-[10px] px-2.5 py-1.5 text-left', i === pick ? 'bg-hover' : 'hover:bg-hover')}>
                  <span className="block truncate text-[12px] font-medium">{x.name}</span>
                  <span className="block text-[11px] text-muted">{new Date(x.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {dur(x.dur, t)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0 flex-1">
            {s && (
              <>
                <p className="mb-2 text-[13px] font-medium">{s.name} <span className="text-muted">· {s.minecraft}{s.server ? ` · ${s.server}` : ''}</span></p>
                <MemGraph s={s} />
                <p className="mt-3 text-[12px] text-muted">{t('graph.fpsNote')}</p>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
