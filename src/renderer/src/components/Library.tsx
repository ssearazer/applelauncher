import { AnimatePresence, Reorder, motion } from 'framer-motion'
import { MoreHorizontal, Search, Star } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { existing, launchedAt, moveSelection, removeRecent, searchByName, toggleFavorite } from '../../../shared/library'
import type { Instance } from '../../../shared/types'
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
                <div className="truncate text-[12px] text-muted">{launchedAt(r.at, now, settings.language)}</div>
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

export function SearchButton() {
  const { t } = useApp()
  return (
    // looks like a sidebar item: same height, radius, muted colour and icon weight as the navigation below it
    <button type="button" onClick={openQuickSearch} aria-label={t('search.open')} title={t('search.open')} aria-keyshortcuts="Control+K" className="group flex h-11 w-full items-center gap-3.5 rounded-[12px] px-4 text-[14px] text-muted transition-colors duration-150 hover:bg-hover hover:text-fg">
      <Search size={18} strokeWidth={1.6} aria-hidden />
      <span className="flex-1 text-left">{t('common.search')}</span>
      <span aria-hidden className="text-[11px] tracking-[0.02em] opacity-60 transition-opacity group-hover:opacity-100">Ctrl K</span>
    </button>
  )
}

/** Searches the whole library while typing; with an empty line it lists the recent launches, so Ctrl+K → Enter repeats the last one. */
export function QuickSearch() {
  const { instances, settings, t } = useApp()
  const { busy, run } = useLaunchProfile()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLUListElement>(null)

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

  const ids = useMemo(() => new Set(instances.map((i) => i.id)), [instances])
  const byId = useMemo(() => new Map(instances.map((i) => [i.id, i])), [instances])
  const empty = !query.trim()
  const recent = existing(settings.recent, ids, (r) => r.id)
  const items: { inst: Instance; at?: number }[] = empty ? recent.map((r) => ({ inst: byId.get(r.id)!, at: r.at })) : searchByName(instances, query).map((inst) => ({ inst }))
  const sel = Math.min(index, Math.max(items.length - 1, 0))

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${sel}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const launch = (inst?: Instance) => {
    if (!inst || busy) return
    setOpen(false)
    void run(inst)
  }
  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex(moveSelection(sel, e.key === 'ArrowDown' ? 1 : -1, items.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      launch(items[sel]?.inst)
    }
  }
  const now = Date.now()

  return (
    <Modal open={open} onClose={() => setOpen(false)} title={t('search.title')} width={560}>
      <div className="flex h-11 items-center gap-2.5 rounded-[12px] border border-line bg-card px-3.5 focus-within:border-accent/60">
        <Search size={16} className="shrink-0 text-muted" aria-hidden />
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
          aria-activedescendant={items.length ? `qs-${sel}` : undefined}
          className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted"
        />
      </div>
      <div className="mt-3 mb-1.5 px-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t(empty ? 'search.recent' : 'search.results')}</div>
      {items.length === 0 ? (
        <p className="px-1 py-6 text-center text-[13px] text-muted">{t(empty ? 'search.noRecent' : 'search.empty')}</p>
      ) : (
        <ul ref={list} id="quick-search-list" role="listbox" aria-label={t('search.results')} className="flex max-h-[340px] flex-col gap-1 overflow-y-auto">
          {items.map(({ inst, at }, i) => (
            <li
              key={inst.id}
              id={`qs-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === sel}
              onMouseMove={() => i !== sel && setIndex(i)}
              onClick={() => launch(inst)}
              className={cx('flex h-[54px] cursor-pointer items-center gap-3 rounded-[12px] px-3 transition-colors', i === sel ? 'bg-press' : 'hover:bg-hover')}
            >
              <ProfileIcon inst={inst} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold">{inst.name}</span>
                <span className="block truncate text-[12px] text-muted">{at ? launchedAt(at, now, settings.language) : profileLine(inst)}</span>
              </span>
              {i === sel && <kbd className="rounded-[6px] border border-line px-1.5 py-px font-mono text-[10px] text-muted">Enter</kbd>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 px-1 text-[11px] text-muted">{t('search.keys')}</p>
    </Modal>
  )
}
