// 2.1 "Your launcher lives on": publishing a made launcher on applelauncher.site, releasing updates to its players,
// and the numbers its author sees. Lives on the builder's last step.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { motion } from 'framer-motion'
import { BarChart3, Bell, ExternalLink, FolderOpen, Globe, Rocket, Settings2, Trash2, Upload } from 'lucide-react'
import type { Brand } from '../../../shared/brand'
import type { BrandCheck, HubLauncher, HubManage, HubPage } from '../../../main/launcher-hub'
import { api, useApp } from '../state'
import { Button, Input, Modal, Progress, Segmented, Toggle, cx } from '../ui'
import { ManageDialog } from './LauncherManage'

type Managed = HubLauncher & { manage?: HubManage }
export type OpenSource = { brand: Brand; icon?: string; about: string; listed: boolean }

const mb = (n: number) => `${(n / 1048576).toFixed(n < 10 * 1048576 ? 1 : 0)} МБ`

/** A row of three numbers and a two-week bar chart of daily players. */
function Stats({ l, en }: { l: HubLauncher; en: boolean }) {
  const s = l.stats
  if (!s) return null
  const L = (ru: string, eng: string) => (en ? eng : ru)
  const max = Math.max(1, ...s.days.map((d) => d.n))
  // the last 14 days, empty ones included, so the bars line up with the dates
  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10)
    return { day, n: s.days.find((d) => d.day === day)?.n ?? 0 }
  })
  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-4 gap-2">
        {[
          [L('Сегодня', 'Today'), s.today],
          [L('За неделю', 'This week'), s.week],
          [L('За месяц', 'This month'), s.month],
          [L('Скачали', 'Downloads'), l.downloads]
        ].map(([k, v]) => (
          <div key={k} className="rounded-[12px] bg-hover px-3 py-2">
            <div className="text-[18px] font-semibold tabular-nums">{v}</div>
            <div className="text-[11px] text-muted">{k}</div>
          </div>
        ))}
      </div>
      <div className="flex h-12 items-end gap-[3px]" aria-label={L('Игроки по дням за 2 недели', 'Players per day, last 2 weeks')}>
        {days.map((d) => (
          <div key={d.day} title={`${d.day}: ${d.n}`} className="flex-1 rounded-t-[3px] bg-accent/70" style={{ height: `${Math.max(4, (d.n / max) * 100)}%`, opacity: d.n ? 1 : 0.25 }} />
        ))}
      </div>
      {s.versions.length > 1 && (
        <div className="text-[11px] text-muted">
          {L('Версии у игроков за неделю: ', 'Versions players had this week: ')}
          {s.versions.map((v) => `#${v.rev} — ${v.n}`).join(', ')}
        </div>
      )}
      <div className="text-[11px] text-muted">{L('Считаем только запуски: без имён, ников и адресов.', 'Only starts are counted: no names, nicknames or addresses.')}</div>
    </div>
  )
}

/**
 * The builder's last step, under "Build": put the launcher on the site, release an update of its settings to every
 * player, upload a newly built program. `zip` is the file just built (if any).
 */
