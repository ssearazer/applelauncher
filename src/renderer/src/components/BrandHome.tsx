// 2.1, inside a made launcher: what its author added on top of the welcome — game modes, a live server status,
// buttons to their Discord / Telegram / site, news, and the beta tester code.
import { useEffect, useState } from 'react'
import { FlaskConical, Globe, Heart, MessageCircle, Newspaper, Send, TvMinimalPlay } from 'lucide-react'
import type { BrandLink } from '../../../shared/brand'
import type { ServerStatus } from '../../../shared/servers'
import { brand } from '../brand'
import { api, useApp } from '../state'
import { Button, Input, Modal, cx } from '../ui'
import { recheckBrand, useBrandLive } from './LauncherHub'

const MODE_KEY = 'al-brand-mode'

/** The chosen game mode (kept between starts); undefined when the launcher has no modes. */
export function useBrandMode(): [string | undefined, (id: string) => void] {
  const modes = brand?.modes ?? []
  const [id, setId] = useState(() => {
    const saved = localStorage.getItem(MODE_KEY)
    return modes.find((m) => m.id === saved)?.id ?? modes[0]?.id
  })
  const set = (v: string) => {
    localStorage.setItem(MODE_KEY, v)
    setId(v)
  }
  return [id, set]
}

/** Online, players and ping of the launcher's server (or the chosen mode's), refreshed every 30 seconds. */
export function ServerPill({ mode, className }: { mode?: string; className?: string }) {
  const { settings } = useApp()
  const L = (ru: string, en: string) => (settings.language === 'en' ? en : ru)
  const [s, setS] = useState<ServerStatus | null>()
  useEffect(() => {
    let live = true
    setS(undefined)
    const get = () => void api.builder.status(mode).then((r) => live && setS(r ?? null), () => live && setS({ online: false }))
    get()
    const t = setInterval(get, 30_000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [mode])
  if (s === null) return null
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[12px]', className)} aria-live="polite">
      <span className={cx('size-2 rounded-full', s === undefined ? 'bg-muted/50' : s.online ? 'bg-[#30d158]' : 'bg-[#ff453a]')} />
      {s === undefined ? L('Проверяю сервер…', 'Checking the server…') : s.online
        ? `${L('Онлайн', 'Online')}${s.players ? ` · ${s.players.online}/${s.players.max}` : ''}${s.ping ? ` · ${s.ping} ${L('мс', 'ms')}` : ''}`
        : L('Сервер недоступен', 'Server is down')}
    </span>
  )
}

/** Tiles to pick a game mode; the Play button plays the chosen one. */
export function ModeTiles({ value, onChange }: { value?: string; onChange: (id: string) => void }) {
  const modes = brand?.modes ?? []
  if (modes.length < 2) return null
  return (
    <div role="radiogroup" className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2">
      {modes.map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={value === m.id} onClick={() => onChange(m.id)}
          className={cx('flex flex-col gap-0.5 rounded-[14px] border p-3 text-left transition-colors', value === m.id ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>
          <span className="text-[14px] font-semibold">{m.name}</span>
          {m.about && <span className="line-clamp-2 text-[12px] text-muted">{m.about}</span>}
          {m.server && <span className="truncate text-[11px] text-muted">{m.server}</span>}
        </button>
      ))}
    </div>
  )
}

const LINK_ICON: Record<BrandLink['kind'], typeof Globe> = { discord: MessageCircle, telegram: Send, site: Globe, donate: Heart, youtube: TvMinimalPlay, vk: Globe }

/** The author's buttons: Discord, Telegram, site… opened in the browser. */
export function BrandLinks({ center }: { center?: boolean }) {
  const links = brand?.links ?? []
  if (!links.length) return null
  return (
    <div className={cx('flex flex-wrap gap-2', center && 'justify-center')}>
      {links.map((l) => {
        const Icon = LINK_ICON[l.kind]
        return <Button key={l.url} size="sm" onClick={() => void api.app.openExternal(l.url)}><Icon size={14} /> {l.label}</Button>
      })}
    </div>
  )
}

/** The author's news posts, newest first, and a quiet way to enter the tester code. */
export function BrandNews({ max = 3 }: { max?: number }) {
  const { settings } = useApp()
  const en = settings.language === 'en'
  const L = (ru: string, eng: string) => (en ? eng : ru)
  const r = useBrandLive()
  const [all, setAll] = useState(false)
  const [tester, setTester] = useState(false)
  const news = r?.news ?? []
  return (
    <div className="flex flex-col gap-2">
      {news.length > 0 && (
        <div className="flex items-center gap-2 text-[13px] font-medium"><Newspaper size={14} /> {L('Новости', 'News')}</div>
      )}
      {(all ? news : news.slice(0, max)).map((n) => (
        <article key={n.id} className="rounded-[14px] border border-line bg-card px-4 py-3 text-left">
          <div className="text-[11px] text-muted">{new Date(n.at).toLocaleDateString(en ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long' })}</div>
          <p className="mt-0.5 text-[13px] whitespace-pre-wrap">{n.text}</p>
        </article>
      ))}
      <div className="flex items-center gap-3">
        {news.length > max && !all && <button className="text-[12px] text-accent hover:underline" onClick={() => setAll(true)}>{L('Все новости', 'All news')}</button>}
        <button className="ml-auto flex items-center gap-1 text-[12px] text-muted hover:text-fg" onClick={() => setTester(true)}>
          <FlaskConical size={12} /> {r?.beta?.ok ? L('Ты тестер', 'You are a tester') : L('Код тестера', 'Tester code')}
        </button>
      </div>
      <TesterDialog open={tester} onClose={() => setTester(false)} />
    </div>
  )
}

function TesterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, attempt, toast } = useApp()
  const L = (ru: string, en: string) => (settings.language === 'en' ? en : ru)
  const r = useBrandLive()
  const [code, setCode] = useState('')
  const save = async (c: string) => {
    if (!(await attempt(() => api.hub.setBeta(c)))) return
    const x = await recheckBrand()
    if (c && x && !x.beta?.ok) return toast(L('Такого кода нет. Спроси его у автора лаунчера', 'No such code. Ask the launcher author'))
    toast(c ? L('Готово: ты получаешь тестовые версии. Перезапусти лаунчер', 'Done: you get test versions. Restart the launcher') : L('Ты больше не тестер', 'You are no longer a tester'))
    setCode('')
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title={L('Тестовые версии', 'Test versions')} width={420}>
      <div className="flex flex-col gap-3 pt-1">
        <p className="text-[13px] text-muted">{L('Автор может выпускать обновления сначала для тестеров. Введи код, который он тебе дал.', 'The author can release updates to testers first. Enter the code they gave you.')}</p>
        <Input value={code} onChange={(e) => setCode(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12))} placeholder="abc234" aria-label={L('Код тестера', 'Tester code')} autoFocus />
        <div className="flex gap-2">
          <Button variant="primary" disabled={code.length < 4} onClick={() => void save(code)}>{L('Стать тестером', 'Become a tester')}</Button>
          {r?.beta?.ok && <Button onClick={() => void save('')}>{L('Выйти из тестеров', 'Stop testing')}</Button>}
        </div>
      </div>
    </Modal>
  )
}
