// The other window frames a made launcher can have: tabs along the top, or a floating dock at the bottom.
// The sidebar and its narrow icon rail live in Shell.tsx.
import { motion } from 'framer-motion'
import { Search, Settings, UserRound } from 'lucide-react'
import { brand, pageOn } from '../brand'
import { useApp } from '../state'
import { cx } from '../ui'
import { Avatar } from './Avatar'
import { openQuickSearch } from './Library'
import { AppIcon, NAV, SECTION, TitleBar } from './Shell'

function Logo({ size = 24 }: { size?: number }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {brand?.icon ? <img src={brand.icon} width={size} height={size} alt="" draggable={false} className="rounded-[6px]" /> : <AppIcon size={size} />}
      <span className="truncate text-[15px] font-semibold tracking-[-0.01em]">{brand?.name ?? 'AppleLauncher'}</span>
    </span>
  )
}

/** The player's avatar: opens skins, or the sign-in window when there is no account yet. */
function AccountButton({ size = 30 }: { size?: number }) {
  const { account, go, dialogs, t, page } = useApp()
  return (
    <button type="button" onClick={() => (account ? go('skins') : dialogs.setAccounts(true))} aria-label={account ? t('nav.skins') : t('accounts.manage')} title={account?.name ?? t('accounts.none')}
      aria-current={page === 'skins' ? 'page' : undefined} className="no-drag grid shrink-0 place-items-center rounded-full transition-transform active:scale-90">
      {account ? <Avatar accountId={account.id} skinUrl={account.skinUrl} name={account.name} size={size} /> : <span className="grid place-items-center rounded-full border border-line text-muted" style={{ width: size, height: size }}><UserRound size={size / 2} /></span>}
    </button>
  )
}

const items = () => NAV.filter((n) => pageOn(n.id))

/** Tabs along the top of the window, next to the logo; the window buttons stay on the right. */
export function TopNav() {
  const { page, go, t } = useApp()
  const section = SECTION[page] ?? page
  const list = items()
  // with many sections only the open one keeps its name, the rest are icons (with a tooltip)
  const tight = list.length > 6
  return (
    <TitleBar
      className="h-[58px] border-b border-line bg-surface"
      left={
        <div className="flex min-w-0 flex-1 items-center gap-5 pl-5">
          <span className="shrink-0"><Logo /></span>
          <nav aria-label={t('nav')} className="look-top-nav no-drag flex min-w-0 items-center gap-1 overflow-x-auto">
            {list.map(({ id, icon: Icon }) => (
              <button key={id} type="button" onClick={() => go(id)} aria-current={section === id ? 'page' : undefined} title={t(`nav.${id}`)} aria-label={t(`nav.${id}`)}
                className={cx('relative flex h-9 shrink-0 items-center gap-2 rounded-[10px] px-3 text-[13px] transition-colors', section === id ? 'text-fg' : 'text-muted hover:text-fg')}>
                {section === id && <motion.span layoutId="topnav" transition={{ type: 'spring', stiffness: 550, damping: 45 }} className="absolute inset-0 rounded-[10px] bg-press" />}
                <Icon size={16} strokeWidth={1.7} className="relative" aria-hidden />
                {(!tight || section === id) && <span className="relative">{t(`nav.${id}`)}</span>}
              </button>
            ))}
          </nav>
          <div className="no-drag ml-auto flex shrink-0 items-center gap-1.5 pr-3">
            <button type="button" onClick={openQuickSearch} aria-label={t('search.open')} title={t('search.open')} className="grid size-9 place-items-center rounded-[10px] text-muted hover:bg-hover hover:text-fg"><Search size={17} strokeWidth={1.7} /></button>
            <button type="button" onClick={() => go('settings')} aria-label={t('nav.settings')} title={t('nav.settings')} aria-current={page === 'settings' ? 'page' : undefined} className={cx('grid size-9 place-items-center rounded-[10px] hover:bg-hover hover:text-fg', page === 'settings' ? 'bg-press text-fg' : 'text-muted')}><Settings size={17} strokeWidth={1.7} /></button>
            <AccountButton />
          </div>
        </div>
      }
    />
  )
}

/** The logo in the top strip, for the dock frame (the dock itself has no room for it). */
export function DockTitle() {
  return <TitleBar left={<div className="pl-5"><Logo size={22} /></div>} />
}

/** A floating dock at the bottom: icons with their names, like a phone's home screen. */
export function Dock() {
  const { page, go, t } = useApp()
  const section = SECTION[page] ?? page
  const cell = 'look-dock-item no-drag relative flex w-[68px] flex-col items-center gap-1 rounded-[14px] py-2 text-[11px] transition-colors hover:bg-hover'
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center">
      <nav aria-label={t('nav')} className="look-dock glass pointer-events-auto flex items-end gap-1 rounded-[22px] border border-line px-2 py-1.5">
        {items().map(({ id, icon: Icon }) => (
          <button key={id} type="button" onClick={() => go(id)} aria-current={section === id ? 'page' : undefined} className={cx(cell, section === id ? 'text-fg' : 'text-muted')}>
            <Icon size={21} strokeWidth={1.6} aria-hidden />
            <span className="max-w-full truncate">{t(`nav.${id}`)}</span>
            <span className="look-dock-dot absolute -bottom-0.5 size-1 rounded-full bg-accent" />
          </button>
        ))}
        <span className="mx-1 h-10 w-px self-center bg-line" />
        <button type="button" onClick={openQuickSearch} className={cx(cell, 'text-muted')}><Search size={21} strokeWidth={1.6} aria-hidden /><span>{t('common.search')}</span></button>
        <button type="button" onClick={() => go('settings')} aria-current={page === 'settings' ? 'page' : undefined} className={cx(cell, page === 'settings' ? 'text-fg' : 'text-muted')}>
          <Settings size={21} strokeWidth={1.6} aria-hidden /><span className="max-w-full truncate">{t('nav.settings')}</span><span className="look-dock-dot absolute -bottom-0.5 size-1 rounded-full bg-accent" />
        </button>
        <div className="flex w-[52px] items-center justify-center self-center"><AccountButton size={34} /></div>
      </nav>
    </div>
  )
}
