import { brand, useLook } from '../brand'
import { AppIcon } from '../components/Shell'
import { AnimatePresence, Reorder, motion } from 'framer-motion'
import { Blocks, Check, ChevronsDown, Clock, MoreHorizontal, Pencil, Play, Plus, Power, Search, Sparkles, SquareX, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type HomeLayout, type HomeSectionId, type QuickActionId } from '../../../shared/home-layout'
import { useAi } from '../ai-session'
import { Block } from '../components/Block'
import { CrashFix } from '../components/CrashFix'
import { HeroBackground } from '../components/HeroBackground'
import { HomePromoBanner } from '../components/PromoCards'
import { FavoriteStar, FavoritesSection, RecentSection, openQuickSearch } from '../components/Library'
import { launchedAt } from '../../../shared/library'
import { DropZone, EditItem, HomePanel, type EditorTab } from '../components/HomeEditor'
import { NewsSection, QuickSection, ScreenshotsSection, ServersSection, StatsSection, type HomeAction } from '../components/HomeWidgets'
import { ACTION_ICON, docsUrl } from '../components/home-meta'
import { InstanceDialog, LOADER_NAME } from '../components/InstanceDialog'
import { PackTile } from '../components/PackIcon'
import { RecapDialog } from '../components/Recap'
import { api, formatBytes, useApp } from '../state'
import { BrandLinks, BrandNews, ModeTiles, ServerPill, useBrandMode } from '../components/BrandHome'
import { Button, Empty, IconButton, Progress, cx } from '../ui'

function useDark() {
  const q = window.matchMedia('(prefers-color-scheme: dark)')
  const [dark, setDark] = useState(q.matches)
  useEffect(() => {
    const f = () => setDark(q.matches)
    q.addEventListener('change', f)
    return () => q.removeEventListener('change', f)
  }, [q])
  return dark
}

/** What the "More" menu offers, in groups. The rest of the actions live in "Quick actions" and in the extra button. */
const MENU: QuickActionId[][] = [['mods', 'ai'], ['folder', 'screenshots', 'logs', 'verify', 'export'], ['edit', 'new']]

/** Home: everything (AppleLauncher's) or, in a made launcher that wants it, one big Play button. */
export function Home() {
  return useLook().home === 'focus' ? <FocusHome /> : <FullHome />
}