export function PublishCard({ brand, icon, zip, onOpen }: { brand: Brand; icon?: string; zip?: string; onOpen?: (p: OpenSource) => void }) {
  const { settings, attempt, toast, jobs } = useApp()
  const en = settings.language === 'en'
  const L = (ru: string, eng: string) => (en ? eng : ru)
  const [signedIn, setSignedIn] = useState<boolean>()
  const [mine, setMine] = useState<Managed[]>()
  const [beta, setBeta] = useState(false)
  const [managing, setManaging] = useState<string>()
  const [about, setAbout] = useState('')
  const [listed, setListed] = useState(true)
  const [busy, setBusy] = useState(false)
  const job = jobs.hub

  const reload = useCallback(async () => {
    const acc = await api.account.get().catch(() => undefined)
    setSignedIn(!!acc)
    if (!acc) return setMine([])
    const r = await api.hub.mine().catch(() => ({ items: [] as HubLauncher[] }))
    setMine(r.items)
  }, [])
  useEffect(() => void reload(), [reload])

  const current = mine?.find((l) => l.slug === brand.id)
  useEffect(() => {
    if (current) {
      setAbout(current.about)
      setListed(current.listed)
    }
  }, [current?.slug]) // eslint-disable-line react-hooks/exhaustive-deps

  const native = brand.base !== 'electron'
  const toBeta = !!current && beta && !native
  const publish = async (withZip: boolean) => {
    setBusy(true)
    const r = await attempt(() => api.hub.publish({ brand, icon, about, listed, zip: withZip && !toBeta ? zip : undefined, beta: toBeta }))
    setBusy(false)
    if (!r) return
    toast(toBeta
      ? L('Обновление ушло тестерам. Выпустить для всех: «Управление» → «Версии»', 'Sent to testers. Release to everyone in Manage → Versions')
      : current
        ? L('Обновление вышло: игроки получат его при следующем запуске', 'Update released: players get it on their next start')
        : L('Лаунчер на сайте! Ссылку можно отправлять друзьям', 'Your launcher is on the site! Share the link'))
    void reload()
  }
  const changed = (l: Managed) => setMine((list) => list?.map((x) => (x.slug === l.slug ? { ...x, ...l } : x)))
  const managed = mine?.find((l) => l.slug === managing)

  if (signedIn === false)
    return (
      <div className="flex flex-col gap-2 rounded-[16px] border border-line p-4">
        <div className="flex items-center gap-2 text-[14px] font-semibold"><Globe size={15} /> {L('Страница лаунчера на сайте', 'A page for your launcher')}</div>
        <p className="text-[12px] text-muted">
          {L('Войди в аккаунт applelauncher.site в разделе «Аккаунт» — и лаунчер получит свою страницу со ссылкой на скачивание, место в каталоге, статистику и обновления, которые сами приходят игрокам.',
            'Sign in to applelauncher.site under Account to give your launcher a page with a download link, a place in the catalog, numbers and updates that reach players by themselves.')}
        </p>
      </div>
    )
  if (!mine) return null

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-3 rounded-[16px] border border-line p-4">
      <div className="flex items-center gap-2 text-[14px] font-semibold">
        <Globe size={15} /> {current ? L('Лаунчер на сайте', 'On the site') : L('Выложить на сайт', 'Put it on the site')}
        {current && (
          <button className="ml-auto flex items-center gap-1 text-[12px] font-normal text-accent hover:underline" onClick={() => attempt(() => api.hub.open(current.slug))}>
            applelauncher.site/l/{current.slug} <ExternalLink size={12} />
          </button>
        )}
      </div>
      {!current && (
        <p className="text-[12px] text-muted">
          {L('Своя страница со ссылкой на скачивание. А когда что-то поменяешь, нажмёшь «Выпустить обновление» — и у всех игроков лаунчер обновится сам.',
            'A page with a download link. Change something later, press "Release update" and every player\'s launcher updates by itself.')}
        </p>
      )}
      <textarea
        value={about}
        onChange={(e) => setAbout(e.target.value.slice(0, 1500))}
        rows={3}
        placeholder={L('Пара слов о лаунчере: для какого сервера, что внутри…', 'A few words: which server, what is inside…')}
        className="resize-none rounded-[12px] border border-line bg-transparent px-3 py-2 text-[13px] outline-none focus:border-accent"
      />
      <Toggle label={L('Показывать в каталоге лаунчеров', 'Show in the launcher catalog')} checked={listed} onChange={setListed} />
      {current && !native && <Toggle label={L('Сначала тестерам (бета-канал)', 'Testers first (beta channel)')} checked={beta} onChange={setBeta} />}
      {job && busy && (
        <div className="flex flex-col gap-1.5">
          <Progress value={job.progress} />
          <span className="text-[12px] text-muted">{job.title}</span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {current ? (
          <>
            <Button variant="primary" disabled={busy} onClick={() => void publish(false)}><Rocket size={14} /> {toBeta ? L('Выпустить для тестеров', 'Release to testers') : L('Выпустить обновление', 'Release update')}</Button>
            {zip && !toBeta && <Button disabled={busy} onClick={() => void publish(true)}><Upload size={14} /> {L('Загрузить новую программу', 'Upload the new program')}</Button>}
            <Button disabled={busy} onClick={() => setManaging(current.slug)}><Settings2 size={14} /> {L('Новости, бот, версии…', 'News, bot, versions…')}</Button>
          </>
        ) : (
          <Button variant="primary" disabled={busy || !zip} onClick={() => void publish(true)}><Upload size={14} /> {L('Выложить на сайт', 'Publish')}</Button>
        )}
      </div>
      {!current && !zip && <p className="text-[12px] text-muted">{L('Сначала собери лаунчер: на сайт загрузится готовый zip.', 'Build the launcher first: the zip goes to the site.')}</p>}
      {current && (
        <p className="text-[12px] text-muted">
          {native
            ? L('Лаунчер на Rust / Python / C++ не обновляется сам: новые версии игроки скачивают со страницы.', 'Rust / Python / C++ launchers do not update themselves: players download new versions from the page.')
            : L('«Выпустить обновление» отправит игрокам название, дизайн, сборку, сервер и тексты. Новая программа нужна, только если ты собрал лаунчер в новой версии AppleLauncher.',
              '"Release update" sends players the name, design, pack, server and texts. Upload a new program only after building with a newer AppleLauncher.')}
          {current.file && ` ${L('Сейчас на сайте', 'On the site now')}: ${current.file.name}, ${mb(current.file.size)}.`}
        </p>
      )}
      {current && <Stats l={current} en={en} />}
      <MyOthers mine={mine.filter((l) => l.slug !== brand.id)} en={en} onChanged={reload} onManage={setManaging} onOpen={onOpen} />
      {managed && <ManageDialog l={managed} open onClose={() => setManaging(undefined)} onChanged={changed} />}
    </motion.div>
  )
}

/** The author's other published launchers: their numbers and a way to take one off the site. */
function MyOthers({ mine, en, onChanged, onManage, onOpen }: { mine: Managed[]; en: boolean; onChanged: () => void; onManage: (slug: string) => void; onOpen?: (p: OpenSource) => void }) {
  const { attempt, toast } = useApp()
  const L = (ru: string, eng: string) => (en ? eng : ru)
  const [open, setOpen] = useState<string>()
  const [sure, setSure] = useState<string>()
  if (!mine.length) return null
  return (
    <div className="flex flex-col gap-1.5 border-t border-line pt-3">
      <div className="text-[12px] font-medium text-muted">{L('Другие мои лаунчеры', 'My other launchers')}</div>
      {mine.map((l) => (
        <div key={l.slug} className="flex flex-col gap-2 rounded-[12px] bg-hover px-3 py-2">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.accent }} />
            <span className="font-medium">{l.name}</span>
            {l.team && <span className="rounded-full border border-line px-1.5 text-[10px] text-muted">{L('соавтор', 'co-author')}</span>}
            <span className="text-muted">· {L('сегодня', 'today')} {l.stats?.today ?? 0}</span>
            <div className="ml-auto flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => setOpen(open === l.slug ? undefined : l.slug)}><BarChart3 size={13} /></Button>
              <Button size="sm" variant="ghost" aria-label={L('Управление', 'Manage')} onClick={() => onManage(l.slug)}><Settings2 size={13} /></Button>
              {onOpen && (
                <Button size="sm" variant="ghost" aria-label={L('Открыть в конструкторе', 'Open in the builder')} onClick={async () => {
                  const src = await attempt(() => api.hub.source(l.slug))
                  if (src) { onOpen(src); toast(L(`«${l.name}» открыт в конструкторе`, `"${l.name}" opened in the builder`)) }
                }}><FolderOpen size={13} /></Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => attempt(() => api.hub.open(l.slug))}><ExternalLink size={13} /></Button>
              {!l.team && <Button size="sm" variant="ghost" className={cx(sure === l.slug && 'text-[#ff453a]')} onClick={async () => {
                if (sure !== l.slug) return setSure(l.slug)
                if (await attempt(() => api.hub.remove(l.slug))) onChanged()
              }}>
                <Trash2 size={13} /> {sure === l.slug ? L('Точно убрать?', 'Remove?') : ''}
              </Button>}
            </div>
          </div>
          {open === l.slug && <Stats l={l} en={en} />}
        </div>
      ))}
    </div>
  )
}

