import { AnimatePresence, Reorder, motion } from 'framer-motion'
import { Blocks, ChevronRight, ChevronsDown, MoreHorizontal, Pencil, Plus, Power, Sparkles, SquareX, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type HomeLayout, type HomeSectionId, type QuickActionId } from '../../../shared/home-layout'
import { useAi } from '../ai-session'
import { Block } from '../components/Block'
import { CrashFix } from '../components/CrashFix'
import { HeroBackground } from '../components/HeroBackground'
import { FavoriteStar, FavoritesSection, RecentSection } from '../components/Library'
import { DropZone, EditItem, HomePanel, type EditorTab } from '../components/HomeEditor'
import { NewsSection, QuickSection, ScreenshotsSection, ServersSection, StatsSection, type HomeAction } from '../components/HomeWidgets'
import { ACTION_ICON, docsUrl } from '../components/home-meta'
import { InstanceDialog, LOADER_NAME } from '../components/InstanceDialog'
import { PackTile } from '../components/PackIcon'
import { RecapDialog } from '../components/Recap'
import { api, formatBytes, useApp } from '../state'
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

export function Home() {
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
      <section className="relative z-10 min-h-[236px] shrink-0 rounded-[24px] border border-line bg-card">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px]" aria-hidden>
          <HeroBackground />
        </div>
        <div className="relative flex min-h-[236px] flex-col justify-center px-10 py-8">
          <h2 className="text-[46px] leading-none font-bold tracking-[-0.035em]">Minecraft</h2>
          <p className="mt-2.5 text-[19px] text-muted">{selected.minecraft} · {LOADER_NAME[selected.loader]}</p>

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
                  className={cx('h-[52px] w-[224px] rounded-[14px] bg-accent px-8 text-[16px] font-semibold text-accent-fg transition-opacity duration-150 hover:opacity-90', busy && 'cursor-default opacity-70 hover:opacity-70')}
                >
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
      <ul className="flex flex-col gap-3">
        {[...instances].sort((a, b) => (b.lastPlayed ?? b.created) - (a.lastPlayed ?? a.created)).map((i) => {
          const on = i.id === selected.id
          return (
            <li key={i.id} className={cx('relative flex h-[68px] items-center gap-1 rounded-[18px] border bg-card pr-3 pl-5 transition-colors hover:bg-hover', on ? 'border-accent/40' : 'border-line')}>
              <button onClick={() => setSettings({ selectedInstance: i.id })} aria-pressed={on} aria-label={i.name} title={`${i.minecraft} · ${LOADER_NAME[i.loader]}`} className="absolute inset-0 rounded-[18px]" />
              <span className="pointer-events-none relative flex min-w-0 flex-1 items-center gap-4">
                {!i.iconImage && (!i.icon || i.icon === 'block') ? <span className="grid size-10 shrink-0 place-items-center"><Block size={36} dark={dark} /></span> : <PackTile icon={i.icon} image={i.iconImage} size={40} />}
                <span className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-[-0.01em]">{i.name}</span>
              </span>
              <FavoriteStar inst={i} className="relative" />
              <IconButton label={t('instance.edit')} onClick={() => openEdit(i.id)} className="relative"><Pencil size={16} /></IconButton>
              <IconButton label={t('nav.mods')} disabled={i.loader === 'vanilla'} onClick={() => void openMods(i.id)} className="relative"><Blocks size={16} /></IconButton>
              <ChevronRight size={18} className="pointer-events-none relative ml-1 shrink-0 text-muted" aria-hidden />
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
      case 'news': return <NewsSection />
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
      <h1 className="mb-6 shrink-0 text-[32px] leading-tight font-bold tracking-[-0.03em]">{t('nav.home')}</h1>

      {!selected ? (
        <div className="flex flex-1 items-center justify-center rounded-[24px] border border-line bg-card">
          <Empty icon={<Plus size={20} />} title={t('home.emptyTitle')} text={t('home.emptyText')} action={<Button variant="primary" onClick={() => setDialog('new')}><Plus size={14} /> {t('instance.new')}</Button>} />
        </div>
      ) : (
        <div className="flex flex-col gap-9">
          {!layout.sections.includes('stats') && <RecapBanner />}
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
