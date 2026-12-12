import { Blocks, Boxes, Images, MonitorPlay, RefreshCw, ExternalLink, Globe, Link2, ClipboardPaste, Copy, Download, FileArchive, FileDown, FolderInput, FileUp, FolderOpen, Package, Pencil, Play, Plus, Share2, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Instance, LinkImport, ShareExport, ShareImportResult } from '../../../shared/types'
import { InstanceDialog, LOADER_NAME } from '../components/InstanceDialog'
import { PackTile } from '../components/PackIcon'
import { FavoriteStar } from '../components/Library'
import { WorldBackupsDialog } from '../components/WorldBackups'
import { ModDetailsDialog, type DetailsTarget } from '../components/ModDetailsDialog'
import { useAi } from '../ai-session'
import { api, shareSummary, useApp } from '../state'
import { Button, Empty, IconButton, Input, Modal, PageHeader, SearchField, Skeleton, TabBar } from '../ui'
import { AiBuilder } from './AiBuilder'
import { AllUpdatesDialog } from '../components/ModTools'
import { Screenshots } from './Screenshots'
import { Versions } from './Versions'
import { Market } from '../components/Market'
import { CatalogFilters, InstalledMods, ModIcon, compact, useCatalogFilters, useModrinth } from './Mods'

export type PacksTab = 'mine' | 'shots' | 'versions' | 'browse' | 'market' | 'ai'

export function Packs({ initial = 'mine' }: { initial?: PacksTab }) {
  const { t, attempt, reloadInstances, setSettings, toast } = useApp()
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
        <Button variant="primary" onClick={() => setCreating(true)}><Plus size={14} /> {t('instance.new')}</Button>
      </PageHeader>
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
  const { t, instances, selected, attempt, reloadInstances, setSettings, launch, account, dialogs, toast } = useApp()
  const ai = useAi()
  const [edit, setEdit] = useState<Instance>()
  const [mods, setMods] = useState<Instance>()
  const [removing, setRemoving] = useState<Instance>()
  const [sharing, setSharing] = useState<Instance>()
  const [worlds, setWorlds] = useState<Instance>()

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
      <ul className="grid grid-cols-2 gap-3">
        {instances.map((i) => (
          <li key={i.id} className="flex flex-col rounded-[16px] border border-line bg-card p-4">
            <div className="flex items-start gap-3">
              <PackTile icon={i.icon} image={i.iconImage} />
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[14px] font-semibold">{i.name}</h3>
                <p className="text-[12px] text-muted">{i.loader === 'vanilla' ? `Minecraft ${i.minecraft}` : `${LOADER_NAME[i.loader]} ${i.loaderVersion ?? ''}, Minecraft ${i.minecraft}`}</p>
              </div>
              {i.id === selected?.id && <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">{t('packs.selected')}</span>}
              <FavoriteStar inst={i} className="-mt-1 -mr-1" />
            </div>
            <p className="mt-3 text-[12px] text-muted">
              {[i.memory ? `${(i.memory / 1024).toFixed(1)} ${t('settings.gb')} RAM` : t('packs.globalRam'), i.javaPath ? t('home.javaCustom') : t('packs.autoJava')].join(', ')}
            </p>
            <div className="mt-4 flex items-center gap-1">
              <Button size="sm" variant="primary" disabled={gameBusy} onClick={() => play(i)}><Play size={12} /> {launch.instanceId === i.id && gameBusy ? t(`phase.${launch.phase}`) : t('packs.open')}</Button>
              <span className="flex-1" />
              {i.loader !== 'vanilla' && <>
                <IconButton label={t('ai.addToPack')} onClick={() => { ai.setBaseId(i.id); ai.openBuilder() }}><Sparkles size={15} /></IconButton>
                <IconButton label={t('nav.mods')} onClick={() => setMods(i)}><Blocks size={15} /></IconButton>
              </>}
              <IconButton label={t('instance.edit')} onClick={() => setEdit(i)}><Pencil size={15} /></IconButton>
              <IconButton label={t('common.openFolder')} onClick={() => attempt(() => api.instances.open(i.id))}><FolderOpen size={15} /></IconButton>
              <IconButton label={t('worlds.button')} onClick={() => setWorlds(i)}><Globe size={15} /></IconButton>
              <IconButton label={t('nav.screenshots')} onClick={() => onShots(i.id)}><Images size={15} /></IconButton>
              <IconButton label={t('packs.shortcut')} onClick={async () => { if (await attempt(() => api.instances.shortcut(i.id))) toast(t('packs.shortcutDone', { name: i.name })) }}><MonitorPlay size={15} /></IconButton>
              <IconButton label={t('share.button')} onClick={() => setSharing(i)}><Share2 size={15} /></IconButton>
              <IconButton label={t('packs.export')} onClick={async () => { if (await attempt(() => api.instances.exportPack(i.id))) toast(t('packs.exported')) }}><FileDown size={15} /></IconButton>
              <IconButton label={t('common.remove')} onClick={() => setRemoving(i)}><Trash2 size={15} /></IconButton>
            </div>
          </li>
        ))}
      </ul>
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
