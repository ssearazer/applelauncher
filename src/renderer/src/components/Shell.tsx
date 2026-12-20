import { AnimatePresence, motion } from 'framer-motion'
import { pageOn, brand } from '../brand'
import { Hammer, Blocks, Boxes, CircleUserRound, MessagesSquare, Users, Lock, Sparkles, Copy, ExternalLink, Home, Images, Layers, LogIn, PanelLeftClose, PanelLeftOpen, Plus, Server, ServerCog, Settings, Shirt, Trash2, UserRound, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, formatBytes, useApp, type Page } from '../state'
import { Button, IconButton, Input, Modal, Progress, cx } from '../ui'
import { Avatar } from './Avatar'
import { SiteAvatar } from './SiteUser'
import type { SiteProfile } from '../../../shared/types'
import { SearchButton } from './Library'
import iconUrl from '../assets/icon.svg'

export function AppIcon({ size = 22 }: { size?: number }) {
  return <img src={iconUrl} width={size} height={size} alt="" draggable={false} />
}

const RANK_STYLE = { moder: 'border-[#64d2ff]/60 text-[#64d2ff]', helper: 'border-[#30d158]/60 text-[#30d158]', tester: 'border-[#bf5af2]/60 text-[#bf5af2]' } as const

/** Own applelauncher.site profile while an account is linked: reloaded on sign-in or sign-out and when the window comes back to focus (a new avatar uploaded on the site). */
export function useSiteProfile() {
  const [p, setP] = useState<SiteProfile | null>(null)
  useEffect(() => {
    let last = 0
    const load = () => {
      last = Date.now()
      void api.account.get().then((a) => (a ? api.account.profile().then(setP) : setP(null))).catch(() => undefined)
    }
    const onFocus = () => Date.now() - last > 60_000 && load()
    load()
    window.addEventListener('al-site-account', load)
    window.addEventListener('focus', onFocus)
    return () => {
      window.removeEventListener('al-site-account', load)
      window.removeEventListener('focus', onFocus)
    }
  }, [])
  return p
}

const IS_MAC = (window as unknown as { platform?: string }).platform === 'darwin'

