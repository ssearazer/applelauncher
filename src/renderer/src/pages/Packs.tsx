import { cue } from '../sounds'
import { BoostIcon } from '../components/Warp'
import { QuickPackDialog } from '../components/QuickPack'
import { CompareDialog } from '../components/PackCompare'
import { BoostDialog } from '../components/PackTools'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Blocks, Boxes, Check, ChevronRight, Folder, FolderMinus, FolderPlus, Images, MoreHorizontal, MonitorPlay, RefreshCw, ExternalLink, Globe, Link2, ClipboardPaste, Copy, Download, FileArchive, FileDown, FolderInput, FileUp, FolderOpen, Package, Pencil, Play, Plus, Share2, Sparkles, Trash2, Wand2, ArrowLeftRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Instance, LinkImport, ShareExport, ShareImportResult } from '../../../shared/types'
import { PACK_SORTS, cleanFolder, groupPacks, sortPacks, type PackSort } from '../../../shared/pack-order'
import { InstanceDialog, LOADER_NAME } from '../components/InstanceDialog'
import { PackTile } from '../components/PackIcon'
import { FavoriteStar } from '../components/Library'
import { WorldBackupsDialog } from '../components/WorldBackups'
import { ModDetailsDialog, type DetailsTarget } from '../components/ModDetailsDialog'
import { useAi } from '../ai-session'
import { api, shareSummary, useApp } from '../state'
import { Button, Empty, IconButton, Input, Modal, PageHeader, SearchField, Segmented, Skeleton, TabBar, cx } from '../ui'
import { AiBuilder } from './AiBuilder'
import { AllUpdatesDialog } from '../components/ModTools'
import { Screenshots } from './Screenshots'
import { Versions } from './Versions'
import { Market } from '../components/Market'
import { CatalogFilters, InstalledMods, ModIcon, compact, useCatalogFilters, useModrinth } from './Mods'

export type PacksTab = 'mine' | 'shots' | 'versions' | 'browse' | 'market' | 'ai'