/* ---------- inside a made launcher: what its author published (news for Home, a one-time notice) ---------- */
let live: BrandCheck | undefined
const listeners = new Set<() => void>()
const setLive = (v: BrandCheck | undefined) => {
  live = v
  for (const f of listeners) f()
}
/** the last answer about the author's news, notice and beta (undefined until it came) */
export const useBrandLive = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => live)
export const recheckBrand = () => api.hub.check().then((r) => (setLive(r), r), () => undefined)

/** Inside a made launcher: once per start, ask whether the author released something new. */
export function useBrandUpdates() {
  const { toast } = useApp()
  useEffect(() => {
    if (!api.brand) return
    const t = setTimeout(() => {
      void api.hub.check().then((r) => {
        if (!r) return
        setLive(r)
        if (r.updated) toast('Автор обновил лаунчер. Изменения появятся после перезапуска')
        if (r.newProgram) toast(`Вышла новая версия лаунчера: ${r.page}`)
      }, () => undefined)
    }, 2500)
    return () => clearTimeout(t)
  }, [toast])
}

/** The author's one-time message: shown once over the window, then never again. */
export function BrandNotice() {
  const r = useBrandLive()
  const [closed, setClosed] = useState<number>()
  const n = r?.notice
  if (!n || closed === n.id) return null
  const close = () => {
    setClosed(n.id)
    void api.hub.noticeSeen(n.id).catch(() => undefined)
  }
  return (
    <Modal open onClose={close} title={api.brand?.name ?? ''} width={440}>
      <div className="flex flex-col gap-4 pt-1">
        <div className="flex items-start gap-3">
          <Bell size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <p className="text-[14px] whitespace-pre-wrap">{n.text}</p>
        </div>
        <Button variant="primary" className="self-end" onClick={close}>OK</Button>
      </div>
    </Modal>
  )
}