type GroupKey = 'home' | 'packs' | 'servers' | 'community' | 'builder'
/** Five buttons in the menu; the rest of the pages are tabs inside their section. */
const GROUPS: { key: GroupKey; icon: typeof Home; pages: Page[] }[] = [
  { key: 'home', icon: Home, pages: ['home'] },
  { key: 'packs', icon: Layers, pages: ['packs', 'mods'] },
  { key: 'servers', icon: Server, pages: ['servers', 'hosting'] },
  { key: 'community', icon: Users, pages: ['friends', 'forum', 'profile', 'cosmetics'] },
  { key: 'builder', icon: Hammer, pages: ['builder'] }
]
export const TAB_ICONS: Partial<Record<Page, typeof Home>> = { packs: Layers, mods: Boxes, servers: Server, hosting: ServerCog, friends: Users, forum: MessagesSquare, profile: CircleUserRound, cosmetics: Sparkles }
/** pages without a tab of their own (opened from inside a page) light up the tab they belong to */
const PARENT: Partial<Record<Page, Page>> = { versions: 'packs', screenshots: 'packs', themes: 'cosmetics' }
const groupOf = (page: Page) => GROUPS.find((g) => g.pages.includes(PARENT[page] ?? page))
/** the last tab opened in each section: the menu button brings the player back to it */
const lastTab: Partial<Record<GroupKey, Page>> = {}
/** The menu buttons a launcher shows: a section is hidden when none of its pages is on. `id` is the page the button opens. */
export function navItems(): { id: Page; key: GroupKey; icon: typeof Home; label: `nav.${GroupKey}` }[] {
  return GROUPS.flatMap((g) => {
    const on = g.pages.filter(pageOn)
    if (!on.length) return []
    const last = lastTab[g.key]
    return [{ id: last && on.includes(last) ? last : on[0], key: g.key, icon: g.icon, label: `nav.${g.key}` as const }]
  })
}
/** the section a page belongs to (its menu button lights up) */
export const sectionOf = (page: Page): GroupKey | Page => groupOf(page)?.key ?? page
/** The tabs of the open section, when it has more than one page switched on. */
export function sectionTabs(page: Page): Page[] {
  const g = groupOf(page)
  const on = g ? g.pages.filter(pageOn) : []
  if (g && on.includes(PARENT[page] ?? page)) lastTab[g.key] = PARENT[page] ?? page
  return on.length > 1 ? on : []
}
const PAGES: Page[] = (['home', 'versions', 'mods', 'packs', 'servers', 'hosting', 'friends', 'skins', 'screenshots', 'settings', 'cosmetics', 'profile', 'forum', 'builder', 'themes'] as Page[]).filter(pageOn)
export function Sidebar({ rail = false }: { rail?: boolean }) {
  const { page, go, t, account, dialogs, supporter, settings, setSettings } = useApp()
  // the icon rail of a made launcher is always narrow
  const compact = rail || settings.sidebarCompact
  const section = sectionOf(page)
  const site = useSiteProfile()
  // friend requests waiting for an answer; a click on the system notice opens Friends
  const [requests, setRequests] = useState(0)
  useEffect(() => {
    const offReq = api.friends.onRequests(setRequests)
    const offNav = api.app.onNav((p) => {
      if (PAGES.includes(p as Page)) go(p as Page)
    })
    return () => {
      offReq()
      offNav()
    }
  }, [go])
  return (
    <aside data-ui="sidebar" data-compact={compact ? 'true' : 'false'} className={cx('flex shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200', compact ? 'w-[76px]' : 'w-[228px]')}>
      {/* macOS: the window buttons sit here, so the logo moves under them */}
      {IS_MAC && <div className="drag h-[38px] shrink-0" />}
      <div className={cx('drag flex items-center gap-3', compact ? 'justify-center px-2' : 'px-5', IS_MAC ? 'h-[40px]' : 'h-[60px]')}>
        {!compact && (brand?.icon ? <img src={brand.icon} width={26} height={26} alt="" draggable={false} className="rounded-[6px]" /> : <AppIcon size={26} />)}
        {!compact && <span className="flex-1 truncate text-[15px] font-semibold tracking-[-0.01em]">{brand?.name ?? 'AppleLauncher'}</span>}
        {!rail && <button type="button" onClick={() => void setSettings({ sidebarCompact: !compact })} aria-label={t(compact ? 'nav.expand' : 'nav.collapse')} title={t(compact ? 'nav.expand' : 'nav.collapse')} className="side-toggle no-drag grid size-8 shrink-0 place-items-center rounded-[9px] text-muted transition-[background-color,color,transform] duration-150 hover:bg-hover hover:text-fg active:scale-[0.86]">
          {/* keyed by state: each press replays the flip, and the panel stripe slides the way the sidebar goes */}
          <span key={compact ? 'open' : 'close'} className={cx('side-toggle-ico grid place-items-center', compact ? 'to-open' : 'to-close')}>
            {compact ? <PanelLeftOpen size={17} strokeWidth={1.6} aria-hidden /> : <PanelLeftClose size={17} strokeWidth={1.6} aria-hidden />}
          </span>
        </button>}
        {rail && (brand?.icon ? <img src={brand.icon} width={28} height={28} alt="" draggable={false} className="rounded-[7px]" /> : <AppIcon size={28} />)}
      </div>
      <div className="px-3 pt-3">
        <SearchButton compact={compact} />
        <div className="mx-4 mt-2 border-t border-line" />
      </div>
      <nav aria-label={t('nav')} data-ui="nav" className="flex flex-1 flex-col gap-1 px-3 pt-2">
        {navItems().map(({ id, key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => go(id)}
            aria-current={section === key ? 'page' : undefined}
            aria-label={compact ? t(label) : undefined}
            title={compact ? t(label) : undefined}
            className={cx('relative flex h-11 items-center gap-3.5 rounded-[12px] text-[14px] transition-colors duration-150', compact ? 'justify-center' : 'px-4', section === key ? 'text-fg' : 'text-muted hover:bg-hover hover:text-fg')}
          >
            {section === key && <motion.span layoutId="nav" transition={{ type: 'spring', stiffness: 550, damping: 45 }} className="absolute inset-0 rounded-[12px] bg-press" />}
            <Icon size={18} strokeWidth={1.6} className="relative" aria-hidden />
            {!compact && <span className="relative">{t(label)}</span>}
            {key === 'community' && requests > 0 && (
              <span className={cx(compact ? 'absolute top-1 right-3' : 'relative ml-auto', 'grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#ff453a] px-1 text-[11px] font-semibold text-white')} aria-label={t('friends.requestsN', { n: requests })}>
                {requests}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="m-3">
      <div className={cx('flex items-center gap-1', compact && 'flex-col')}>
      {/* the card opens skins (accounts are switched there); without an account it signs in */}
      <button onClick={() => (account ? go('skins') : dialogs.setAccounts(true))} aria-current={page === 'skins' ? 'page' : undefined} className={cx('flex min-w-0 items-center gap-3 rounded-[14px] text-left transition-colors hover:bg-hover', compact ? 'justify-center p-1.5' : 'flex-1 p-2.5', page === 'skins' && 'bg-press')} aria-label={account ? t('nav.skins') : t('accounts.manage')}>
        {site?.id && site.avatar ? <SiteAvatar user={{ id: site.id, nick: site.nick ?? '', avatar: site.avatar, frame: site.frame }} size={34} /> : account ? <Avatar accountId={account.id} skinUrl={account.skinUrl} name={account.name} size={34} /> : <div className="grid size-[34px] place-items-center rounded-[8px] border border-line text-muted"><UserRound size={16} /></div>}
        {!compact && <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="text-[14px] leading-tight font-semibold break-all">{account?.name ?? t('accounts.none')}</span>
          </div>
          {/* the badge sits on the second line and the text wraps instead of being cut */}
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {site?.owner ? (
                <span className="shrink-0 rounded-full border border-[#ffd60a]/60 bg-[#ffd60a]/15 px-1.5 py-px text-[10px] font-semibold tracking-[0.02em] text-[#ffd60a]">{t('badge.owner')}</span>
              ) : site?.mod ? (
                <span className="shrink-0 rounded-full border border-[#ff453a]/60 bg-[#ff453a]/15 px-1.5 py-px text-[10px] font-semibold tracking-[0.02em] text-[#ff6961]">Admin</span>
              ) : site?.rank ? (
                <span className={cx('shrink-0 rounded-full border px-1.5 py-px text-[10px] font-semibold tracking-[0.02em]', RANK_STYLE[site.rank])}>{t(`badge.${site.rank}`)}</span>
              ) : (
                supporter.active && <span title={t('sup.active')} className="shrink-0 rounded-full border border-accent/50 px-1.5 py-px text-[10px] font-semibold tracking-[0.02em] text-accent">{t('sup.badge')}</span>
              )}
            <span className="text-[12px] leading-tight text-muted">{account ? t(account.offline ? 'accounts.offline' : account.valid ? 'accounts.licensed' : 'accounts.expired') : t('accounts.signInHint')}</span>
          </div>
        </div>}
      </button>
      <IconButton label={t('nav.settings')} title={t('nav.settings')} aria-current={page === 'settings' ? 'page' : undefined} onClick={() => go('settings')} className={cx('shrink-0', page === 'settings' && 'bg-press text-fg')}>
        <Settings size={18} strokeWidth={1.6} />
      </IconButton>
      </div>
      </div>
    </aside>
  )
}

/** Top strip: drag region plus a live indicator for background work. Native caption buttons sit on its right. */
export function TitleBar({ left, className }: { left?: ReactNode; className?: string } = {}) {
  const { launch, jobs, t, attempt } = useApp()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const running = Object.values(jobs).filter((j) => !j.done)
  const busy = ['preparing', 'downloading', 'verifying', 'launching'].includes(launch.phase)
  const label = busy ? t(`phase.${launch.phase}`) + (launch.detail ? ` — ${launch.detail}` : '') : running[0]?.title
  const value = busy ? launch.progress : running[0]?.progress

  useEffect(() => {
    if (!label) setOpen(false)
  }, [label])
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
    <div className={cx('drag relative z-10 flex h-11 shrink-0 items-center justify-end', IS_MAC ? 'pr-4' : 'pr-[150px]', className)}>
      {left && <div className="flex min-w-0 flex-1 items-center self-stretch">{left}</div>}
      <AnimatePresence>
        {label && (
          <motion.div ref={root} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="no-drag relative z-50 w-64">
            <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={t('downloads.title')} className="flex w-full flex-col gap-1 rounded-[8px] px-2 py-1 text-left transition-colors hover:bg-hover">
              <span className="flex w-full justify-between gap-2 text-[11px] text-muted">
                <span className="truncate">{label}</span>
                {value !== undefined && <span>{Math.round(value * 100)}%</span>}
              </span>
              <Progress value={value} />
            </button>
            <AnimatePresence>
              {open && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.16 }}
                  className="glass absolute right-0 top-full z-50 mt-2 w-[360px] rounded-[16px] border border-line p-4 shadow-2xl"
                  role="dialog" aria-label={t('downloads.title')}
                >
                  {busy && (
                    <>
                      <div className="mb-1 flex items-baseline justify-between gap-3">
                        <span className="truncate text-[13px] font-semibold">{t(`phase.${launch.phase}`)}{launch.detail ? ` — ${launch.detail}` : ''}</span>
                        {value !== undefined && <span className="text-[12px] text-muted">{Math.round(value * 100)}%</span>}
                      </div>
                      <Progress value={value} />
                      <div className="mt-1.5 flex justify-between text-[11px] text-muted">
                        <span>{launch.totalBytes ? `${formatBytes(launch.doneBytes ?? 0)} / ${formatBytes(launch.totalBytes)}` : ''}</span>
                        <span>{launch.filesDone ? t('downloads.filesDone', { n: launch.filesDone }) : ''}</span>
                      </div>
                      <ul className="mt-3 max-h-[260px] space-y-2 overflow-y-auto">
                        {(launch.files ?? []).map((f) => (
                          <li key={f.name}>
                            <div className="flex justify-between gap-3 text-[12px]">
                              <span className="truncate" title={f.name}>{/^[0-9a-f]{40}$/.test(f.name) ? t('downloads.asset', { id: f.name.slice(0, 8) }) : f.name}</span>
                              <span className="shrink-0 text-muted">{f.total ? formatBytes(f.total) : ''}</span>
                            </div>
                            <Progress value={f.total ? f.done / f.total : undefined} className="mt-1 h-[3px]" />
                          </li>
                        ))}
                        {!launch.files?.length && <li className="text-[12px] text-muted">{t('downloads.waiting')}</li>}
                      </ul>
                      <Button size="sm" className="mt-3 w-full" onClick={() => attempt(() => api.launch.cancel())}>{t('common.cancel')}</Button>
                    </>
                  )}
                  {running.length > 0 && (
                    <ul className={cx('space-y-2.5', busy && 'mt-4 border-t border-line pt-3')}>
                      {running.map((j) => (
                        <li key={j.id}>
                          <div className="flex justify-between gap-3 text-[12px]">
                            <span className="truncate" title={j.title}>{j.title}</span>
                            {j.progress !== undefined && <span className="shrink-0 text-muted">{Math.round(j.progress * 100)}%</span>}
                          </div>
                          <Progress value={j.progress} className="mt-1 h-[3px]" />
                        </li>
                      ))}
                    </ul>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function AccountsDialog() {
  const { dialogs, accounts, account, setSettings, reloadAccounts, attempt, t, toast } = useApp()
  const [waiting, setWaiting] = useState(false)
  const [nick, setNick] = useState('')
  const nickOk = /^[A-Za-z0-9_]{3,16}$/.test(nick)
  const addOffline = async () => {
    const acc = await attempt(() => api.accounts.addOffline(nick))
    if (acc) {
      setNick('')
      await reloadAccounts()
      await setSettings({ selectedAccount: acc.id })
    }
  }
  const login = async () => {
    setWaiting(true)
    const acc = await attempt(() => api.accounts.login())
    setWaiting(false)
    if (acc) {
      await reloadAccounts()
      await setSettings({ selectedAccount: acc.id })
      toast(t('accounts.welcome', { name: acc.name }))
    }
  }
  return (
    <Modal open={dialogs.accounts} onClose={() => dialogs.setAccounts(false)} title={t('accounts.title')}>
      <div className="flex flex-col gap-1.5">
        {accounts.map((a) => (
          <div key={a.id} className={cx('flex items-center gap-3 rounded-[14px] border p-2.5 transition-colors', a.id === account?.id ? 'border-accent/50 bg-hover' : 'border-line')}>
            <button className="flex flex-1 items-center gap-3 text-left" onClick={() => setSettings({ selectedAccount: a.id })} aria-pressed={a.id === account?.id}>
              <Avatar accountId={a.id} skinUrl={a.skinUrl} name={a.name} size={36} />
              <div>
                <div className="text-[13px] font-medium">{a.name}</div>
                <div className="text-[12px] text-muted">{t(a.offline ? 'accounts.offline' : a.valid ? 'accounts.licensed' : 'accounts.expired')}</div>
              </div>
            </button>
            <IconButton label={t('accounts.signOut')} onClick={async () => { await attempt(() => api.accounts.logout(a.id)); await reloadAccounts() }}>
              <Trash2 size={15} />
            </IconButton>
          </div>
        ))}
        {accounts.length === 0 && <p className="py-2 text-[13px] text-muted">{t('accounts.empty')}</p>}
      </div>
      {brand?.auth !== 'offline' && (<>
      <Button variant="primary" className="mt-4 w-full" onClick={login} disabled={waiting}>
        {waiting ? t('accounts.waiting') : <><LogIn size={14} /> {accounts.length ? t('accounts.add') : t('accounts.signIn')}</>}
      </Button>
      {waiting && (
        <div className="mt-2">
          <div className="flex gap-2">
            <Button className="flex-1" onClick={async () => { if (await attempt(() => api.accounts.copyLoginLink())) toast(t('accounts.linkCopied')) }}><Copy size={14} /> {t('accounts.copyLink')}</Button>
            <Button className="flex-1" onClick={() => attempt(() => api.accounts.openLoginLink())}><ExternalLink size={14} /> {t('accounts.openLink')}</Button>
            <Button className="flex-1" onClick={() => attempt(() => api.accounts.cancelLogin())}><X size={14} /> {t('common.cancel')}</Button>
          </div>
          <p className="mt-2 text-[12px] text-muted">{t('accounts.linkHint')}</p>
        </div>
      )}
      <p className="mt-3 text-[12px] text-muted">{t('accounts.privacy')}</p>
      </>)}
      {brand?.auth !== 'microsoft' && (
      <div className={cx(brand?.auth === 'offline' ? 'mt-4' : 'mt-5 border-t border-line pt-4')}>
        <div className="text-[13px] font-medium">{t('accounts.offlineTitle')}</div>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (nickOk) void addOffline() }}>
          <Input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={16} placeholder={t('accounts.offlineNick')} aria-label={t('accounts.offlineNick')} className="flex-1" />
          <Button type="submit" disabled={!nickOk}>{t('accounts.offlineAdd')}</Button>
        </form>
        <p className="mt-2 text-[12px] text-muted">{t('accounts.offlineHint')}</p>
      </div>
      )}
    </Modal>
  )
}

export function LogDialog() {
  const { dialogs, t } = useApp()
  const [lines, setLines] = useState<string[]>([])
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!dialogs.logs) return
    void api.launch.logs().then(setLines)
    return api.launch.onLog((l) => setLines((all) => [...all.slice(-4999), l]))
  }, [dialogs.logs])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [lines])
  return (
    <Modal
      open={dialogs.logs}
      onClose={() => dialogs.setLogs(false)}
      title={t('logs.title')}
      width={820}
      footer={<><Button onClick={() => navigator.clipboard.writeText(lines.join('\n'))}>{t('logs.copy')}</Button><Button onClick={() => api.app.openLogs()}>{t('logs.folder')}</Button></>}
    >
      <div className="selectable h-[52vh] overflow-auto rounded-[12px] border border-line bg-bg p-3 font-mono text-[11.5px] leading-relaxed text-muted">
        {lines.length === 0 ? t('logs.empty') : lines.map((l, i) => <div key={i} className={cx('whitespace-pre-wrap', /ERROR|Exception|FATAL/.test(l) && 'text-fg')}>{l}</div>)}
        <div ref={end} />
      </div>
    </Modal>
  )
}

export function Toasts() {
  const { toasts } = useApp()
  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-50 flex w-80 flex-col gap-2" aria-live="polite">
      <AnimatePresence>
        {toasts.map((x) => (
          <motion.div
            key={x.id}
            layout
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.2 }}
            role={x.kind === 'error' ? 'alert' : 'status'}
            className={cx('glass pointer-events-auto rounded-[14px] border px-4 py-3 text-[13px] shadow-[var(--shadow-pop)]', x.kind === 'error' ? 'border-fg/40' : 'border-line')}
          >
            {x.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export const AddIcon = Plus

/** The tabs of a section (Сборки · Дополнения, Друзья · Форум · Профиль · Косметика), over the page. */
export function SectionTabs() {
  const { page, go, t, supporter } = useApp()
  const tabs = sectionTabs(page)
  if (!tabs.length) return null
  const cur = tabs.find((p) => p === page) ?? PARENT[page] ?? page
  return (
    <div role="tablist" aria-label={t('nav')} data-ui="section-tabs" className="mx-auto mb-5 flex max-w-[1800px] pt-1">
      <div className="flex gap-1 rounded-[12px] border border-line bg-surface p-1">
        {tabs.map((p) => {
          const Icon = TAB_ICONS[p] ?? Home
          return (
            <button key={p} type="button" role="tab" aria-selected={cur === p} onClick={() => go(p)}
              className={cx('relative flex h-8 items-center gap-2 rounded-[9px] px-3 text-[13px] transition-colors', cur === p ? 'text-fg' : 'text-muted hover:text-fg')}>
              {cur === p && <motion.span layoutId="section-tab" transition={{ type: 'spring', stiffness: 550, damping: 45 }} className="absolute inset-0 rounded-[9px] bg-press" />}
              <Icon size={15} strokeWidth={1.7} className="relative" aria-hidden />
              <span className="relative">{t(`nav.${p}` as 'nav.packs')}</span>
              {/* closed until a subscription: the page then shows what it gives */}
              {p === 'cosmetics' && !supporter.active && <Lock size={12} strokeWidth={1.8} className="relative" aria-label={t('cos.lockedHint')} />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
