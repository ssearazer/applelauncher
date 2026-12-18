import { pageOn } from '../brand'
import { openUser } from './people'
import { SiteAvatar } from './SiteUser'
import { useInstallGuard } from './InstallGuard'
import { AnimatePresence, Reorder, motion } from 'framer-motion'
import { Boxes, CircleHelp, CircleUserRound, MessagesSquare, FolderOpen, History, Home, Image as ImageIcon, Layers, MoreHorizontal, Search, Server, ServerCog, Settings2, Shirt, Moon, Sparkles, Star, Sun, Users, Hammer } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { existing, launchedAt, moveSelection, removeRecent, searchByName, toggleFavorite } from '../../../shared/library'
import type { ForumAuthor, Instance, ModrinthHit } from '../../../shared/types'
import { FAQ_EN, FAQ_RU } from '../../../shared/docs-faq'
import { rankText } from '../../../shared/search'
import { docsUrl } from './home-meta'
import type { Page } from '../state'
import { api, useApp } from '../state'
import { Modal, cx } from '../ui'
import { Block } from './Block'
import { LOADER_NAME } from './InstanceDialog'
import { PackTile } from './PackIcon'

/* ---------- shared bits ---------- */

function useDark() {
  const q = useMemo(() => window.matchMedia('(prefers-color-scheme: dark)'), [])
  const [dark, setDark] = useState(q.matches)
  useEffect(() => {
    const f = () => setDark(q.matches)
    q.addEventListener('change', f)
    return () => q.removeEventListener('change', f)
  }, [q])
  return dark
}

export function ProfileIcon({ inst, size = 40 }: { inst: Instance; size?: number }) {
  const dark = useDark()
  return !inst.iconImage && (!inst.icon || inst.icon === 'block') ? (
    <span className="grid shrink-0 place-items-center" style={{ width: size, height: size }}><Block size={size - 4} dark={dark} /></span>
  ) : (
    <PackTile icon={inst.icon} image={inst.iconImage} size={size} />
  )
}

const profileLine = (i: Instance) => `${i.minecraft} · ${LOADER_NAME[i.loader]}`

/** Selects the profile and starts it, asking for an account first, exactly like the Play button. */
export function useLaunchProfile() {
  const { account, dialogs, setSettings, attempt, launch, preflight } = useApp()
  const busy = ['preparing', 'downloading', 'verifying', 'launching', 'running'].includes(launch.phase)
  const run = async (inst: Instance) => {
    if (!account) return dialogs.setAccounts(true)
    await setSettings({ selectedInstance: inst.id })
    if (!(await preflight(inst))) return
    await attempt(() => api.launch.start(inst.id))
  }
  return { busy, run }
}

/** The star on a profile card: pins it to "Favorites" at the top of the home page, or unpins it. */
export function FavoriteStar({ inst, className }: { inst: Instance; className?: string }) {
  const { settings, setSettings, t } = useApp()
  const on = settings.favorites.includes(inst.id)
  const label = t(on ? 'lib.unfavorite' : 'lib.favorite')
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={(e) => {
        e.stopPropagation()
        void setSettings({ favorites: toggleFavorite(settings.favorites, inst.id) })
      }}
      className={cx('grid size-8 shrink-0 place-items-center rounded-[10px] transition-colors duration-150 hover:bg-hover', on ? 'text-accent' : 'text-muted hover:text-fg', className)}
    >
      <Star size={16} fill={on ? 'currentColor' : 'none'} aria-hidden />
    </button>
  )
}

function SectionTitle({ children }: { children: string }) {
  return <h2 className="mb-3 px-1 text-[20px] leading-tight font-bold tracking-[-0.02em]">{children}</h2>
}

/* ---------- favorites ---------- */

