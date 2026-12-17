import { cue } from '../sounds'
import { useInstallGuard } from '../components/InstallGuard'
import { copyMods } from '../components/PackCompare'
import { ProfileIcon } from '../components/Library'
import { BoostButton } from '../components/Warp'
import { AnimatePresence, motion } from 'framer-motion'
import { Blocks, Camera, Check, Download, History, Minus, Package, RefreshCw, Trash2, Globe, ShieldCheck, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { categoryLabel } from '../mod-categories'
import { CURSEFORGE_ENABLED } from '../../../shared/features'
import { MOD_SORTS, type CatalogCategory, type ContentKind, type Instance, type ModFile, type ModrinthHit, type ModSort, type ModSource, type ModVersion, type SearchFilters } from '../../../shared/types'
import { LOADER_NAME } from '../components/InstanceDialog'
import { ModDetailsDialog, type DetailsTarget } from '../components/ModDetailsDialog'
import { SnapshotsDialog, UpdatesDialog } from '../components/ModTools'
import { WorldBackupsDialog } from '../components/WorldBackups'
import { BoostDialog, CheckDialog } from '../components/PackTools'
import { ContentTab } from '../components/ContentTab'
import { api, formatBytes, useApp } from '../state'
import { Button, Empty, IconButton, Input, Modal, PageHeader, SearchField, Segmented, Select, Skeleton, Toggle, cx } from '../ui'

export const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: 'compact' }).format(n)

export function ModIcon({ url, size = 40 }: { url?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false)
  return url && !broken ? (
    <img src={url} alt="" width={size} height={size} onError={() => setBroken(true)} className="shrink-0 rounded-[10px] border border-line object-cover" style={{ width: size, height: size }} />
  ) : (
    <div className="grid shrink-0 place-items-center rounded-[10px] border border-line bg-hover text-muted" style={{ width: size, height: size }}><Package size={size / 2.4} /></div>
  )
}

