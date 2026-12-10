import { Check, Download, FolderOpen, Image, Sparkles, Trash2, Database } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ContentFile, ContentKind, Instance, ModrinthHit } from '../../../shared/types'
import { ModIcon, compact } from '../pages/Mods'
import { api, formatBytes, useApp } from '../state'
import { Button, Empty, IconButton, SearchField, Segmented, Select, Skeleton } from '../ui'

const ICON = { resourcepack: Image, shader: Sparkles, datapack: Database }

/** Resource packs, shader packs (Iris or Oculus come along by themselves) and data packs of one world. */
export function ContentTab({ inst, kind }: { inst: Instance; kind: ContentKind }) {
  const { t, attempt, toast, jobs } = useApp()
  const [view, setView] = useState<'installed' | 'browse'>('installed')
  const [worlds, setWorlds] = useState<string[]>()
  const [world, setWorld] = useState<string>()
  const [files, setFiles] = useState<ContentFile[]>()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<ModrinthHit[]>()
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<Set<string>>(new Set())
  const req = useRef(0)
  const needWorld = kind === 'datapack'
  const Icon = ICON[kind]

  useEffect(() => {
    setWorld(undefined)
    setWorlds(undefined)
    if (needWorld) api.content.worlds(inst.id).then((w) => { setWorlds(w); setWorld(w[0]) }, () => setWorlds([]))
  }, [inst.id, needWorld])

  const reload = useCallback(async () => {
    if (needWorld && !world) return setFiles([])
    setFiles(await attempt(() => api.content.list(kind, inst.id, world)) ?? [])
  }, [kind, inst.id, world, needWorld, attempt])
  useEffect(() => {
    setFiles(undefined)
    void reload()
  }, [reload])

  const load = useCallback(async (offset: number) => {
    const n = ++req.current
    setError(undefined)
    if (!offset) setHits(undefined)
    try {
      const r = await api.content.search(kind, q, inst.id, offset)
      if (n !== req.current) return
      setHits((h) => (offset ? [...(h ?? []), ...r.hits] : r.hits))
      setTotal(r.total)
    } catch (e) {
      if (n === req.current) setError((e as Error).message), setHits((h) => h ?? [])
    }
  }, [kind, q, inst.id])
  useEffect(() => {
    if (view !== 'browse') return
    const h = setTimeout(() => void load(0), 300)
    return () => clearTimeout(h)
  }, [load, view])

  const install = async (h: ModrinthHit) => {
    const r = await attempt(() => api.content.install(kind, inst.id, h.project_id, world))
    if (!r) return
    setDone((s) => new Set(s).add(h.project_id))
    toast(r.addedMods.length ? t('content.installedWith', { name: h.title, mods: r.addedMods.join(', ') }) : t('content.installed', { name: h.title }))
    void reload()
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented label={t(`content.${kind}`)} value={view} onChange={setView} options={[{ value: 'installed', label: t('mods.installed') }, { value: 'browse', label: t('mods.catalog') }]} />
        {needWorld && worlds && worlds.length > 0 && (
          <Select className="w-56" label={t('content.world')} value={world ?? ''} onChange={setWorld} options={worlds.map((w) => ({ value: w, label: w }))} />
        )}
        <span className="flex-1" />
        {(!needWorld || world) && <Button size="sm" onClick={() => void attempt(() => api.content.folder(kind, inst.id, world))}><FolderOpen size={13} /> {t('common.openFolder')}</Button>}
      </div>
      {kind === 'shader' && <p className="mb-3 text-[12px] text-muted">{inst.loader === 'vanilla' ? t('content.shaderVanilla') : t('content.shaderHint')}</p>}
      {needWorld && worlds && !worlds.length ? (
        <Empty icon={<Database size={20} />} title={t('content.noWorlds')} text={t('content.noWorldsText')} />
      ) : view === 'installed' ? (
        !files ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[60px] rounded-[14px]" />)}</div>
        ) : !files.length ? (
          <Empty icon={<Icon size={20} />} title={t(`content.empty.${kind}`)} text={t('content.emptyText')} action={<Button variant="primary" onClick={() => setView('browse')}>{t('content.openCatalog')}</Button>} />
        ) : (
          <ul className="flex flex-col gap-2">
            {files.map((f) => (
              <li key={f.file} className="flex items-center gap-3 rounded-[14px] border border-line bg-card p-3">
                <ModIcon url={f.iconUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{f.title ?? f.file}</p>
                  <p className="truncate text-[12px] text-muted">{f.file}</p>
                </div>
                <span className="text-[12px] text-muted">{f.size ? formatBytes(f.size) : ''}</span>
                <IconButton label={t('common.remove')} onClick={async () => { if (confirm(t('content.confirmRemove', { name: f.title ?? f.file }))) { await attempt(() => api.content.remove(kind, inst.id, f.file, world)); await reload() } }}>
                  <Trash2 size={15} />
                </IconButton>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <SearchField value={q} onChange={setQ} placeholder={t(`content.search.${kind}`)} className="mb-3 w-full" />
          {error && <p role="alert" className="mb-3 text-[13px]">{t('mods.searchError', { error })}</p>}
          {!hits ? (
            <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[96px] rounded-[14px]" />)}</div>
          ) : !hits.length && !error ? (
            <p className="py-10 text-center text-[13px] text-muted">{t('common.nothingFound')}</p>
          ) : (
            <>
              <ul className="grid grid-cols-2 gap-2">
                {hits.map((h) => {
                  const job = jobs[`content:${h.project_id}`]
                  const busy = !!job && !job.done
                  return (
                    <li key={h.project_id} className="flex gap-3 rounded-[14px] border border-line bg-card p-3">
                      <ModIcon url={h.icon_url} size={48} />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-baseline gap-2">
                          <span className="truncate text-[13px] font-medium">{h.title}</span>
                          <span className="shrink-0 text-[12px] text-muted">{h.author}</span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[12px] text-muted">{h.description}</p>
                        <div className="mt-auto flex items-center gap-3 pt-2 text-[12px] text-muted">
                          <span className="inline-flex items-center gap-1"><Download size={12} aria-hidden />{compact(h.downloads)}</span>
                          <span className="flex-1" />
                          {done.has(h.project_id) ? (
                            <span className="inline-flex items-center gap-1 text-fg"><Check size={13} /> {t('home.installed')}</span>
                          ) : (
                            <Button size="sm" disabled={busy || (needWorld && !world) || (kind === 'shader' && inst.loader === 'vanilla')} onClick={() => void install(h)}>{busy ? t('mods.installing') : t('versions.install')}</Button>
                          )}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
              {hits.length < total && <div className="mt-4 flex justify-center"><Button onClick={() => void load(hits.length)}>{t('mods.more')}</Button></div>}
            </>
          )}
        </>
      )}
    </div>
  )
}