/** Pinned profiles in the player's own order; dragging a card changes it, and the order survives restarts. */
export function FavoritesSection() {
  const { settings, setSettings, instances, t } = useApp()
  const { busy, run } = useLaunchProfile()
  const ids = useMemo(() => new Set(instances.map((i) => i.id)), [instances])
  const saved = useMemo(() => existing(settings.favorites, ids, (x) => x), [settings.favorites, ids])
  const [order, setOrder] = useState(saved)
  const dragging = useRef(false)
  // follow the saved list (a star pressed elsewhere) unless the player is dragging right now
  useEffect(() => {
    if (!dragging.current) setOrder(saved)
  }, [saved])
  if (!order.length) return null
  const byId = new Map(instances.map((i) => [i.id, i]))

  const persist = (next: string[]) => {
    // profiles that no longer exist stay out; everything else keeps the dragged order
    if (next.join() !== saved.join()) void setSettings({ favorites: next })
  }

  return (
    <section aria-label={t('lib.favorites')}>
      <SectionTitle>{t('lib.favorites')}</SectionTitle>
      <Reorder.Group as="ul" axis="x" values={order} onReorder={setOrder} className="flex gap-3 overflow-x-auto pb-1" title={t('lib.dragHint')}>
        {order.map((id) => {
          const inst = byId.get(id)
          if (!inst) return null
          return (
            <Reorder.Item
              key={id}
              value={id}
              as="li"
              className="shrink-0 cursor-grab active:cursor-grabbing"
              onDragStart={() => (dragging.current = true)}
              onDragEnd={() => {
                persist(order)
                // the click that ends a drag must not start the game
                setTimeout(() => (dragging.current = false), 0)
              }}
              whileDrag={{ scale: 1.03, zIndex: 10 }}
            >
              <div className="relative flex h-[76px] w-[220px] items-center gap-3 rounded-[18px] border border-line bg-card pr-2 pl-4 transition-colors hover:bg-hover">
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t('lib.launch', { name: inst.name })}
                  title={t('lib.launch', { name: inst.name })}
                  onClick={() => !dragging.current && void run(inst)}
                  className="absolute inset-0 rounded-[18px] disabled:cursor-default"
                />
                <span className="pointer-events-none relative flex min-w-0 flex-1 items-center gap-3">
                  <ProfileIcon inst={inst} size={38} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">{inst.name}</span>
                    <span className="block truncate text-[12px] text-muted">{profileLine(inst)}</span>
                  </span>
                </span>
                <FavoriteStar inst={inst} className="relative" />
              </div>
            </Reorder.Item>
          )
        })}
      </Reorder.Group>
    </section>
  )
}

/* ---------- recent ---------- */

