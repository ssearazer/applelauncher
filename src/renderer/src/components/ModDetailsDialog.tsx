import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Download, ExternalLink, Heart, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Instance, ModDetails, ModSource } from '../../../shared/types'
import { categoryLabel } from '../mod-categories'
import { ModIcon, compact } from '../pages/Mods'
import { api, useApp } from '../state'
import { Button, Skeleton } from '../ui'
import { Markdown } from './Markdown'
import { Modal } from '../ui'

export interface DetailsTarget { source: ModSource; projectId: string; type: 'mod' | 'modpack'; title: string; iconUrl?: string | null }

const LOADER_LABEL: Record<string, string> = { fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' }
const isRelease = (v: string) => /^\d+\.\d+(\.\d+)?$/.test(v)

/**
 * Details of one catalog project: description, screenshots, versions, loaders, links.
 * The install button belongs to the caller (it knows the job state), so the same window serves mods and modpacks.
 */
export function ModDetailsDialog({ target, inst, onClose, action }: { target?: DetailsTarget; inst?: Instance; onClose: () => void; action?: ReactNode }) {
  const { t, settings, attempt } = useApp()
  const lang = settings?.language ?? 'ru'
  const [d, setD] = useState<ModDetails>()
  const [error, setError] = useState<string>()
  const [allVersions, setAllVersions] = useState(false)
  const [viewing, setViewing] = useState<number>()

  const key = target ? `${target.source}:${target.type}:${target.projectId}` : ''
  useEffect(() => {
    setD(undefined)
    setError(undefined)
    setAllVersions(false)
    setViewing(undefined)
    if (!target) return
    let live = true
    api.mods.details(target.source, target.projectId, target.type).then((x) => live && setD(x), (e: Error) => live && setError(e.message))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` identifies the target
  }, [key])

  const open = (url?: string) => url && void attempt(() => api.app.openLink(url))
  const versions = (d?.gameVersions ?? []).filter(isRelease)
  const shown = allVersions ? versions : versions.slice(0, 14)
  const supportsInst = !!inst && !!d && (d.gameVersions.includes(inst.minecraft) && (inst.loader === 'vanilla' || d.loaders.length === 0 || d.loaders.some((l) => l === inst.loader || (inst.loader === 'quilt' && l === 'fabric'))))
  const envText = (v?: string) => (v === 'required' ? t('details.required') : v === 'optional' ? t('details.optional') : v === 'unsupported' ? t('details.unsupported') : undefined)

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={target?.title ?? ''}
      width={780}
      footer={<>
        {(d?.pageUrl ?? undefined) && <Button variant="ghost" onClick={() => open(d?.pageUrl)}><ExternalLink size={14} /> {t('details.openSite')}</Button>}
        <Button onClick={onClose}>{t('common.close')}</Button>
        {action}
      </>}
    >
      {error ? (
        <p role="alert" className="text-[13px]">{t('details.loadError', { error })}</p>
      ) : !d ? (
        <div className="flex gap-4">
          <ModIcon url={target?.iconUrl} size={64} />
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-5/6" /><Skeleton className="mt-6 h-40 w-full" /></div>
        </div>
      ) : (
        <div className="max-h-[64vh] overflow-y-auto pr-1">
          <div className="flex gap-4">
            <ModIcon url={d.iconUrl ?? target?.iconUrl} size={64} />
            <div className="min-w-0 flex-1">
              {d.authors.length > 0 && <p className="text-[12px] text-muted">{t('details.by', { authors: d.authors.slice(0, 4).join(', ') })}</p>}
              <p className="mt-0.5 text-[13px]">{d.summary}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
                <span className="inline-flex items-center gap-1"><Download size={12} aria-hidden />{compact(d.downloads)}</span>
                {d.followers !== undefined && <span className="inline-flex items-center gap-1"><Heart size={12} aria-hidden />{compact(d.followers)}</span>}
                {d.updated && <span>{t('details.updated', { date: new Date(d.updated).toLocaleDateString() })}</span>}
                {d.license && <span>{d.license}</span>}
              </div>
              {inst && target?.type === 'mod' && (
                <p className={`mt-2 text-[12px] ${supportsInst ? 'text-fg' : 'text-muted'}`}>{supportsInst ? t('details.compatible', { name: inst.name }) : t('details.incompatible', { name: inst.name })}</p>
              )}
            </div>
          </div>

          {d.gallery.length > 0 && (
            <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-2" aria-label={t('details.gallery')}>
              {d.gallery.map((g) => (
                <button key={g.url} type="button" onClick={() => setViewing(d.gallery.indexOf(g))} title={g.title ?? t('details.viewImage')} className="shrink-0 overflow-hidden rounded-[10px] border border-line transition-opacity hover:opacity-80">
                  <img src={g.url} alt={g.title ?? ''} loading="lazy" className="h-[150px] w-auto max-w-[280px] object-cover" />
                </button>
              ))}
            </div>
          )}

          <div className="mt-4 grid grid-cols-[1fr_220px] gap-5">
            <section aria-label={t('details.about')}>
              {d.body ? <Markdown text={d.body} /> : <p className="text-[13px] text-muted">{t('details.noBody')}</p>}
            </section>
            <aside className="space-y-4 text-[12px]">
              {(d.client || d.server) && (
                <Block title={t('details.env')}>
                  {d.client && <p>{t('details.client')}: <span className="text-muted">{envText(d.client)}</span></p>}
                  {d.server && <p>{t('details.server')}: <span className="text-muted">{envText(d.server)}</span></p>}
                </Block>
              )}
              {d.loaders.length > 0 && <Block title={t('details.loaders')}><Chips items={d.loaders.map((l) => LOADER_LABEL[l] ?? l)} /></Block>}
              {versions.length > 0 && (
                <Block title={t('details.versions')}>
                  <Chips items={shown} />
                  {versions.length > 14 && <button className="mt-1.5 text-muted underline underline-offset-2 hover:text-fg" onClick={() => setAllVersions((v) => !v)}>{allVersions ? t('details.fewer') : t('details.moreVersions', { n: versions.length - 14 })}</button>}
                </Block>
              )}
              {d.categories.length > 0 && <Block title={t('details.categories')}><Chips items={d.categories.map((c) => categoryLabel({ id: c, label: d.source === 'curseforge' ? c : undefined }, lang))} /></Block>}
              {d.links.length > 0 && (
                <Block title={t('details.links')}>
                  <ul className="space-y-1">
                    {d.links.slice(0, 8).map((l) => (
                      <li key={l.url}><button type="button" onClick={() => open(l.url)} title={l.url} className="inline-flex items-center gap-1 text-fg underline underline-offset-2 hover:opacity-80"><ExternalLink size={11} aria-hidden />{t(`details.link.${l.kind}`)}</button></li>
                    ))}
                  </ul>
                </Block>
              )}
            </aside>
          </div>
        </div>
      )}
      <ImageViewer images={d?.gallery ?? []} index={viewing} onIndex={setViewing} onOpenOriginal={open} />
    </Modal>
  )
}

/**
 * Full-size screenshot viewer on top of the details window: arrows or ← → switch images, Esc or a click outside closes it.
 * It is portalled to <body> because the dialog has a transform, which would otherwise make `fixed` relative to the dialog.
 */
function ImageViewer({ images, index, onIndex, onOpenOriginal }: { images: { url: string; title?: string | null }[]; index?: number; onIndex: (i: number | undefined) => void; onOpenOriginal: (url?: string) => void }) {
  const { t } = useApp()
  const total = images.length
  const [loaded, setLoaded] = useState(false)
  const openNow = index !== undefined && index < total
  useEffect(() => setLoaded(false), [index])
  useEffect(() => {
    if (!openNow) return
    const step = (d: number) => onIndex(((index as number) + d + total) % total)
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      // capture + stop: Esc must close only the viewer, not the details window below it
      e.stopImmediatePropagation()
      e.preventDefault()
      if (e.key === 'Escape') onIndex(undefined)
      else if (total > 1) step(e.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [openNow, index, total, onIndex])

  const img = openNow ? images[index as number] : undefined
  const nav = 'absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20'
  return createPortal(
    <AnimatePresence>
      {img && (
        <motion.div
          key="viewer"
          role="dialog"
          aria-modal="true"
          aria-label={img.title ?? t('details.gallery')}
          className="no-drag fixed inset-0 z-[80] flex flex-col items-center justify-center bg-black/90 p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={(e) => e.target === e.currentTarget && onIndex(undefined)}
        >
          <div className="absolute right-4 top-4 flex gap-2">
            <button type="button" aria-label={t('details.openImage')} title={t('details.openImage')} onClick={() => onOpenOriginal(img.url)} className="grid size-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"><ExternalLink size={16} /></button>
            <button type="button" aria-label={t('common.close')} title={t('common.close')} onClick={() => onIndex(undefined)} className="grid size-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"><X size={18} /></button>
          </div>
          <motion.img
            key={img.url}
            src={img.url}
            alt={img.title ?? ''}
            draggable={false}
            onLoad={() => setLoaded(true)}
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: loaded ? 1 : 0, scale: loaded ? 1 : 0.985 }}
            transition={{ duration: 0.2 }}
            className="max-h-[calc(100vh-130px)] max-w-[calc(100vw-140px)] rounded-[10px] object-contain shadow-[0_10px_50px_rgba(0,0,0,.5)]"
          />
          {!loaded && <div className="absolute size-8 animate-spin rounded-full border-2 border-white/20 border-t-white" aria-hidden />}
          {total > 1 && <>
            <button type="button" aria-label={t('details.prevImage')} onClick={() => onIndex(((index as number) - 1 + total) % total)} className={`${nav} left-4`}><ChevronLeft size={22} /></button>
            <button type="button" aria-label={t('details.nextImage')} onClick={() => onIndex(((index as number) + 1) % total)} className={`${nav} right-4`}><ChevronRight size={22} /></button>
          </>}
          <div className="absolute inset-x-0 bottom-4 flex flex-col items-center gap-0.5 px-20 text-center text-white">
            {img.title && <p className="line-clamp-1 text-[13px]">{img.title}</p>}
            {total > 1 && <p className="text-[12px] text-white/60">{(index as number) + 1} / {total}</p>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h5 className="mb-1.5 font-medium text-fg">{title}</h5>
    {children}
  </div>
)
const Chips = ({ items }: { items: string[] }) => (
  <div className="flex flex-wrap gap-1">{items.map((i) => <span key={i} className="rounded-full border border-line px-2 py-0.5 text-[11.5px] text-muted">{i}</span>)}</div>
)