/** Debounced catalog search (Modrinth or CurseForge) with paging, shared by the mods and packs pages. */
export function useModrinth(type: 'mod' | 'modpack', instanceId: string | undefined, compatibleOnly: boolean, source: ModSource = 'modrinth', enabled = true, filters?: SearchFilters) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<ModrinthHit[]>()
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string>()
  const req = useRef(0)
  const load = useCallback(
    async (offset: number) => {
      const n = ++req.current
      setError(undefined)
      if (!offset) setHits(undefined)
      try {
        const r = await api.mods.search(q, instanceId, type, offset, compatibleOnly, source, filters)
        if (n !== req.current) return
        setHits((h) => (offset ? [...(h ?? []), ...r.hits] : r.hits))
        setTotal(r.total)
      } catch (e) {
        if (n === req.current) setError((e as Error).message), setHits((h) => h ?? [])
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the filter fields are the real dependencies, not the object
    [q, instanceId, type, compatibleOnly, source, filters?.sort, filters?.category, filters?.env]
  )
  useEffect(() => {
    if (!enabled) return
    const h = setTimeout(() => void load(0), 300)
    return () => clearTimeout(h)
  }, [load, enabled])
  return { q, setQ, hits, total, error, more: () => load(hits?.length ?? 0) }
}

export type ModsKind = 'mod' | ContentKind
export type ModsView = 'installed' | 'browse'

export function Mods() {
  const { t, instances, selected, setSettings, go, jobs } = useApp()
  // resource packs, shaders and data packs work in every profile; mods only where there is a loader
  const inst = selected ?? instances[0]
  const modded = !!inst && inst.loader !== 'vanilla'
  const [kind, setKind] = useState<ModsKind>('mod')
  // the same view (installed or catalog) carries over when switching between kinds
  const [view, setView] = useState<ModsView>('installed')
  const shown: ModsKind = !modded && kind === 'mod' ? 'resourcepack' : kind

  // how many of each are installed, for the tabs; data packs belong to a world, so they have no single count
  const [counts, setCounts] = useState<Partial<Record<ModsKind, number>>>({})
  const doneJobs = Object.values(jobs).filter((j) => j.done && (j.id.startsWith('mod:') || j.id.startsWith('content:'))).length
  useEffect(() => {
    if (!inst) return
    let live = true
    const put = (k: ModsKind, n: number) => live && setCounts((c) => ({ ...c, [k]: n }))
    if (modded) api.mods.list(inst.id).then((l) => put('mod', l.length), () => undefined)
    for (const k of ['resourcepack', 'shader'] as const) api.content.list(k, inst.id).then((l) => put(k, l.length), () => undefined)
    return () => { live = false }
  }, [inst?.id, modded, view, shown, doneJobs])
  useEffect(() => setCounts({}), [inst?.id])

  if (!inst)
    return (
      <div>
        <PageHeader title={t('nav.mods')} />
        <Empty icon={<Blocks size={20} />} title={t('mods.noModded')} text={t('mods.noModdedText')} action={<Button variant="primary" onClick={() => go('versions')}>{t('mods.toVersions')}</Button>} />
      </div>
    )

  const kinds: ModsKind[] = [...(modded ? ['mod' as const] : []), 'resourcepack', 'shader', 'datapack']
  return (
    <div>
      <PageHeader title={t('nav.mods')} subtitle={`${LOADER_NAME[inst.loader]} ${inst.minecraft}`}>
        <Select className="w-64" label={t('home.profile')} value={inst.id} onChange={(v) => setSettings({ selectedInstance: v })} options={instances.map((i) => ({ value: i.id, label: i.name, hint: `${LOADER_NAME[i.loader]} ${i.minecraft}` }))} />
      </PageHeader>
      <div role="tablist" aria-label={t('nav.mods')} className="mb-4 flex gap-6 border-b border-line">
        {kinds.map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={k === shown}
            onClick={() => setKind(k)}
            className={cx('-mb-px flex items-center gap-1.5 border-b-2 pb-2.5 text-[13px] transition-colors', k === shown ? 'border-fg font-medium text-fg' : 'border-transparent text-muted hover:text-fg')}
          >
            {k === 'mod' ? t('mods.kindMods') : t(`content.${k}`)}
            {counts[k] !== undefined && <span className="rounded-full border border-line px-1.5 text-[11px] font-normal leading-[16px] text-muted">{counts[k]}</span>}
          </button>
        ))}
      </div>
      {shown === 'mod'
        ? view === 'installed'
          ? <InstalledMods inst={inst} view={view} onView={setView} />
          : <BrowseMods inst={inst} view={view} onView={setView} />
        : <ContentTab key={`${inst.id}:${shown}`} inst={inst} kind={shown} view={view} onView={setView} />}
    </div>
  )
}

/** The row under the kind tabs: installed or catalog on the left, the section's own buttons on the right. */
export function ViewBar({ view, onView, children }: { view?: ModsView; onView?: (v: ModsView) => void; children?: ReactNode }) {
  const { t } = useApp()
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {view && onView && <Segmented label={t('mods.view')} value={view} onChange={onView} options={[{ value: 'installed', label: t('mods.installed') }, { value: 'browse', label: t('mods.catalog') }]} />}
      <span className="flex-1" />
      {children}
    </div>
  )
}