export function Packs({ initial = 'mine' }: { initial?: PacksTab }) {
  const { t, attempt, reloadInstances, setSettings, toast } = useApp()
  const [quick, setQuick] = useState(false)
  const ai = useAi()
  const [tab, setTab] = useState<PacksTab>(() => (ai.pendingOpen ? 'ai' : initial))
  // the screenshots tab opened from one build's card shows that build first
  const [shotsOf, setShotsOf] = useState<string>()
  const { pendingOpen, clearOpen } = ai
  // the corner widget asks for the assistant tab, also when this page is already open
  useEffect(() => {
    if (!pendingOpen) return
    setTab('ai')
    clearOpen()
  }, [pendingOpen, clearOpen])
  const [creating, setCreating] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [codeOpen, setCodeOpen] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [link, setLink] = useState('')
  const [skipped, setSkipped] = useState<LinkImport['skipped']>([])
  const linkOk = /^https:\/\/\S+$/.test(link.trim())

  const importPack = async (kind: 'archive' | 'prism' | 'tlauncher' | 'applepack' | 'code' | 'link') => {
    setImporting(false)
    if (kind === 'code') return setCodeOpen(true)
    if (kind === 'link') return setLinkOpen(true)
    if (kind === 'applepack') return finishShared(await attempt(() => api.share.importFile()))
    const inst = await attempt(() => api.instances.importPack(kind))
    if (inst) {
      await reloadInstances()
      await setSettings({ selectedInstance: inst.id })
      toast(t('packs.imported', { name: inst.name }))
    }
  }
  const finishShared = async (r: ShareImportResult | undefined) => {
    if (!r) return
    await reloadInstances()
    await setSettings({ selectedInstance: r.instance.id })
    toast(shareSummary(t, r))
  }
  const installCode = async () => {
    setBusy(true)
    const r = await attempt(() => api.share.importCode(code))
    setBusy(false)
    if (!r) return
    setCodeOpen(false)
    setCode('')
    await finishShared(r)
  }
  const installLink = async () => {
    setBusy(true)
    const r = await attempt(() => api.instances.importLink(link.trim()))
    setBusy(false)
    if (!r) return
    setLinkOpen(false)
    setLink('')
    await reloadInstances()
    await setSettings({ selectedInstance: r.instance.id })
    toast(t('packs.imported', { name: r.instance.name }))
    setSkipped(r.skipped)
  }
  return (
    <div>
      <PageHeader title={t('nav.packs')} subtitle={t('packs.subtitle')}>
        <Button onClick={() => setUpdating(true)}><RefreshCw size={14} /> {t('updAll.button')}</Button>
        <Button onClick={() => setTab('ai')}><Sparkles size={14} /> {t('ai.headerBtn')}</Button>
        <Button onClick={() => setImporting(true)}><FileUp size={14} /> {t('packs.import')}</Button>
        <Button onClick={() => setQuick(true)}><Wand2 size={14} /> {t('quick.button')}</Button>
        <Button variant="primary" onClick={() => setCreating(true)}><Plus size={14} /> {t('instance.new')}</Button>
      </PageHeader>
      <QuickPackDialog open={quick} onClose={() => setQuick(false)} />
      <div className="mb-5">
        <TabBar
          label={t('nav.packs')}
          value={tab}
          onChange={setTab}
          groups={[
            [{ value: 'mine', label: t('packs.mine') }, { value: 'shots', label: t('nav.screenshots') }],
            [{ value: 'versions', label: t('packs.versions') }, { value: 'browse', label: 'Modrinth' }, { value: 'market', label: t('market.tab') }]
          ]}
          end={{ value: 'ai', label: t('ai.tab'), icon: <Sparkles size={14} aria-hidden /> }}
        />
      </div>
      {tab === 'mine' && <MyPacks onCreate={() => setCreating(true)} onShots={(id) => { setShotsOf(id); setTab('shots') }} />}
      {tab === 'shots' && <Screenshots embedded instanceId={shotsOf} />}
      {tab === 'versions' && <Versions embedded />}
      {tab === 'browse' && <BrowsePacks onInstalled={() => setTab('mine')} />}
      {tab === 'market' && <Market onInstalled={() => setTab('mine')} />}
      {tab === 'ai' && <AiBuilder onCreated={() => setTab('mine')} />}
      <InstanceDialog open={creating} onClose={() => setCreating(false)} />
      <AllUpdatesDialog open={updating} onClose={() => setUpdating(false)} />
      <Modal open={importing} onClose={() => setImporting(false)} title={t('packs.importTitle')}>
        <div className="flex flex-col gap-1.5">
          {([
            ['link', <Link2 key="l" size={18} />, t('packs.fromLink'), t('packs.fromLinkHint')],
            ['code', <ClipboardPaste key="c" size={18} />, t('packs.fromCode'), t('packs.fromCodeHint')],
            ['applepack', <Package key="ap" size={18} />, t('packs.fromApplepack'), t('packs.fromApplepackHint')],
            ['archive', <FileArchive key="a" size={18} />, t('packs.fromFile'), t('packs.fromFileHint')],
            ['prism', <FolderInput key="p" size={18} />, 'Prism Launcher', t('packs.fromPrismHint')],
            ['tlauncher', <FolderInput key="t" size={18} />, 'TLauncher', t('packs.fromTlHint')]
          ] as const).map(([kind, icon, title, hint]) => (
            <button key={kind} onClick={() => importPack(kind)} className="flex items-center gap-3 rounded-[14px] border border-line p-3 text-left transition-colors hover:bg-hover">
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-hover text-muted">{icon}</span>
              <span>
                <span className="block text-[13px] font-medium">{title}</span>
                <span className="block text-[12px] text-muted">{hint}</span>
              </span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-[12px] text-muted">{t('packs.importNote')}</p>
      </Modal>
      <Modal
        open={codeOpen}
        onClose={() => !busy && setCodeOpen(false)}
        title={t('share.importTitle')}
        footer={<><Button onClick={() => setCodeOpen(false)} disabled={busy}>{t('common.cancel')}</Button><Button variant="primary" onClick={installCode} disabled={busy || !code.trim()}>{t('share.install')}</Button></>}
      >
        <p className="mb-3 text-[13px] text-muted">{t('share.importText')}</p>
        <Input autoFocus value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code.trim() && !busy && void installCode()} placeholder={t('share.placeholder')} spellCheck={false} className="w-full font-mono" />
      </Modal>
      <Modal
        open={linkOpen}
        onClose={() => !busy && setLinkOpen(false)}
        title={t('packs.linkTitle')}
        footer={<><Button onClick={() => setLinkOpen(false)} disabled={busy}>{t('common.cancel')}</Button><Button variant="primary" onClick={installLink} disabled={busy || !linkOk}>{t('share.install')}</Button></>}
      >
        <p className="mb-3 text-[13px] text-muted">{t('packs.linkText')}</p>
        <Input autoFocus value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && linkOk && !busy && void installLink()} placeholder="https://modrinth.com/modpack/…" spellCheck={false} className="w-full font-mono" />
      </Modal>
      <Modal open={skipped.length > 0} onClose={() => setSkipped([])} title={t('packs.skippedTitle')} footer={<Button variant="primary" onClick={() => setSkipped([])}>{t('common.close')}</Button>}>
        <p className="mb-3 text-[13px] text-muted">{t('packs.skippedText')}</p>
        <ul className="flex max-h-72 flex-col gap-1 overflow-auto">
          {skipped.map((s) => (
            <li key={s.url}>
              <button onClick={() => void api.app.openExternal(s.url)} className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[13px] hover:bg-hover">
                <ExternalLink size={13} className="shrink-0 text-muted" aria-hidden />
                <span className="truncate">{s.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  )
}

function MyPacks({ onCreate, onShots }: { onCreate: () => void; onShots: (id: string) => void }) {
  const { t, instances, selected, attempt, reloadInstances, setSettings, settings, launch, account, dialogs, toast } = useApp()
  const ai = useAi()
  const [edit, setEdit] = useState<Instance>()
  const [mods, setMods] = useState<Instance>()
  const [removing, setRemoving] = useState<Instance>()
  const [sharing, setSharing] = useState<Instance>()
  const [worlds, setWorlds] = useState<Instance>()
  const [foldering, setFoldering] = useState<Instance>()
  const [boosting, setBoosting] = useState<Instance>()
  const [comparing, setComparing] = useState<Instance>()
  const [dragId, setDragId] = useState<string>()
  const [over, setOver] = useState<string>()
  const groups = useMemo(() => groupPacks(sortPacks(instances, settings.packSort, settings.favorites), settings.packFolders), [instances, settings.packSort, settings.favorites, settings.packFolders])
  const folderNames = useMemo(() => [...new Set(Object.values(settings.packFolders))].sort((a, b) => a.localeCompare(b)), [settings.packFolders])
  const moveTo = (id: string, folder: string) => {
    const next = { ...settings.packFolders }
    const f = cleanFolder(folder)
    if (f) { next[id] = f; cue('pop') }
    else delete next[id]
    return setSettings({ packFolders: next })
  }
  const toggleFolder = (f: string) => {
    const closed = settings.packFoldersClosed
    return setSettings({ packFoldersClosed: closed.includes(f) ? closed.filter((x) => x !== f) : [...closed, f] })
  }
  const dissolve = (f: string) => setSettings({ packFolders: Object.fromEntries(Object.entries(settings.packFolders).filter(([, v]) => v !== f)), packFoldersClosed: settings.packFoldersClosed.filter((x) => x !== f) })

  if (!instances.length) return <Empty icon={<Boxes size={20} />} title={t('packs.empty')} text={t('packs.emptyText')} action={<Button variant="primary" onClick={onCreate}>{t('instance.new')}</Button>} />

  const remove = async (files: boolean) => {
    if (!removing) return
    await attempt(() => api.instances.remove(removing.id, files))
    await reloadInstances()
    setRemoving(undefined)
  }
  const gameBusy = ['preparing', 'downloading', 'verifying', 'launching', 'running'].includes(launch.phase)
  const play = async (i: Instance) => {
    if (!account) return dialogs.setAccounts(true)
    await setSettings({ selectedInstance: i.id })
    await attempt(() => api.launch.start(i.id))
  }
  return (
    <>
      <div className="mb-3 flex items-center gap-3">
        <Segmented label={t('packs.sort')} value={settings.packSort} onChange={(v) => void setSettings({ packSort: v as PackSort })} options={PACK_SORTS.map((v) => ({ value: v, label: t(`packs.sort_${v}`) }))} />
        <span className="flex-1" />
        {dragId && <span className="text-[12px] text-muted">{t('packs.dropHint')}</span>}
      </div>
      <div className="flex flex-col gap-5">
      {groups.map((g) => {
        const closed = !!g.folder && settings.packFoldersClosed.includes(g.folder)
        return (
        <section key={g.folder || '-'} aria-label={g.folder || t('packs.noFolder')}>
          {(g.folder || groups.length > 1 || dragId) && (
            <div
              onDragOver={(e) => { if (dragId) { e.preventDefault(); setOver(g.folder || '-') } }}
              onDragLeave={() => setOver(undefined)}
              onDrop={(e) => { e.preventDefault(); if (dragId) void moveTo(dragId, g.folder); setDragId(undefined); setOver(undefined) }}
              className={cx('mb-2 flex h-9 items-center gap-2 rounded-[12px] px-2 transition-colors', over === (g.folder || '-') ? 'bg-accent/15 outline-1 outline-dashed outline-accent' : '')}
            >
              {g.folder ? (
                <button type="button" aria-expanded={!closed} onClick={() => void toggleFolder(g.folder)} className="flex min-w-0 items-center gap-2 rounded-[8px] px-1 text-[13px] font-semibold hover:text-fg">
                  <ChevronRight size={15} aria-hidden className={cx('shrink-0 text-muted transition-transform', !closed && 'rotate-90')} />
                  <Folder size={15} aria-hidden className="shrink-0 text-muted" />
                  <span className="truncate">{g.folder}</span>
                </button>
              ) : <span className="px-1 text-[13px] font-semibold text-muted">{t('packs.noFolder')}</span>}
              <span className="text-[12px] text-muted">{g.packs.length}</span>
              <span className="flex-1" />
              {g.folder && <button type="button" onClick={() => void dissolve(g.folder)} className="rounded-[8px] px-2 py-1 text-[11.5px] text-muted hover:bg-hover hover:text-fg">{t('packs.folderDissolve')}</button>}
            </div>
          )}
          {!closed && (
      <ul className="grid grid-cols-2 gap-3 min-[2200px]:grid-cols-3">
        {g.packs.map((i) => (
          <li key={i.id} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDragId(i.id) }} onDragEnd={() => { setDragId(undefined); setOver(undefined) }} className={cx('@container group flex flex-col rounded-[20px] border bg-card p-4 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-pop)]', i.id === selected?.id ? 'border-accent/50' : 'border-line')}>
            <div className="flex items-start gap-3">
              <PackTile icon={i.icon} image={i.iconImage} />
              <div className="min-w-0 flex-1">
                <h3 className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold">
                  <span className="truncate">{i.name}</span>
                  {i.boosted && (
                    // a small bolt: the pack was sped up; hovering it lists what was added
                    <span className="boost-mark group/bm relative shrink-0" tabIndex={0} aria-label={t('boost.mark', { n: i.boosted.mods.length })}>
                      <span className="grid size-5 place-items-center rounded-full bg-accent text-accent-fg"><BoostIcon size={12} /></span>
                      <span role="tooltip" className="glass pointer-events-none absolute top-full left-1/2 z-30 mt-2 w-56 -translate-x-1/2 scale-95 rounded-[12px] border border-line p-3 text-[12px] font-normal opacity-0 shadow-[var(--shadow-pop)] transition-[opacity,transform] duration-150 group-hover/bm:scale-100 group-hover/bm:opacity-100 group-focus/bm:scale-100 group-focus/bm:opacity-100">
                        <span className="mb-1.5 block font-semibold">{t('boost.markTitle', { date: new Date(i.boosted.at).toLocaleDateString() })}</span>
                        {i.boosted.mods.map((m) => <span key={m} className="block truncate text-muted">• {m}</span>)}
                      </span>
                    </span>
                  )}
                </h3>
                <p className="truncate text-[12px] text-muted">{i.loader === 'vanilla' ? `Minecraft ${i.minecraft}` : `${LOADER_NAME[i.loader]} ${i.loaderVersion ?? ''}, Minecraft ${i.minecraft}`}</p>
              </div>
              {i.id === selected?.id && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-fg">{t('packs.selected')}</span>}
              <FavoriteStar inst={i} className="-mt-1 -mr-1" />
            </div>
            <p className="mt-2.5 text-[12px] text-muted">
              {[i.memory ? `${(i.memory / 1024).toFixed(1)} ${t('settings.gb')} RAM` : t('packs.globalRam'), i.javaPath ? t('home.javaCustom') : t('packs.autoJava')].join(', ')}
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button type="button" disabled={gameBusy} onClick={() => play(i)} className="play-btn flex h-9 items-center gap-2 rounded-[11px] bg-accent px-4 text-[13px] font-semibold text-accent-fg transition-[opacity,transform] duration-150 hover:-translate-y-px disabled:translate-y-0 disabled:opacity-50">
                <Play size={13} fill="currentColor" aria-hidden />
                {launch.instanceId === i.id && gameBusy ? t(`phase.${launch.phase}`) : t('packs.open')}
              </button>
              {i.loader !== 'vanilla' && <CardAction icon={<Blocks size={14} />} label={t('nav.mods')} onClick={() => setMods(i)} />}
              <CardAction icon={<Pencil size={14} />} label={t('packs.editShort')} onClick={() => setEdit(i)} />
              <CardAction icon={<Share2 size={14} />} label={t('packs.shareShort')} onClick={() => setSharing(i)} />
              <span className="flex-1" />
              <PackMenu
                label={t('packs.more')}
                groups={[
                  [
                    ...(i.loader !== 'vanilla' ? [{ icon: <BoostIcon size={15} />, label: t('boost.title'), run: () => setBoosting(i) }, { icon: <Sparkles size={15} />, label: t('ai.addToPack'), run: () => { ai.setBaseId(i.id); ai.openBuilder() } }] : []),
                    { icon: <Globe size={15} />, label: t('worlds.button'), run: () => setWorlds(i) },
                    { icon: <Images size={15} />, label: t('nav.screenshots'), run: () => onShots(i.id) }
                  ],
                  [
                    { icon: <FolderInput size={15} />, label: t('packs.toFolder'), run: () => setFoldering(i) },
                    ...(i.loader !== 'vanilla' ? [{ icon: <ArrowLeftRight size={15} />, label: t('cmp.menu'), run: () => setComparing(i) }] : []),
                    { icon: <FolderOpen size={15} />, label: t('common.openFolder'), run: () => void attempt(() => api.instances.open(i.id)) },
                    { icon: <MonitorPlay size={15} />, label: t('packs.shortcut'), run: async () => { if (await attempt(() => api.instances.shortcut(i.id))) toast(t('packs.shortcutDone', { name: i.name })) } },
                    { icon: <FileDown size={15} />, label: t('packs.export'), run: async () => { if (await attempt(() => api.instances.exportPack(i.id))) toast(t('packs.exported')) } }
                  ],
                  [{ icon: <Trash2 size={15} />, label: t('common.remove'), run: () => setRemoving(i), danger: true }]
                ]}
              />
            </div>
          </li>
        ))}
      </ul>
          )}
        </section>
        )
      })}
      {/* a drop zone for a new folder appears while a pack is dragged */}
      {dragId && (
        <div onDragOver={(e) => { e.preventDefault(); setOver('+') }} onDragLeave={() => setOver(undefined)} onDrop={(e) => { e.preventDefault(); const id = dragId; setDragId(undefined); setOver(undefined); if (id) setFoldering(instances.find((x) => x.id === id)) }}
          className={cx('grid h-16 place-items-center rounded-[16px] border border-dashed text-[12.5px] text-muted transition-colors', over === '+' ? 'border-accent bg-accent/10 text-fg' : 'border-line')}>
          <span className="flex items-center gap-2"><FolderPlus size={15} aria-hidden />{t('packs.dropNew')}</span>
        </div>
      )}
      </div>
      <FolderDialog inst={foldering} folders={folderNames} current={foldering ? settings.packFolders[foldering.id] ?? '' : ''} onClose={() => setFoldering(undefined)} onPick={(f) => { if (foldering) void moveTo(foldering.id, f); setFoldering(undefined) }} />
      <CompareDialog base={comparing} open={!!comparing} onClose={() => setComparing(undefined)} />
      {boosting && <BoostDialog inst={boosting} open onClose={() => setBoosting(undefined)} onDone={() => void reloadInstances()} />}
      <InstanceDialog open={!!edit} edit={edit} onClose={() => setEdit(undefined)} />
      <ShareDialog inst={sharing} onClose={() => setSharing(undefined)} />
      {worlds && <WorldBackupsDialog inst={worlds} open onClose={() => setWorlds(undefined)} />}
      <Modal open={!!mods} onClose={() => setMods(undefined)} title={mods ? t('packs.modsOf', { name: mods.name }) : ''} width={720}>
        {mods && <div className="max-h-[60vh]"><InstalledMods inst={mods} /></div>}
      </Modal>
      <Modal
        open={!!removing}
        onClose={() => setRemoving(undefined)}
        title={t('packs.removeTitle')}
        footer={<><Button onClick={() => setRemoving(undefined)}>{t('common.cancel')}</Button><Button onClick={() => remove(false)}>{t('packs.removeKeep')}</Button><Button variant="primary" onClick={() => remove(true)}>{t('packs.removeAll')}</Button></>}
      >
        <p className="text-[13px] text-muted">{t('packs.removeText', { name: removing?.name ?? '' })}</p>
      </Modal>
    </>
  )
}

/** "Share": the code to copy and the .applepack file; both describe the same pack. */
function ShareDialog({ inst, onClose }: { inst?: Instance; onClose: () => void }) {
  const { t, attempt, toast } = useApp()
  const [data, setData] = useState<ShareExport>()
  const id = inst?.id
  useEffect(() => {
    setData(undefined)
    if (!id) return
    let alive = true
    void attempt(() => api.share.code(id)).then((d) => alive && (d ? setData(d) : onClose()))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  const copy = async () => {
    if (data && (await attempt(async () => api.share.copy(data.code)))) toast(t('share.copied'))
  }
  const save = async () => {
    if (id && (await attempt(() => api.share.saveFile(id)))) toast(t('share.fileSaved'))
  }
  return (
    <Modal
      open={!!inst}
      onClose={onClose}
      title={t('share.title', { name: inst?.name ?? '' })}
      width={520}
      footer={<><Button onClick={save} disabled={!data}><FileDown size={14} /> {t('share.saveFile')}</Button><Button variant="primary" onClick={copy} disabled={!data}><Copy size={14} /> {t('share.copy')}</Button></>}
    >
      <p className="text-[13px] text-muted">{t('share.text')}</p>
      <textarea
        readOnly
        rows={4}
        value={data?.code ?? t('share.preparing')}
        onFocus={(e) => e.currentTarget.select()}
        spellCheck={false}
        aria-label={t('share.copy')}
        className="mt-3 w-full resize-none rounded-[10px] border border-line bg-card p-2.5 font-mono text-[11px] break-all text-fg outline-none focus:border-accent/60"
      />
      {data && <p className="mt-2 text-[12px] text-muted">{data.mods ? t('share.mods', { n: data.mods }) : t('share.noMods')}</p>}
      {!!data?.skipped.length && <p className="mt-1 text-[12px] text-muted">{t('share.left', { n: data.skipped.length, names: data.skipped.slice(0, 4).join(', ') })}</p>}
      <p className="mt-2 text-[12px] text-muted">{t('share.note')}</p>
    </Modal>
  )
}

function BrowsePacks({ onInstalled }: { onInstalled: () => void }) {
  const { t, attempt, jobs, reloadInstances, setSettings, toast } = useApp()
  const [detailsOf, setDetailsOf] = useState<DetailsTarget>()
  const f = useCatalogFilters('modpack', 'modrinth')
  const { q, setQ, hits, total, error, more } = useModrinth('modpack', undefined, false, 'modrinth', true, f.filters)
  const install = async (id: string) => {
    const inst = await attempt(() => api.instances.installPack(id))
    if (!inst) return
    await reloadInstances()
    await setSettings({ selectedInstance: inst.id })
    toast(t('packs.imported', { name: inst.name }))
    onInstalled()
  }
  return (
    <>
      <SearchField value={q} onChange={setQ} placeholder={t('packs.search')} className="mb-3" />
      <CatalogFilters f={f} />
      {error && <p role="alert" className="mb-3 text-[13px]">{t('mods.searchError', { error })}</p>}
      {!hits ? (
        <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[104px] rounded-[14px]" />)}</div>
      ) : hits.length === 0 && !error ? (
        <p className="py-10 text-center text-[13px] text-muted">{t('common.nothingFound')}</p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-2">
            {hits.map((h) => {
              const job = jobs[`pack:${h.project_id}`]
              const running = job && !job.done
              return (
                <li
                  key={h.project_id}
                  tabIndex={0}
                  role="button"
                  aria-label={t('details.open', { name: h.title })}
                  onClick={() => setDetailsOf({ source: 'modrinth', projectId: h.project_id, type: 'modpack', title: h.title, iconUrl: h.icon_url })}
                  onKeyDown={(e) => e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setDetailsOf({ source: 'modrinth', projectId: h.project_id, type: 'modpack', title: h.title, iconUrl: h.icon_url }))}
                  className="flex cursor-pointer gap-3 rounded-[14px] border border-line bg-card p-3 transition-colors hover:bg-hover"
                >
                  <ModIcon url={h.icon_url} size={48} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13px] font-medium">{h.title}</span>
                    <p className="mt-0.5 line-clamp-2 text-[12px] text-muted">{h.description}</p>
                    <div className="mt-auto flex items-center gap-3 pt-2 text-[12px] text-muted">
                      <span className="inline-flex items-center gap-1"><Download size={12} aria-hidden />{compact(h.downloads)}</span>
                      <span className="truncate">{h.versions.at(-1)}</span>
                      <span className="flex-1" />
                      <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <Button size="sm" disabled={running} onClick={() => install(h.project_id)}>
                          {running ? `${Math.round((job.progress ?? 0) * 100)}%` : t('versions.install')}
                        </Button>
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
        onClose={() => setDetailsOf(undefined)}
        action={detailsOf && <Button variant="primary" disabled={!!jobs[`pack:${detailsOf.projectId}`] && !jobs[`pack:${detailsOf.projectId}`].done} onClick={() => install(detailsOf.projectId)}>{t('versions.install')}</Button>}
      />
    </>
  )
}

/** A small labelled button on a modpack card: the label shows when there is room, the tooltip always. */
/** Choose an existing folder, type a new one, or take the pack out of its folder. */
function FolderDialog({ inst, folders, current, onClose, onPick }: { inst?: Instance; folders: string[]; current: string; onClose: () => void; onPick: (folder: string) => void }) {
  const { t } = useApp()
  const [name, setName] = useState('')
  useEffect(() => setName(''), [inst?.id])
  const typed = cleanFolder(name)
  return (
    <Modal open={!!inst} onClose={onClose} title={inst ? t('packs.toFolderOf', { name: inst.name }) : ''} width={420}
      footer={<><Button onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!typed} onClick={() => onPick(typed)}>{t('packs.folderCreate')}</Button></>}>
      <div className="flex flex-col gap-1">
        {folders.map((f) => (
          <button key={f} type="button" onClick={() => onPick(f)} className={cx('flex h-10 items-center gap-3 rounded-[10px] px-3 text-left text-[13.5px] transition-colors hover:bg-hover', f === current && 'bg-hover')}>
            <Folder size={15} aria-hidden className="text-muted" /><span className="flex-1 truncate">{f}</span>{f === current && <Check size={14} aria-hidden />}
          </button>
        ))}
        {current && (
          <button type="button" onClick={() => onPick('')} className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-left text-[13.5px] text-muted transition-colors hover:bg-hover hover:text-fg">
            <FolderMinus size={15} aria-hidden /><span>{t('packs.folderOut')}</span>
          </button>
        )}
        <Input className="mt-2" value={name} maxLength={32} placeholder={t('packs.folderNew')} aria-label={t('packs.folderNew')} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && typed && onPick(typed)} autoFocus={!folders.length} />
      </div>
    </Modal>
  )
}

function CardAction({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className="flex h-9 shrink-0 items-center gap-1.5 rounded-[11px] border border-line px-2.5 text-[12.5px] font-medium text-fg transition-colors duration-150 hover:bg-hover">
      <span className="text-muted" aria-hidden>{icon}</span>
      <span className="hidden @min-[600px]:inline">{label}</span>
    </button>
  )
}

/** "More" on a modpack card: the rarer actions in groups, removing last and in red. */
function PackMenu({ label, groups }: { label: string; groups: { icon: ReactNode; label: string; run: () => void; danger?: boolean }[][] }) {
  const [pos, setPos] = useState<{ right: number; top?: number; bottom?: number; up: boolean; max: number } | null>(null)
  const open = !!pos
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const shown = groups.filter((g) => g.length)
  // the menu sits above the whole window (a portal), so the scrolling list never cuts it; it opens upward only when it fits there
  const place = () => {
    const r = root.current?.getBoundingClientRect()
    if (!r) return
    const need = shown.reduce((n, g) => n + g.length * 36, 12 + (shown.length - 1) * 13)
    const below = innerHeight - r.bottom - 12
    const above = r.top - 12
    const up = below < need && above > below
    setPos({ right: innerWidth - r.right, up, max: Math.max(160, up ? above : below), ...(up ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }) })
  }
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => !root.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node) && setPos(null)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setPos(null)
      root.current?.querySelector('button')?.focus()
    }
    // keyboard users land on the first item; arrows move between items, Enter picks one
    requestAnimationFrame(() => menu.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus())
    const away = () => setPos(null)
    addEventListener('pointerdown', down)
    addEventListener('keydown', key)
    addEventListener('resize', away)
    addEventListener('scroll', away, true)
    return () => {
      removeEventListener('pointerdown', down)
      removeEventListener('keydown', key)
      removeEventListener('resize', away)
      removeEventListener('scroll', away, true)
    }
  }, [open])
  return (
    <div ref={root} className="relative">
      <button type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => (open ? setPos(null) : place())} onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); place() } }} className={cx('grid size-9 place-items-center rounded-[11px] border border-line text-muted transition-colors hover:bg-hover hover:text-fg', open && 'bg-hover text-fg')}>
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {createPortal(
        <AnimatePresence>
          {pos && (
            <motion.div
              ref={menu}
              role="menu"
              aria-label={label}
              onKeyDown={(e) => {
                const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])]
                const at = items.indexOf(document.activeElement as HTMLElement)
                const go = (i: number) => { e.preventDefault(); items[(i + items.length) % items.length]?.focus() }
                if (e.key === 'ArrowDown') go(at + 1)
                else if (e.key === 'ArrowUp') go(at - 1)
                else if (e.key === 'Home') go(0)
                else if (e.key === 'End') go(items.length - 1)
                else if (e.key === 'Tab') setPos(null)
              }}
              initial={{ opacity: 0, y: pos.up ? 4 : -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: pos.up ? 4 : -4, scale: 0.98 }}
              transition={{ duration: 0.14 }}
              style={{ right: pos.right, top: pos.top, bottom: pos.bottom, maxHeight: pos.max }}
              className={cx('glass fixed z-[60] w-[230px] overflow-y-auto rounded-[14px] border border-line p-1.5 shadow-[var(--shadow-pop)]', pos.up ? 'origin-bottom-right' : 'origin-top-right')}
            >
              {shown.map((g, gi) => (
                <div key={gi} className={cx(gi > 0 && 'mt-1.5 border-t border-line pt-1.5')}>
                  {g.map((it) => (
                    <button key={it.label} role="menuitem" tabIndex={-1} onClick={() => { setPos(null); it.run() }} className={cx('flex h-9 w-full items-center gap-3 rounded-[10px] px-3 text-left text-[13px] outline-none transition-colors', it.danger ? 'text-[#ff453a] hover:bg-[#ff453a]/10 focus-visible:bg-[#ff453a]/10' : 'hover:bg-hover focus-visible:bg-hover')}>
                      <span className={it.danger ? '' : 'text-muted'} aria-hidden>{it.icon}</span>
                      <span className="truncate">{it.label}</span>
                    </button>
                  ))}
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  )
}