/** Launchers other players made and chose to show: open one's page on the site to download it. */
export function CatalogDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, attempt } = useApp()
  const L = (ru: string, eng: string) => (settings.language === 'en' ? eng : ru)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'popular' | 'new'>('popular')
  const [page, setPage] = useState<HubPage>()
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => void api.hub.catalog({ q: q.trim() || undefined, sort }).then(setPage, () => setPage({ items: [], total: 0, page: 1, pages: 1 })), 250)
    return () => clearTimeout(t)
  }, [open, q, sort])
  return (
    <Modal open={open} onClose={onClose} title={L('Лаунчеры игроков', 'Player launchers')} width={640}>
      <div className="flex flex-col gap-3 pt-1">
        <div className="flex gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value.slice(0, 40))} placeholder={L('Поиск', 'Search')} className="flex-1" />
          <Segmented label={L('Порядок', 'Sort')} value={sort} onChange={setSort} options={[{ value: 'popular', label: L('Популярные', 'Popular') }, { value: 'new', label: L('Новые', 'New') }]} />
        </div>
        {!page ? <Progress /> : page.items.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-muted">{L('Пока пусто. Собери свой лаунчер и выложи его первым!', 'Nothing yet. Build yours and be the first!')}</p>
        ) : (
          <ul className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-y-auto">
            {page.items.map((l) => (
              <li key={l.slug}>
                <button onClick={() => attempt(() => api.hub.open(l.slug))} className="flex w-full items-center gap-3 rounded-[14px] border border-line p-3 text-left hover:bg-hover">
                  <img src={`https://applelauncher.site/api/acc/launchers/icon?s=${l.slug}`} alt="" className="h-11 w-11 shrink-0 rounded-[11px]" style={{ background: l.accent }} />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">{l.name}{l.author.supporter ? ' ★' : ''}</span>
                    <span className="block truncate text-[11px] text-muted">{l.author.nick ?? ''} · {l.downloads} {L('скачиваний', 'downloads')}</span>
                    {l.about && <span className="block truncate text-[11px] text-muted">{l.about}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  )
}