function CardMenu({ label, items }: { label: string; items: { label: string; run: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    addEventListener('pointerdown', down)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('pointerdown', down)
      removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div ref={root} className="relative">
      <button type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="grid size-8 place-items-center rounded-[10px] text-muted transition-colors hover:bg-hover hover:text-fg">
        <MoreHorizontal size={16} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="glass absolute top-full right-0 z-30 mt-1.5 w-[210px] rounded-[14px] border border-line p-1.5 shadow-[var(--shadow-pop)]"
          >
            {items.map((it) => (
              <button key={it.label} role="menuitem" onClick={() => { setOpen(false); it.run() }} className="flex h-9 w-full items-center rounded-[10px] px-3 text-left text-[13px] transition-colors hover:bg-hover">
                {it.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The last five launched profiles; one click starts the game again. */
export function RecentSection() {
  const { settings, setSettings, instances, t } = useApp()
  const { busy, run } = useLaunchProfile()
  const ids = useMemo(() => new Set(instances.map((i) => i.id)), [instances])
  const recent = existing(settings.recent, ids, (r) => r.id)
  if (!recent.length) return null
  const byId = new Map(instances.map((i) => [i.id, i]))
  const now = Date.now()
  return (
    <section aria-label={t('lib.recent')}>
      <SectionTitle>{t('lib.recent')}</SectionTitle>
      <ul className="grid grid-cols-5 gap-3">
        {recent.map((r) => {
          const inst = byId.get(r.id)!
          return (
            <li key={r.id} className="relative flex min-w-0 flex-col gap-3 rounded-[18px] border border-line bg-card p-4 transition-colors hover:bg-hover">
              <button
                type="button"
                disabled={busy}
                aria-label={t('lib.launch', { name: inst.name })}
                title={t('lib.launch', { name: inst.name })}
                onClick={() => void run(inst)}
                className="absolute inset-0 rounded-[18px] disabled:cursor-default"
              />
              <div className="pointer-events-none relative flex items-start justify-between">
                <ProfileIcon inst={inst} size={40} />
                <div className="pointer-events-auto -mt-1 -mr-1">
                  <CardMenu label={t('lib.cardMenu')} items={[{ label: t('lib.removeRecent'), run: () => void setSettings({ recent: removeRecent(settings.recent, r.id) }) }]} />
                </div>
              </div>
              <div className="pointer-events-none relative min-w-0">
                <div className="truncate text-[14px] font-semibold">{inst.name}</div>
                <div className="truncate text-[12px] text-muted">{profileLine(inst)}</div>
                <div className="truncate text-[11.5px] text-muted/80">{launchedAt(r.at, now, settings.language)}</div>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/* ---------- quick search (Ctrl+K) ---------- */

const OPEN_EVENT = 'applelauncher:search'
/** Opens the quick search from anywhere (the magnifier in the title bar). */
export const openQuickSearch = () => window.dispatchEvent(new Event(OPEN_EVENT))

export function SearchButton({ compact = false }: { compact?: boolean }) {
  const { t } = useApp()
  return (
    // looks like a sidebar item: same height, radius, muted colour and icon weight as the navigation below it
    <button type="button" onClick={openQuickSearch} aria-label={t('search.open')} title={t('search.open')} aria-keyshortcuts="Control+K" className={cx('group flex h-11 w-full items-center gap-3.5 rounded-[12px] text-[14px] text-muted transition-colors duration-150 hover:bg-hover hover:text-fg', compact ? 'justify-center' : 'px-4')}>
      <Search size={18} strokeWidth={1.6} aria-hidden />
      {!compact && <span className="flex-1 text-left">{t('common.search')}</span>}
      {!compact && <span aria-hidden className="text-[11px] tracking-[0.02em] opacity-60 transition-opacity group-hover:opacity-100">Ctrl K</span>}
    </button>
  )
}

type Hit =
  | { kind: 'profile'; key: string; inst: Instance; at?: number }
  | { kind: 'page'; key: string; page: Page }
  | { kind: 'faq'; key: string; n: number; q: string; a: string }
  | { kind: 'query'; key: string; q: string }
  | { kind: 'cmd'; key: string; label: string; run: () => void; icon: typeof Search }
  | { kind: 'mod'; key: string; hit: ModrinthHit }
  | { kind: 'user'; key: string; user: ForumAuthor }

const RECENT_KEY = 'al-search-recent'
const recentQueries = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 5) : []
  } catch {
    return []
  }
}
const rememberQuery = (q: string) => {
  const v = q.trim()
  if (v.length < 2) return
  localStorage.setItem(RECENT_KEY, JSON.stringify([v, ...recentQueries().filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 5)))
}

const SEARCH_PAGES: { page: Page; icon: typeof Search }[] = ([
  { page: 'home', icon: Home }, { page: 'packs', icon: Layers }, { page: 'versions', icon: Layers }, { page: 'mods', icon: Boxes },
  { page: 'servers', icon: Server }, { page: 'hosting', icon: ServerCog }, { page: 'friends', icon: Users }, { page: 'skins', icon: Shirt },
  { page: 'screenshots', icon: ImageIcon }, { page: 'cosmetics', icon: Sparkles }, { page: 'settings', icon: Settings2 },
  { page: 'profile', icon: CircleUserRound }, { page: 'forum', icon: MessagesSquare }, { page: 'builder', icon: Hammer }
] as { page: Page; icon: typeof Search }[]).filter((x) => pageOn(x.page))

/**
 * One box for everything: profiles (Enter starts the game), launcher sections, and the questions from the documentation
 * with their answers right here. With an empty line it lists the recent launches, so Ctrl+K → Enter repeats the last one.
 */
export function QuickSearch() {
  const { instances, settings, t, go, attempt, selected, setSettings, toast } = useApp()
  const [mods, setMods] = useState<ModrinthHit[]>([])
  const [people, setPeople] = useState<ForumAuthor[]>([])
  const { guard, dialog: guardDialog } = useInstallGuard()
  const { busy, run } = useLaunchProfile()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const show = () => {
      setQuery('')
      setIndex(0)
      setOpen(true)
    }
    // the physical K key, so Ctrl+K also works with the Russian layout (Ctrl+Л)
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK') {
        e.preventDefault()
        show()
      }
    }
    addEventListener('keydown', key)
    addEventListener(OPEN_EVENT, show)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener(OPEN_EVENT, show)
    }
  }, [])

  // mods for the selected modpack, from Modrinth, while typing (not for vanilla packs)
  const modTarget = selected && selected.loader !== 'vanilla' ? selected : undefined
  useEffect(() => {
    setMods([])
    const q = query.trim()
    if (!open || !modTarget || q.length < 3) return
    let live = true
    const timer = setTimeout(() => {
      api.mods.search(q, modTarget.id, 'mod', 0, true).then((r) => live && setMods(r.hits.slice(0, 4)), () => undefined)
    }, 350)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, open, modTarget?.id])

  // players of applelauncher.site by nickname (or Minecraft name)
  useEffect(() => {
    setPeople([])
    const q = query.trim()
    if (!open || q.length < 2 || q.length > 20) return
    let live = true
    const timer = setTimeout(() => void api.account.findUsers(q).then((r) => live && setPeople(r.users.slice(0, 4)), () => undefined), 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, open])

  const commands = useMemo(() => [
    { key: 'c-dark', label: t('search.cmdDark'), words: 'тема тёмная темная dark theme', icon: Moon, run: () => void setSettings({ theme: 'dark' }) },
    { key: 'c-light', label: t('search.cmdLight'), words: 'тема светлая light theme', icon: Sun, run: () => void setSettings({ theme: 'light' }) },
    ...instances.map((i) => ({ key: 'c-f' + i.id, label: t('search.cmdFolder', { name: i.name }), words: `папка открыть folder open ${i.name}`, icon: FolderOpen, run: () => void attempt(() => api.instances.open(i.id)) }))
  ], [instances, t, setSettings, attempt])

  const ids = useMemo(() => new Set(instances.map((i) => i.id)), [instances])
  const byId = useMemo(() => new Map(instances.map((i) => [i.id, i])), [instances])
  const faq = settings.language === 'en' ? FAQ_EN : FAQ_RU
  const empty = !query.trim()
  const groups = useMemo(() => {
    const out: { title: string; hits: Hit[] }[] = []
    if (empty) {
      const recent = existing(settings.recent, ids, (r) => r.id).map((r): Hit => ({ kind: 'profile', key: 'p' + r.id, inst: byId.get(r.id)!, at: r.at }))
      if (recent.length) out.push({ title: t('search.recent'), hits: recent })
      const qs = recentQueries().map((q): Hit => ({ kind: 'query', key: 'q' + q, q }))
      if (qs.length) out.push({ title: t('search.recentQueries'), hits: qs })
      return out
    }
    const profiles = searchByName(instances, query).slice(0, 6).map((inst): Hit => ({ kind: 'profile', key: 'p' + inst.id, inst }))
    const pages = rankText(SEARCH_PAGES, query, (x) => t(`nav.${x.page}`), () => '', 4).map((x): Hit => ({ kind: 'page', key: 'g' + x.page, page: x.page }))
    const help = rankText(faq, query, (x) => x[2], (x) => x[3], 6).map((x): Hit => ({ kind: 'faq', key: 'f' + x[0], n: x[0], q: x[2], a: x[3] }))
    if (profiles.length) out.push({ title: t('search.results'), hits: profiles })
    if (pages.length) out.push({ title: t('search.pages'), hits: pages })
    const cmds = rankText(commands, query, (x) => x.label, (x) => x.words, 3).map((x): Hit => ({ kind: 'cmd', key: x.key, label: x.label, run: x.run, icon: x.icon }))
    if (cmds.length) out.push({ title: t('search.commands'), hits: cmds })
    if (help.length) out.push({ title: t('search.help'), hits: help })
    if (people.length) out.push({ title: t('search.people'), hits: people.map((u): Hit => ({ kind: 'user', key: 'u' + u.id, user: u })) })
    if (mods.length && modTarget) out.push({ title: t('search.mods', { name: modTarget.name }), hits: mods.map((m): Hit => ({ kind: 'mod', key: 'm' + m.project_id, hit: m })) })
    return out
  }, [empty, query, instances, settings.recent, ids, byId, faq, t, commands, mods, modTarget, people])
  const flat = groups.flatMap((g) => g.hits)
  const sel = Math.min(index, Math.max(flat.length - 1, 0))

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${sel}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const choose = (h?: Hit) => {
    if (!h) return
    if (h.kind === 'query') {
      setQuery(h.q)
      setIndex(0)
      return
    }
    rememberQuery(query)
    if (h.kind === 'cmd') {
      setOpen(false)
      return h.run()
    }
    if (h.kind === 'user') {
      setOpen(false)
      openUser(h.user.id)
      return go('profile')
    }
    if (h.kind === 'mod') {
      const target = modTarget
      if (!target) return
      setOpen(false)
      void attempt(async () => {
        if (!(await guard(target.id, h.hit.project_id, h.hit.source ?? 'modrinth'))) return
        await api.mods.install(target.id, h.hit.project_id, h.hit.source ?? 'modrinth')
        toast(t('search.modInstalled', { mod: h.hit.title, name: target.name }))
      })
      return
    }
    if (h.kind === 'profile') {
      if (busy) return
      setOpen(false)
      return void run(h.inst)
    }
    setOpen(false)
    if (h.kind === 'page') return go(h.page)
    void attempt(() => api.app.openLink(`${docsUrl(settings.language === 'en' ? 'en' : 'ru')}#q-${h.n}`))
  }
  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex(moveSelection(sel, e.key === 'ArrowDown' ? 1 : -1, flat.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(flat[sel])
    }
  }
  const now = Date.now()
  const enterHint = (h: Hit) => t(h.kind === 'profile' ? 'search.doLaunch' : h.kind === 'page' || h.kind === 'cmd' || h.kind === 'user' ? 'search.doOpen' : h.kind === 'mod' ? 'search.doInstall' : h.kind === 'query' ? 'search.doSearch' : 'search.doDocs')
  let i = -1

  return (
    <>
    {guardDialog}
    <Modal open={open} onClose={() => setOpen(false)} title={t('search.title')} width={640}>
      <div className="flex h-12 items-center gap-2.5 rounded-[14px] border border-line bg-card px-4 transition-colors focus-within:border-accent/60">
        <Search size={17} className="shrink-0 text-muted" aria-hidden />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={onKey}
          placeholder={t('search.placeholder')}
          aria-label={t('search.placeholder')}
          aria-controls="quick-search-list"
          aria-activedescendant={flat.length ? `qs-${sel}` : undefined}
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
        />
        {query && <button type="button" onClick={() => setQuery('')} className="rounded-[6px] px-1.5 text-[11px] text-muted hover:text-fg">Esc</button>}
      </div>
      {flat.length === 0 ? (
        <div className="px-2 py-8 text-center">
          <p className="text-[13px] text-muted">{t(empty ? 'search.noRecent' : 'search.empty')}</p>
          {empty && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {[t('search.try1'), t('search.try2'), t('search.try3')].map((x) => (
                <button key={x} type="button" onClick={() => setQuery(x)} className="rounded-full border border-line px-3 py-1.5 text-[12px] transition-colors hover:bg-hover">{x}</button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div ref={list} id="quick-search-list" role="listbox" aria-label={t('search.title')} className="mt-2 flex max-h-[420px] flex-col overflow-y-auto">
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <div className="mt-2 mb-1 px-2 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{g.title}</div>
              {g.hits.map((h) => {
                i += 1
                const n = i
                const on = n === sel
                const Icon = h.kind === 'page' ? SEARCH_PAGES.find((x) => x.page === h.page)!.icon : h.kind === 'cmd' ? h.icon : h.kind === 'query' ? History : h.kind === 'mod' ? Boxes : CircleHelp
                return (
                  <div
                    key={h.key}
                    id={`qs-${n}`}
                    data-index={n}
                    role="option"
                    aria-selected={on}
                    onMouseMove={() => n !== sel && setIndex(n)}
                    onClick={() => choose(h)}
                    className={cx('flex cursor-pointer gap-3 rounded-[12px] px-3 py-2 transition-colors', on ? 'bg-press' : 'hover:bg-hover')}
                  >
                    {h.kind === 'profile' ? <ProfileIcon inst={h.inst} size={34} /> : h.kind === 'user' ? <SiteAvatar user={{ id: h.user.id, nick: h.user.nick ?? '', avatar: h.user.avatar ?? 0, frame: h.user.frame }} size={34} /> : h.kind === 'mod' && h.hit.icon_url ? <img src={h.hit.icon_url} alt="" loading="lazy" className="size-[34px] shrink-0 rounded-[10px] border border-line object-cover" /> : <span className={cx('grid size-[34px] shrink-0 place-items-center rounded-[10px] border border-line', on ? 'text-accent' : 'text-muted')}><Icon size={16} aria-hidden /></span>}
                    <span className="min-w-0 flex-1 self-center">
                      <span className="block truncate text-[14px] font-semibold">{h.kind === 'profile' ? h.inst.name : h.kind === 'user' ? h.user.nick : h.kind === 'page' ? t(`nav.${h.page}`) : h.kind === 'cmd' ? h.label : h.kind === 'mod' ? h.hit.title : h.q}</span>
                      {h.kind === 'faq' ? (
                        // the answer opens under the selected question, so most questions never need the browser
                        <span className={cx('block text-[12.5px] leading-snug text-muted', on ? 'mt-1 whitespace-normal' : 'truncate')}>{h.a}</span>
                      ) : (
                        <span className="block truncate text-[12px] text-muted">{h.kind === 'profile' ? (h.at ? launchedAt(h.at, now, settings.language) : profileLine(h.inst)) : h.kind === 'user' ? (h.user.mc ? `Minecraft: ${h.user.mc}` : t('search.player')) : h.kind === 'mod' ? h.hit.description : h.kind === 'cmd' ? t('search.command') : h.kind === 'query' ? t('search.again') : t('search.section')}</span>
                      )}
                    </span>
                    {on && <kbd className="shrink-0 self-center rounded-[6px] border border-line px-1.5 py-px font-mono text-[10px] text-muted" title={enterHint(h)}>Enter</kbd>}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 flex items-center justify-between gap-3 px-1 text-[11px] text-muted">
        <span>{t('search.keys')}</span>
        {flat[sel] && <span>Enter — {enterHint(flat[sel])}</span>}
      </p>
    </Modal>
    </>
  )
}