function FullHome() {
  const { t, instances, selected, setSettings, settings, servers, account, launch, attempt, dialogs, go, toast, homeEdit, preflight } = useApp()
  const ai = useAi()
  const [dialog, setDialog] = useState<'new' | 'edit'>()
  const [editId, setEditId] = useState<string>()
  const [menu, setMenu] = useState(false)
  const menuRoot = useRef<HTMLDivElement>(null)
  const dark = useDark()

  // edit mode: the page is changed in a draft and only Save writes it to the settings
  const editing = homeEdit.active && !!selected
  const [draft, setDraft] = useState<HomeLayout>(settings.home)
  const [tab, setTab] = useState<EditorTab>('widgets')
  useEffect(() => {
    if (homeEdit.active) {
      setDraft(settings.home)
      setTab('widgets')
    }
    // the draft starts from the saved layout each time editing begins, not whenever the settings change
  }, [homeEdit.active]) // eslint-disable-line react-hooks/exhaustive-deps
  const layout = editing ? draft : settings.home

  const mine = launch.instanceId === selected?.id
  const busy = ['preparing', 'downloading', 'verifying', 'launching'].includes(launch.phase)
  const running = launch.phase === 'running'
  const otherBusy = (busy || running) && !mine

  useEffect(() => {
    if (!menu) return
    const down = (e: PointerEvent) => !menuRoot.current?.contains(e.target as Node) && setMenu(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    addEventListener('pointerdown', down)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('pointerdown', down)
      removeEventListener('keydown', key)
    }
  }, [menu])

  const openEdit = (id: string) => {
    setEditId(id)
    setDialog('edit')
  }
  const openMods = async (id: string) => {
    await setSettings({ selectedInstance: id })
    go('mods')
  }

  // "Play on the last server": the server joined last, with the profile it was joined with
  const lastServer = [...servers].filter((s) => s.lastPlayed).sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))[0]
  const serverMode = layout.primary === 'lastServer' && !!lastServer

  const play = async () => {
    if (!selected) return
    if (!account) return dialogs.setAccounts(true)
    if (!(await preflight(serverMode ? instances.find((i) => i.id === lastServer.lastInstance) ?? selected : selected))) return
    if (serverMode) {
      const inst = instances.find((i) => i.id === lastServer.lastInstance) ?? selected
      if (inst.id !== selected.id) await setSettings({ selectedInstance: inst.id })
      await attempt(() => api.launch.start(inst.id, lastServer.id))
      return
    }
    await attempt(() => api.launch.start(selected.id))
  }

  const label = mine && (busy || running) ? t(`phase.${launch.phase}`) : serverMode ? t('home.playServer', { name: lastServer.name }) : t('home.play')
  const progressText = mine && busy && launch.totalBytes ? `${formatBytes(launch.doneBytes ?? 0)} / ${formatBytes(launch.totalBytes)}` : undefined

  const modded = !!selected && selected.loader !== 'vanilla'
  const actions: Record<QuickActionId, HomeAction> = {
    folder: { run: () => selected && void attempt(() => api.instances.open(selected.id)), disabled: !selected },
    screenshots: { run: () => selected && void attempt(() => api.screenshots.folder(selected.id)), disabled: !selected },
    mods: { run: () => go('mods'), disabled: !modded },
    ai: { run: () => { if (selected) ai.setBaseId(selected.id); ai.openBuilder() }, disabled: !modded },
    logs: { run: () => dialogs.setLogs(true) },
    verify: { run: () => { if (selected) { toast(t('home.verifyStarted')); void attempt(() => api.launch.verify(selected.id)) } }, disabled: !selected || busy || running },
    export: { run: async () => { if (selected && (await attempt(() => api.instances.exportPack(selected.id)))) toast(t('packs.exported')) }, disabled: !selected },
    edit: { run: () => selected && openEdit(selected.id), disabled: !selected },
    new: { run: () => setDialog('new') },
    servers: { run: () => go('servers') },
    packs: { run: () => go('packs') },
    versions: { run: () => go('versions') },
    skins: { run: () => go('skins') },
    docs: { run: () => void attempt(() => api.app.openLink(docsUrl(settings.language))) }
  }

  /* ---------- the sections ---------- */

  const secondary = layout.secondary
  const SecondaryIcon = secondary !== 'menu' && secondary !== 'none' ? ACTION_ICON[secondary] : undefined

  const hero = selected && (
    <div>
      <section className="home-hero relative z-10 min-h-[264px] shrink-0 rounded-[28px] border border-line bg-card">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[28px]" aria-hidden>
          <HeroBackground />
          {/* keeps the text readable over any picture */}
          <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, color-mix(in srgb, var(--card) 78%, transparent) 0%, color-mix(in srgb, var(--card) 30%, transparent) 55%, transparent 100%)' }} />
        </div>
        <div className="relative flex min-h-[264px] flex-col justify-center px-10 py-8">
          <div className="flex items-center gap-3">
            {!selected.iconImage && (!selected.icon || selected.icon === 'block') ? <span className="grid size-9 place-items-center"><Block size={32} dark={dark} /></span> : <PackTile icon={selected.icon} image={selected.iconImage} size={36} />}
            <span className="text-[12px] font-semibold tracking-[0.08em] text-muted uppercase">{t('home.selected')}</span>
          </div>
          <h2 className="mt-3 max-w-[640px] truncate text-[44px] leading-[1.05] font-bold tracking-[-0.035em]">{selected.name}</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
            <span className="rounded-full border border-line bg-hover px-3 py-1 font-medium">Minecraft {selected.minecraft}</span>
            <span className="rounded-full border border-line bg-hover px-3 py-1 font-medium">{LOADER_NAME[selected.loader]}</span>
            {selected.lastPlayed ? <span className="flex items-center gap-1.5 px-1 text-muted"><Clock size={13} aria-hidden />{launchedAt(selected.lastPlayed, Date.now(), settings.language)}</span> : null}
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            {running ? (
              <>
                <Button className="h-[52px] rounded-[14px] px-5 text-[14px]" title={t('home.closeGameHint')} onClick={() => attempt(() => api.launch.close())}>
                  <SquareX size={16} /> {t('home.closeGame')}
                </Button>
                <Button className="h-[52px] rounded-[14px] px-5 text-[14px]" title={t('home.toTrayHint')} onClick={() => attempt(() => api.app.hideToTray())}>
                  <ChevronsDown size={16} /> {t('home.toTray')}
                </Button>
                <Button variant="primary" className="h-[52px] rounded-[14px] px-5 text-[14px] font-semibold" title={t('home.quitAllHint')} onClick={() => attempt(() => api.app.quitAll())}>
                  <Power size={16} /> {t('home.quitAll')}
                </Button>
              </>
            ) : (
              <>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  onClick={play}
                  disabled={busy}
                  className={cx('play-btn flex h-[52px] w-[232px] items-center justify-center gap-2.5 rounded-[14px] bg-accent px-7 text-[16px] font-semibold text-accent-fg transition-[opacity,box-shadow,transform] duration-200 hover:-translate-y-px', busy && 'cursor-default opacity-70')}
                >
                  {!busy && <Play size={17} fill="currentColor" aria-hidden className="shrink-0" />}
                  <span className="block truncate">{label}</span>
                </motion.button>
                {mine && busy && <IconButton label={t('common.cancel')} onClick={() => attempt(() => api.launch.cancel())} className="size-[52px] rounded-[14px]"><X size={18} /></IconButton>}
              </>
            )}

            {secondary === 'menu' && (
              <div ref={menuRoot} className="relative">
                <button
                  onClick={() => setMenu((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={menu}
                  aria-label={t('home.more')}
                  title={t('home.more')}
                  className="grid size-[52px] place-items-center rounded-[14px] border border-line bg-hover text-fg transition-colors hover:bg-press"
                >
                  <MoreHorizontal size={20} aria-hidden />
                </button>
                <AnimatePresence>
                  {menu && (
                    <motion.div
                      role="menu"
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.14 }}
                      className="glass absolute top-full left-0 z-30 mt-2 w-[240px] rounded-[16px] border border-line p-1.5 shadow-[var(--shadow-pop)]"
                    >
                      {MENU.map((g, gi) => (
                        <div key={gi} className={cx(gi > 0 && 'mt-1.5 border-t border-line pt-1.5')}>
                          {g.map((id) => {
                            const Icon = ACTION_ICON[id]
                            return (
                              <button
                                key={id}
                                role="menuitem"
                                disabled={actions[id].disabled}
                                onClick={() => { setMenu(false); actions[id].run() }}
                                className="flex h-9 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[13px] transition-colors hover:bg-hover disabled:opacity-40 disabled:hover:bg-transparent"
                              >
                                <Icon size={15} className="text-muted" aria-hidden />
                                <span className="truncate">{t(`home.act.${id}`)}</span>
                              </button>
                            )
                          })}
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
            {SecondaryIcon && secondary !== 'menu' && secondary !== 'none' && (
              <button
                onClick={actions[secondary].run}
                disabled={actions[secondary].disabled}
                aria-label={t(`home.act.${secondary}`)}
                title={t(`home.act.${secondary}`)}
                className="grid size-[52px] place-items-center rounded-[14px] border border-line bg-hover text-fg transition-colors hover:bg-press disabled:opacity-40 disabled:hover:bg-hover"
              >
                <SecondaryIcon size={20} aria-hidden />
              </button>
            )}
          </div>

          {running && <p className="mt-4 truncate text-[13px] text-muted">{t('home.running', { name: instances.find((i) => i.id === launch.instanceId)?.name ?? selected.name })}</p>}
          {mine && busy && (
            <div className="mt-4 flex max-w-[420px] flex-col gap-1.5">
              <div className="flex justify-between gap-3 text-[12px] text-muted">
                <span className="truncate">{launch.detail ?? t(`phase.${launch.phase}`)}</span>
                <span className="shrink-0">{progressText ?? (launch.progress !== undefined ? `${Math.round(launch.progress * 100)}%` : '')}</span>
              </div>
              <Progress value={launch.progress} />
            </div>
          )}
          {mine && launch.phase === 'error' && <p role="alert" className="mt-4 line-clamp-2 max-w-[520px] text-[12px] text-fg">{launch.error}</p>}
          {otherBusy && !running && <p className="mt-4 text-[12px] text-muted">{t('home.otherBusy')}</p>}
        </div>
      </section>

      {!running && !editing && <CrashFix inst={selected} crashed={mine && launch.phase === 'error'} onEdit={openEdit} />}
    </div>
  )

  const packs = selected && (
    <section aria-label={t('home.mine')} className="shrink-0">
      <div className="mb-4 flex items-center justify-between px-1">
        <h2 className="text-[26px] leading-tight font-bold tracking-[-0.025em]">{t('home.mine')}</h2>
        <IconButton label={t('instance.new')} onClick={() => setDialog('new')}><Plus size={18} /></IconButton>
      </div>
      <ul className="grid grid-cols-2 gap-3 min-[1700px]:grid-cols-3">
        {[...instances].sort((a, b) => (b.lastPlayed ?? b.created) - (a.lastPlayed ?? a.created)).map((i) => {
          const on = i.id === selected.id
          return (
            <li key={i.id} className={cx('group relative flex h-[76px] items-center gap-1 rounded-[20px] border bg-card pr-2.5 pl-4 transition-[transform,background-color,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-hover hover:shadow-[var(--shadow-pop)]', on ? 'border-accent/60 ring-1 ring-accent/30' : 'border-line')}>
              <button onClick={() => setSettings({ selectedInstance: i.id })} aria-pressed={on} aria-label={i.name} title={`${i.minecraft} · ${LOADER_NAME[i.loader]}`} className="absolute inset-0 rounded-[20px]" />
              <span className="pointer-events-none relative flex min-w-0 flex-1 items-center gap-3.5">
                {!i.iconImage && (!i.icon || i.icon === 'block') ? <span className="grid size-11 shrink-0 place-items-center"><Block size={38} dark={dark} /></span> : <PackTile icon={i.icon} image={i.iconImage} size={44} />}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[15.5px] font-semibold tracking-[-0.01em]">{i.name}</span>
                    {on && <span className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-px text-[10.5px] font-semibold text-accent-fg"><Check size={10} aria-hidden />{t('home.chosen')}</span>}
                  </span>
                  <span className="block truncate text-[12px] text-muted">{i.minecraft} · {LOADER_NAME[i.loader]}{i.lastPlayed ? ` · ${launchedAt(i.lastPlayed, Date.now(), settings.language)}` : ''}</span>
                </span>
              </span>
              {/* the extra buttons show on hover and keyboard focus, so the list stays calm */}
              <span className="relative flex items-center opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
                <IconButton label={t('instance.edit')} onClick={() => openEdit(i.id)}><Pencil size={16} /></IconButton>
                <IconButton label={t('nav.mods')} disabled={i.loader === 'vanilla'} onClick={() => void openMods(i.id)}><Blocks size={16} /></IconButton>
              </span>
              <FavoriteStar inst={i} className="relative" />
            </li>
          )
        })}
      </ul>
    </section>
  )

  const section = (id: HomeSectionId) => {
    switch (id) {
      case 'hero': return hero
      case 'quick': return <QuickSection ids={layout.quick} actions={actions} />
      case 'packs': return packs
      case 'servers': return <ServersSection />
      case 'news': return brand ? null : <NewsSection />
      case 'stats': return <StatsSection />
      case 'screenshots': return <ScreenshotsSection />
    }
  }

  const dialogs_ = (
    <>
      <InstanceDialog open={dialog === 'new'} onClose={() => setDialog(undefined)} />
      <InstanceDialog open={dialog === 'edit'} onClose={() => setDialog(undefined)} edit={instances.find((i) => i.id === editId) ?? selected} />
    </>
  )

  /* ---------- edit mode ---------- */

  if (editing) {
    const add = (id: HomeSectionId) => setDraft((d) => (d.sections.includes(id) ? d : { ...d, sections: [...d.sections, id] }))
    const save = async () => {
      await setSettings({ home: draft })
      homeEdit.set(false)
      toast(t('homeEdit.saved'))
    }
    return (
      <div className="flex h-full flex-col pt-1 pb-6">
        <div className="mb-5 flex shrink-0 items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[32px] leading-tight font-bold tracking-[-0.03em]">{t('nav.home')}</h1>
              <span className="inline-flex h-8 items-center gap-2 rounded-full border border-line bg-card px-3.5 text-[13px] font-medium">
                <Pencil size={13} aria-hidden /> {t('homeEdit.mode')}
              </span>
            </div>
            <p className="mt-1.5 text-[13px] text-muted">{t('homeEdit.hint')}</p>
          </div>
          <div className="flex shrink-0 gap-2 pt-1">
            <Button className="h-10 px-5" onClick={() => homeEdit.set(false)}>{t('common.cancel')}</Button>
            <Button variant="primary" className="h-10 px-5" onClick={save}>{t('common.save')}</Button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 gap-5">
          <div className="min-w-0 flex-1 overflow-y-auto pr-1 pb-2">
            <Reorder.Group as="div" axis="y" values={draft.sections} onReorder={(sections: HomeSectionId[]) => setDraft((d) => ({ ...d, sections }))} className="flex flex-col gap-4">
              {draft.sections.map((id) => (
                <EditItem key={id} id={id} onButtons={() => setTab('buttons')} onRemove={() => setDraft((d) => ({ ...d, sections: d.sections.filter((s) => s !== id) }))}>
                  {section(id)}
                </EditItem>
              ))}
            </Reorder.Group>
            <DropZone onDrop={add} />
          </div>
          <HomePanel draft={draft} setDraft={(f) => setDraft(f)} tab={tab} setTab={setTab} />
        </div>
        {dialogs_}
      </div>
    )
  }

  /* ---------- normal mode ---------- */

  return (
    <div className="flex h-full flex-col overflow-y-auto pt-1 pr-1 pb-6">
      <div className="mb-6 flex shrink-0 items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] text-muted">{new Date().toLocaleDateString(settings.language === 'en' ? 'en-GB' : 'ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="truncate text-[32px] leading-tight font-bold tracking-[-0.03em]">{t(greeting(), { name: account?.name ?? '' }).replace(/,\s*!$/, '!')}</h1>
        </div>
        <button type="button" onClick={openQuickSearch} className="flex h-10 w-[280px] shrink-0 items-center gap-2.5 rounded-[12px] border border-line bg-card px-3.5 text-[13px] text-muted transition-colors hover:bg-hover hover:text-fg">
          <Search size={15} aria-hidden />
          <span className="flex-1 truncate text-left">{t('home.searchHint')}</span>
          <kbd className="rounded-[6px] border border-line px-1.5 font-mono text-[10.5px]">Ctrl K</kbd>
        </button>
      </div>

      {!selected ? (
        <div className="flex flex-1 items-center justify-center rounded-[24px] border border-line bg-card">
          <Empty icon={<Plus size={20} />} title={t('home.emptyTitle')} text={t('home.emptyText')} action={<Button variant="primary" onClick={() => setDialog('new')}><Plus size={14} /> {t('instance.new')}</Button>} />
        </div>
      ) : (
        <div className="flex flex-col gap-9">
          {brand ? <BrandBanner /> : <HomePromoBanner />}
          {!brand && !layout.sections.includes('stats') && <RecapBanner />}
          <FavoritesSection />
          <RecentSection />
          {layout.sections.map((id) => (
            <div key={id}>{section(id)}</div>
          ))}
        </div>
      )}
      {dialogs_}
    </div>
  )
}

/** Morning, day, evening or night, by the clock of this computer. */
function greeting(): 'home.hiMorning' | 'home.hiDay' | 'home.hiEvening' | 'home.hiNight' {
  const h = new Date().getHours()
  return h < 5 ? 'home.hiNight' : h < 12 ? 'home.hiMorning' : h < 18 ? 'home.hiDay' : h < 23 ? 'home.hiEvening' : 'home.hiNight'
}

/** December/January nudge for players who hid the stats widget, where the recap button lives. */
function RecapBanner() {
  const { t, settings } = useApp()
  const [open, setOpen] = useState(false)
  const now = new Date()
  const year = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()
  // decided once: opening the recap marks it seen, and the dialog must not vanish with the banner
  const [show] = useState(() => (now.getMonth() === 11 || now.getMonth() === 0) && settings.recapSeen < year)
  if (!show) return null
  return (
    <>
      <div className="flex items-center gap-3 rounded-[20px] border border-line bg-card px-4 py-3">
        <Sparkles size={18} className="shrink-0 text-accent" aria-hidden />
        <p className="flex-1 text-[14px] font-medium">{t('recap.banner', { year })}</p>
        <Button size="sm" variant="primary" onClick={() => setOpen(true)}>{t('recap.button', { year })}</Button>
      </div>
      <RecapDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** A made launcher's welcome: its text and, with a server or a ready profile, one button straight into the game. */
function BrandBanner() {
  const { t, attempt, launch } = useApp()
  const [mode, setMode] = useBrandMode()
  if (!brand) return null
  const modes = brand.modes ?? []
  const direct = !!(brand.server || brand.pack || modes.length)
  const chosen = modes.find((m) => m.id === mode)
  const address = chosen?.server ?? brand.server?.address
  const busy = launch.phase !== 'idle' && launch.phase !== 'error'
  return (
    <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
      <div className="flex items-center gap-5">
        {brand.icon && <img src={brand.icon} alt="" className="size-14 rounded-[14px]" />}
        <div className="min-w-0 flex-1">
          <div className="text-[18px] font-semibold tracking-[-0.01em]">{brand.name}</div>
          {brand.welcome && <p className="mt-0.5 text-[13px] text-muted">{brand.welcome}</p>}
          {address && <ServerPill mode={mode} className="mt-1.5" />}
        </div>
        {direct && (
          <Button variant="primary" className="play-btn h-11 px-6 text-[14px]" disabled={busy} onClick={() => attempt(() => api.builder.play(mode))}>
            <Play size={16} /> {chosen ? `${t('home.play')} · ${chosen.name}` : address ? `${t('home.play')} · ${address}` : t('home.play')}
          </Button>
        )}
      </div>
      <ModeTiles value={mode} onChange={setMode} />
      <BrandLinks />
      <BrandNews />
    </div>
  )
}

/** A calm home: the launcher's logo, its name and one button into the game. */
function FocusHome() {
  const { t, instances, selected, setSettings, launch, attempt, preflight, go } = useApp()
  const busy = launch.phase !== 'idle' && launch.phase !== 'error'
  const [mode, setMode] = useBrandMode()
  const direct = !!brand && !!(brand.server || brand.pack || brand.modes?.length)
  const address = brand?.modes?.find((m) => m.id === mode)?.server ?? brand?.server?.address
  const play = async () => {
    if (direct) return void attempt(() => api.builder.play(mode))
    if (!selected || !(await preflight(selected))) return
    await attempt(() => api.launch.start(selected.id))
  }
  return (
    <div className="relative flex min-h-full flex-col items-center justify-center gap-6 py-10 text-center">
      <div aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 size-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-25 blur-[120px]" style={{ background: 'var(--accent)' }} />
      <div className="relative">
        {brand?.icon ? <img src={brand.icon} alt="" className="size-24 rounded-[24px] shadow-2xl" /> : <AppIcon size={96} />}
      </div>
      <div className="relative flex flex-col gap-1.5">
        <h1 className="text-[40px] leading-none font-bold tracking-[-0.03em]">{brand?.name ?? 'AppleLauncher'}</h1>
        {brand?.welcome && <p className="text-[15px] text-muted">{brand.welcome}</p>}
      </div>
      {instances.length > 0 || direct ? (
        <div className="relative flex flex-col items-center gap-3">
          <Button variant="primary" className="play-btn h-14 min-w-[260px] px-10 text-[17px] font-semibold" disabled={busy} onClick={() => void play()}>
            <Play size={20} fill="currentColor" /> {busy ? t(`phase.${launch.phase}`) : t('home.play')}
          </Button>
          {address && <ServerPill mode={mode} />}
          {!direct && instances.length > 1 && (
            <select value={selected?.id} onChange={(e) => void setSettings({ selectedInstance: e.target.value })} aria-label={t('nav.packs')} className="h-9 rounded-[10px] border border-line bg-surface px-3 text-[13px]">
              {instances.map((i) => <option key={i.id} value={i.id}>{i.name} · {i.minecraft}</option>)}
            </select>
          )}
          {!direct && instances.length === 1 && selected && <span className="text-[13px] text-muted">{selected.name} · {selected.minecraft}</span>}
        </div>
      ) : (
        <Button variant="primary" className="relative h-12 px-8 text-[15px]" onClick={() => go('packs')}>{t('nav.packs')}</Button>
      )}
      {brand && (
        <div className="relative flex w-full max-w-[560px] flex-col gap-4">
          <ModeTiles value={mode} onChange={setMode} />
          <BrandLinks center />
          <BrandNews />
        </div>
      )}
    </div>
  )
}