export function InstalledMods({ inst, view, onView }: { inst: Instance; view?: ModsView; onView?: (v: ModsView) => void }) {
  const { t, attempt, jobs, toast, instances } = useApp()
  const [mods, setMods] = useState<ModFile[]>()
  const [dragging, setDragging] = useState(false)
  const [dropOn, setDropOn] = useState<string>()
  const targets = instances.filter((i) => i.loader !== 'vanilla' && i.id !== inst.id)
  const [q, setQ] = useState('')
  const [versionsOf, setVersionsOf] = useState<VersionTarget>()
  const [tool, setTool] = useState<'updates' | 'snapshots' | 'worlds' | 'check' | 'boost'>()
  // several mods can be picked at once to switch them off or remove them together
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [asking, setAsking] = useState(false)
  const [bulk, setBulk] = useState(false)
  const lastPick = useRef<string | undefined>(undefined)
  const reload = useCallback(async () => setMods(await attempt(() => api.mods.list(inst.id)) ?? []), [inst.id, attempt])
  useEffect(() => setSel(new Set()), [inst.id])
  // a removed or renamed (switched off) file drops out of the selection by itself
  useEffect(() => setSel((p) => (mods ? new Set([...p].filter((f) => mods.some((m) => m.file === f))) : p)), [mods])
  const doneJobs = Object.values(jobs).filter((j) => j.id.startsWith('mod:') && j.done).length
  useEffect(() => {
    setMods(undefined)
    void reload()
  }, [reload, doneJobs])

  // the dialogs stay mounted while the list reloads (a finished update reloads it), so they keep their own state
  const tools = (
    <>
      <UpdatesDialog inst={inst} open={tool === 'updates'} onClose={() => setTool(undefined)} onDone={() => void reload()} />
      <SnapshotsDialog inst={inst} open={tool === 'snapshots'} onClose={() => setTool(undefined)} onChanged={() => void reload()} />
      <WorldBackupsDialog inst={inst} open={tool === 'worlds'} onClose={() => setTool(undefined)} />
      <CheckDialog inst={inst} open={tool === 'check'} onClose={() => { setTool(undefined); void reload() }} />
      <BoostDialog inst={inst} open={tool === 'boost'} onClose={() => setTool(undefined)} onDone={() => void reload()} />
    </>
  )
  if (!mods) return <>{tools}<ViewBar view={view} onView={onView} /><div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[68px] rounded-[14px]" />)}</div></>
  if (!mods.length) return <>{tools}<ViewBar view={view} onView={onView} /><Empty icon={<Blocks size={20} />} title={t('mods.empty')} text={t('mods.emptyText')} action={onView && <Button variant="primary" onClick={() => onView('browse')}>{t('mods.browse')}</Button>} /></>
  const shown = mods.filter((m) => m.title.toLowerCase().includes(q.toLowerCase()))
  const picked = mods.filter((m) => sel.has(m.file))
  const pick = (file: string, e?: { shiftKey?: boolean }) => {
    // worked out before setSel: the updater may run twice, so it must not read or move lastPick
    const from = lastPick.current
    const a = e?.shiftKey && from ? shown.findIndex((m) => m.file === from) : -1
    const b = shown.findIndex((m) => m.file === file)
    lastPick.current = file
    cue('tick')
    setSel((p) => {
      const n = new Set(p)
      // Shift extends from the last picked row to this one
      if (a >= 0 && b >= 0) for (const m of shown.slice(Math.min(a, b), Math.max(a, b) + 1)) n.add(m.file)
      else if (n.has(file)) n.delete(file)
      else n.add(file)
      return n
    })
  }
  const allShown = shown.length > 0 && shown.every((m) => sel.has(m.file))
  const selectAll = () => setSel(allShown ? new Set() : new Set(shown.map((m) => m.file)))
  const bulkRun = async (fn: (m: ModFile) => Promise<unknown>, list: ModFile[]) => {
    setBulk(true)
    try {
      for (const m of list) await attempt(() => fn(m))
    } finally {
      setBulk(false)
      await reload()
    }
  }
  const removePicked = async () => {
    setAsking(false)
    const list = picked
    setBulk(true)
    await attempt(() => api.mods.removeMany(inst.id, list.map((m) => m.file))).finally(() => setBulk(false))
    await reload()
    setSel(new Set())
    toast(t('mods.removedN', { n: list.length }))
  }
  const copyPicked = async (to: Instance) => {
    setBulk(true)
    const r = await copyMods(to, picked).finally(() => setBulk(false))
    if (r.ok) cue('pop')
    toast(r.failed.length ? t('cmp.copiedPartly', { n: r.ok, name: to.name, failed: r.failed.join(', ') }) : t('cmp.copied', { n: r.ok, name: to.name }))
  }
  const setPickedOn = (on: boolean) => bulkRun((m) => api.mods.toggle(inst.id, m.file), picked.filter((m) => m.enabled !== on)).then(() => setSel(new Set()))
  const onKeys = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea')) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel(new Set(shown.map((m) => m.file))) }
    else if (e.key === 'Escape' && sel.size) { e.stopPropagation(); setSel(new Set()) }
    else if (e.key === 'Delete' && sel.size) setAsking(true)
  }
  return (
    <>
      {tools}
      <ViewBar view={view} onView={onView}>
        <BoostButton onClick={() => setTool('boost')}>{t('boost.button')}</BoostButton>
        <Button size="sm" onClick={() => setTool('check')}><ShieldCheck size={13} /> {t('check.button')}</Button>
        <Button size="sm" onClick={() => setTool('updates')}><RefreshCw size={13} /> {t('upd.button')}</Button>
        <IconButton label={t('snap.button')} title={t('snap.button')} onClick={() => setTool('snapshots')}><Camera size={15} /></IconButton>
        <IconButton label={t('worlds.button')} title={t('worlds.button')} onClick={() => setTool('worlds')}><Globe size={15} /></IconButton>
      </ViewBar>
      <div className="mb-3 flex items-center justify-between gap-3">
        <SearchField value={q} onChange={setQ} placeholder={t('mods.filter')} className="w-64" />
        <span className="whitespace-nowrap text-[12px] text-muted">{t('mods.count', { on: mods.filter((m) => m.enabled).length, all: mods.length })}</span>
      </div>
      <div className="mb-2 flex h-7 items-center gap-2 px-1 text-[12px] text-muted">
        <button type="button" role="checkbox" aria-checked={allShown ? true : sel.size ? 'mixed' : false} onClick={selectAll} className={cx('mod-check grid size-[18px] place-items-center rounded-[6px] border transition-colors', allShown || sel.size ? 'border-accent bg-accent text-accent-fg' : 'border-line hover:border-muted')} aria-label={t('mods.selectAll')}>
          {allShown ? <Check size={12} strokeWidth={3} /> : sel.size ? <Minus size={12} strokeWidth={3} /> : null}
        </button>
        <span>{sel.size ? t('mods.selected', { n: sel.size }) : t('mods.selectHint')}</span>
      </div>
      <ul className={cx('flex flex-col gap-2 outline-none transition-[padding]', sel.size > 0 && 'pb-16')} tabIndex={-1} onKeyDown={onKeys}>
        {shown.map((m) => (
          <li
            key={m.file}
            draggable={sel.has(m.file) && targets.length > 0}
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'copy'; setDragging(true) }}
            onDragEnd={() => { setDragging(false); setDropOn(undefined) }}
            onClick={(e) => { if (sel.size && !(e.target as HTMLElement).closest('button, input, label, [role=switch]')) pick(m.file, e) }}
            className={cx('mod-row group flex items-center gap-3 rounded-[14px] border bg-card p-3 transition-[opacity,border-color,background-color] duration-150', sel.has(m.file) ? 'mod-picked border-accent/60 bg-accent/[0.07]' : 'border-line', !m.enabled && !sel.has(m.file) && 'opacity-60', sel.size > 0 && 'cursor-pointer')}
          >
            <button type="button" role="checkbox" aria-checked={sel.has(m.file)} aria-label={t('mods.selectOne', { name: m.title })} onClick={(e) => pick(m.file, e)}
              className={cx('mod-check grid size-[18px] shrink-0 place-items-center rounded-[6px] border transition-[opacity,background-color,border-color]', sel.has(m.file) ? 'border-accent bg-accent text-accent-fg opacity-100' : 'border-line opacity-0 group-hover:opacity-100 focus-visible:opacity-100', sel.size > 0 && 'opacity-100')}>
              {sel.has(m.file) && <Check size={12} strokeWidth={3} className="upd-pop" />}
            </button>
            <ModIcon url={m.iconUrl} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="truncate text-[13px] font-medium">{m.title}</span>
                {m.version && <span className="shrink-0 text-[12px] text-muted">{m.version}</span>}
              </div>
              <p className="truncate text-[12px] text-muted">{m.description ?? m.file}</p>
            </div>
            <span className="text-[12px] text-muted">{formatBytes(m.size)}</span>
            {m.projectId && m.source && (
              <IconButton label={t('mods.versions')} onClick={() => setVersionsOf({ source: m.source!, projectId: m.projectId!, title: m.title, file: m.file, versionId: m.versionId })}>
                <History size={15} />
              </IconButton>
            )}
            <Toggle label={t('mods.enabled', { name: m.title })} checked={m.enabled} onChange={async () => { await attempt(() => api.mods.toggle(inst.id, m.file)); await reload() }} />
            <IconButton label={t('common.remove')} onClick={async () => { if (confirm(t('mods.confirmRemove', { name: m.title }))) { await attempt(() => api.mods.remove(inst.id, m.file)); await reload() } }}>
              <Trash2 size={15} />
            </IconButton>
          </li>
        ))}
      </ul>
      {/* the action bar rises from the bottom while something is picked */}
      <AnimatePresence>
        {sel.size > 0 && (
          <motion.div initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 24, scale: 0.97 }} transition={{ type: 'spring', stiffness: 520, damping: 38 }}
            className="glass sticky bottom-4 z-10 mx-auto -mt-12 flex w-fit items-center gap-2 rounded-[16px] border border-line p-2 pl-4 shadow-[var(--shadow-pop)]" role="toolbar" aria-label={t('mods.selected', { n: sel.size })}>
            <span className="mr-2 text-[13px] font-semibold tabular-nums">{t('mods.selected', { n: sel.size })}</span>
            {targets.length > 0 && <Select className="w-44" label={t('cmp.copyToShort')} placeholder={t('cmp.copyToShort')} value="" onChange={(id) => { const to = targets.find((x) => x.id === id); if (to) void copyPicked(to) }} options={targets.map((x) => ({ value: x.id, label: x.name }))} up />}
            <Button size="sm" disabled={bulk} onClick={() => void setPickedOn(true)}>{t('mods.bulkOn')}</Button>
            <Button size="sm" disabled={bulk} onClick={() => void setPickedOn(false)}>{t('mods.bulkOff')}</Button>
            <button type="button" disabled={bulk} onClick={() => setAsking(true)} className="flex h-8 items-center gap-1.5 rounded-[10px] bg-[#ff453a] px-3 text-[12.5px] font-semibold text-white transition-[opacity,transform] hover:opacity-90 active:scale-[0.97] disabled:opacity-50">
              <Trash2 size={14} /> {t('mods.bulkRemove')}
            </button>
            <IconButton label={t('mods.clearSel')} title={t('mods.clearSel')} onClick={() => setSel(new Set())}><X size={15} /></IconButton>
          </motion.div>
        )}
      </AnimatePresence>
      {/* while picked mods are dragged, the other modpacks appear as places to drop them */}
      <AnimatePresence>
        {dragging && (
          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} className="glass fixed bottom-6 left-1/2 z-50 flex max-w-[80vw] -translate-x-1/2 flex-wrap items-center gap-2 rounded-[18px] border border-line p-3 shadow-[var(--shadow-pop)]">
            <span className="mr-1 text-[12.5px] text-muted">{t('cmp.dropHere', { n: sel.size })}</span>
            {targets.map((x) => (
              <div key={x.id} onDragOver={(e) => { e.preventDefault(); setDropOn(x.id) }} onDragLeave={() => setDropOn(undefined)} onDrop={(e) => { e.preventDefault(); setDragging(false); setDropOn(undefined); void copyPicked(x) }}
                className={cx('flex items-center gap-2 rounded-[12px] border px-3 py-2 text-[13px] transition-[transform,border-color,background-color]', dropOn === x.id ? 'scale-105 border-accent bg-accent/15' : 'border-line')}>
                <ProfileIcon inst={x} size={24} /> {x.name}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <Modal open={asking} onClose={() => setAsking(false)} title={t('mods.removeNTitle', { n: picked.length })} width={460}
        footer={<><Button onClick={() => setAsking(false)}>{t('common.cancel')}</Button><button type="button" autoFocus onClick={() => void removePicked()} className="flex h-9 items-center gap-1.5 rounded-[11px] bg-[#ff453a] px-4 text-[13px] font-semibold text-white hover:opacity-90"><Trash2 size={14} /> {t('mods.bulkRemove')}</button></>}>
        <p className="mb-2 text-[13px] text-muted">{t('mods.removeNText')}</p>
        <ul className="flex max-h-[40vh] flex-col gap-1 overflow-y-auto text-[13px]">
          {picked.map((m) => <li key={m.file} className="flex items-center gap-2"><ModIcon url={m.iconUrl} /><span className="truncate">{m.title}</span></li>)}
        </ul>
      </Modal>
      <VersionsDialog inst={inst} target={versionsOf} onClose={() => setVersionsOf(undefined)} />
    </>
  )
}

/** Sort, category and environment for the catalog search; resets the category when the catalog changes. */
export function useCatalogFilters(type: 'mod' | 'modpack', source: ModSource) {
  const [sort, setSort] = useState<ModSort>('relevance')
  const [category, setCategory] = useState('')
  const [env, setEnv] = useState<'' | 'client' | 'server'>('')
  const [cats, setCats] = useState<CatalogCategory[]>([])
  useEffect(() => {
    let live = true
    setCategory('')
    setCats([])
    api.mods.categories(type, source).then((c) => live && setCats(c), () => undefined) // no categories is not fatal: the search still works
    return () => { live = false }
  }, [type, source])
  const filters = useMemo<SearchFilters>(() => ({ sort, ...(category ? { category } : {}), ...(env && source === 'modrinth' && type === 'mod' ? { env } : {}) }), [sort, category, env, source, type])
  return { filters, sort, setSort, category, setCategory, env, setEnv, cats, source, type }
}

export function CatalogFilters({ f }: { f: ReturnType<typeof useCatalogFilters> }) {
  const { t, settings } = useApp()
  const lang = settings?.language ?? 'ru'
  const sorts = MOD_SORTS.map((v) => ({ value: v, label: t(`sort.${v}`) }))
  const cats = [{ value: '', label: t('filters.allCategories') }, ...f.cats.map((c) => ({ value: c.id, label: categoryLabel(c, lang) }))]
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-2">
        <span className="text-[12px] text-muted">{t('filters.sort')}</span>
        <Select className="w-44" label={t('filters.sort')} value={f.sort} onChange={(v) => f.setSort(v as ModSort)} options={sorts} />
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[12px] text-muted">{t('filters.category')}</span>
        <Select className="w-52" label={t('filters.category')} value={f.category} onChange={f.setCategory} options={cats} searchable />
      </div>
      {f.source === 'modrinth' && f.type === 'mod' && (
        <Segmented label={t('filters.env')} value={f.env} onChange={f.setEnv} options={[{ value: '', label: t('filters.envAll') }, { value: 'client', label: t('filters.envClient') }, { value: 'server', label: t('filters.envServer') }]} />
      )}
      {(f.category || f.env || f.sort !== 'relevance') && (
        <button onClick={() => { f.setCategory(''); f.setEnv(''); f.setSort('relevance') }} className="text-[12px] text-muted underline underline-offset-2 hover:text-fg">{t('filters.reset')}</button>
      )}
    </div>
  )
}

function BrowseMods({ inst, view, onView }: { inst: Instance; view: ModsView; onView: (v: ModsView) => void }) {
  const { t, attempt, jobs, toast } = useApp()
  const [compatibleOnly, setCompatibleOnly] = useState(true)
  const [source, setSource] = useState<ModSource>('modrinth')
  const [versionsOf, setVersionsOf] = useState<VersionTarget>()
  const f = useCatalogFilters('mod', source)
  const { q, setQ, hits, total, error, more } = useModrinth('mod', inst.id, compatibleOnly, source, true, f.filters)
  const [done, setDone] = useState<Set<string>>(new Set())
  const [detailsOf, setDetailsOf] = useState<(DetailsTarget & { compatible: boolean }) | undefined>()

  const { guard, dialog: guardDialog } = useInstallGuard()
  const install = async (h: ModrinthHit) => {
    if (!(await guard(inst.id, h.project_id, source))) return
    const files = await attempt(() => api.mods.install(inst.id, h.project_id, source))
    if (files) {
      setDone((s) => new Set(s).add(`${source}:${h.project_id}`))
      toast(t('mods.installedToast', { name: h.title, n: files.length }))
    }
  }
  return (
    <>
      {guardDialog}
      <ViewBar view={view} onView={onView}>
        <label className="flex items-center gap-2 text-[12px] text-muted">
          {t('mods.onlyCompatible')}
          <Toggle label={t('mods.onlyCompatible')} checked={compatibleOnly} onChange={setCompatibleOnly} />
        </label>
      </ViewBar>
      <div className="mb-3 flex items-center gap-4">
        {CURSEFORGE_ENABLED && <Segmented label={t('mods.source')} value={source} onChange={setSource} options={SOURCES} />}
        <SearchField value={q} onChange={setQ} placeholder={t('mods.search')} className="flex-1" />
      </div>
      <CatalogFilters f={f} />
      {error && <p role="alert" className="mb-3 text-[13px]">{t('mods.searchError', { error })}</p>}
      {!hits ? (
        <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[104px] rounded-[14px]" />)}</div>
      ) : hits.length === 0 && !error ? (
        <p className="py-10 text-center text-[13px] text-muted">{t('common.nothingFound')}</p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-2">
            {hits.map((h) => {
              const job = jobs[`mod:${h.project_id}`]
              const installing = job && !job.done
              return (
                <li
                  key={h.project_id}
                  tabIndex={0}
                  role="button"
                  aria-label={t('details.open', { name: h.title })}
                  onClick={() => setDetailsOf({ source, projectId: h.project_id, type: 'mod', title: h.title, iconUrl: h.icon_url, compatible: h.compatible })}
                  onKeyDown={(e) => e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setDetailsOf({ source, projectId: h.project_id, type: 'mod', title: h.title, iconUrl: h.icon_url, compatible: h.compatible }))}
                  className="flex cursor-pointer gap-3 rounded-[14px] border border-line bg-card p-3 transition-colors hover:bg-hover"
                >
                  <ModIcon url={h.icon_url} size={48} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-baseline gap-2">
                      <span className="truncate text-[13px] font-medium">{h.title}</span>
                      <span className="shrink-0 text-[12px] text-muted">{h.author}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[12px] text-muted">{h.description}</p>
                    <div className="mt-auto flex items-center gap-3 pt-2 text-[12px] text-muted">
                      <span className="inline-flex items-center gap-1"><Download size={12} aria-hidden />{compact(h.downloads)}</span>
                      <span className={h.compatible ? 'text-fg' : undefined}>{h.compatible ? t('mods.compatible', { mc: inst.minecraft }) : t('mods.incompatible')}</span>
                      <span className="flex-1" />
                      {/* the actions must not open the details window */}
                      <span className="flex items-center gap-3" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <IconButton label={t('mods.versions')} onClick={() => setVersionsOf({ source, projectId: h.project_id, title: h.title })}><History size={14} /></IconButton>
                        {done.has(`${source}:${h.project_id}`) ? (
                          <span className="inline-flex items-center gap-1 text-fg"><Check size={13} /> {t('home.installed')}</span>
                        ) : (
                          <Button size="sm" disabled={installing || !h.compatible} onClick={() => install(h)}>{installing ? t('mods.installing') : t('versions.install')}</Button>
                        )}
                      </span>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
          {hits.length < total && <div className="mt-4 flex justify-center"><Button onClick={more}>{t('mods.more')}</Button></div>}
        </>
      )}
      <ModDetailsDialog
        target={detailsOf}
        inst={inst}
        onClose={() => setDetailsOf(undefined)}
        action={detailsOf && (done.has(`${detailsOf.source}:${detailsOf.projectId}`)
          ? <span className="inline-flex items-center gap-1 text-[13px]"><Check size={13} /> {t('home.installed')}</span>
          : (
            <>
              {/* an older (or newer) release instead of the latest one that fits the profile */}
              <Button onClick={() => { const d = detailsOf; setDetailsOf(undefined); setVersionsOf({ source: d.source, projectId: d.projectId, title: d.title }) }}>
                <History size={14} aria-hidden /> {t('mods.pickVersion')}
              </Button>
              <Button variant="primary" disabled={!!jobs[`mod:${detailsOf.projectId}`] && !jobs[`mod:${detailsOf.projectId}`].done || !detailsOf.compatible} onClick={() => install({ project_id: detailsOf.projectId, title: detailsOf.title } as ModrinthHit)}>{t('versions.install')}</Button>
            </>
          ))}
      />
      <VersionsDialog inst={inst} target={versionsOf} onClose={() => setVersionsOf(undefined)} onInstalled={(x) => setDone((s) => new Set(s).add(`${x.source}:${x.projectId}`))} />
    </>
  )
}

const SOURCES: { value: ModSource; label: string }[] = [{ value: 'modrinth', label: 'Modrinth' }, { value: 'curseforge', label: 'CurseForge' }]

/* ---------- choosing a version ---------- */

export interface VersionTarget {
  source: ModSource
  projectId: string
  title: string
  /** set for an installed mod: the file to swap for the chosen version */
  file?: string
  versionId?: string
}

export function VersionsDialog({ inst, target, onClose, onInstalled }: { inst: Instance; target?: VersionTarget; onClose: () => void; onInstalled?: (t: VersionTarget) => void }) {
  const { t, attempt, toast } = useApp()
  const [all, setAll] = useState(false)
  const [list, setList] = useState<ModVersion[]>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState<string>()
  useEffect(() => {
    if (!target) return
    let live = true
    setList(undefined)
    setError(undefined)
    api.mods.versions(inst.id, target.source, target.projectId, all).then(
      (l) => live && setList(l),
      (e: Error) => live && setError(e.message)
    )
    return () => { live = false }
  }, [inst.id, target, all])

  const pick = async (v: ModVersion) => {
    if (!target) return
    setBusy(v.id)
    const files = await attempt(() => (target.file ? api.mods.changeVersion(inst.id, target.file, target.source, target.projectId, v.id) : api.mods.install(inst.id, target.projectId, target.source, v.id)))
    setBusy(undefined)
    if (!files) return
    toast(target.file ? t('mods.changed', { name: target.title, v: v.version }) : t('mods.installedToast', { name: target.title, n: files.length }))
    if (!target.file) onInstalled?.(target)
    onClose()
  }

  const loaderName = (l: string) => ({ fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' } as Record<string, string>)[l] ?? l
  const shortGame = (g: string[]) => (g.length > 4 ? `${g.slice(0, 4).join(', ')}…` : g.join(', '))
  return (
    <Modal open={!!target} onClose={onClose} title={t('mods.versionsTitle', { name: target?.title ?? '' })} width={600}>
      <label className="mb-3 flex items-center justify-between gap-3 text-[13px]">
        {t('mods.allGameVersions')}
        <Toggle label={t('mods.allGameVersions')} checked={all} onChange={setAll} />
      </label>
      {error ? (
        <p role="alert" className="text-[13px]">{t('mods.versionLoadError', { error })}</p>
      ) : !list ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[58px] rounded-[12px]" />)}</div>
      ) : list.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-muted">{t('mods.noVersions')}</p>
      ) : (
        <ul className="flex max-h-[52vh] flex-col gap-2 overflow-y-auto pr-1">
          {list.map((v) => {
            const current = !!target?.versionId && target.versionId === v.id
            return (
              <li key={v.id} className="flex items-center gap-3 rounded-[12px] border border-line bg-card p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-[13px] font-medium">{v.version}</span>
                    <span className="shrink-0 rounded-full border border-line px-1.5 text-[11px] text-muted">{t(`mods.${v.channel}`)}</span>
                  </div>
                  <p className="truncate text-[12px] text-muted">
                    {[shortGame(v.game), v.compatible ? '' : v.game.includes(inst.minecraft) ? t('mods.otherLoader', { loader: v.loaders.map(loaderName).join(', ') }) : t('mods.otherGame', { mc: inst.minecraft }), v.date && !Number.isNaN(Date.parse(v.date)) ? new Date(v.date).toLocaleDateString() : ''].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {current ? (
                  <span className="inline-flex items-center gap-1 text-[12px]"><Check size={13} /> {t('mods.current')}</span>
                ) : (
                  <Button size="sm" disabled={!!busy} onClick={() => void pick(v)}>{busy === v.id ? t('mods.installing') : target?.file ? t('mods.switch') : t('mods.pick')}</Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
