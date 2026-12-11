import { FolderOpen, Image as ImageIcon, Lock, Send, Tag, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { GalleryItem } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Empty, Input, Modal, PageHeader, cx } from '../ui'

const PAGE = 60
const keyOf = (s: GalleryItem) => `${s.instanceId}/${s.file}`

/** Every screenshot from every profile: search, tags and sending to Telegram (the last two for supporters). */
export function Screenshots({ embedded = false, instanceId }: { embedded?: boolean; instanceId?: string }) {
  const { t, attempt, settings } = useApp()
  // one build's screenshots, or all of them ('')
  const [pack, setPack] = useState(instanceId ?? '')
  useEffect(() => setPack(instanceId ?? ''), [instanceId])
  const [items, setItems] = useState<GalleryItem[]>()
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [open, setOpen] = useState<GalleryItem>()
  const load = () => void attempt(() => api.gallery.list()).then((r) => r && setItems(r))
  useEffect(load, [])

  // builds that have screenshots, with how many each, the most recent first
  const packs = useMemo(() => {
    const m = new Map<string, { name: string; n: number; last: number }>()
    for (const s of items ?? []) {
      const e = m.get(s.instanceId) ?? { name: s.instance, n: 0, last: 0 }
      e.n++
      e.last = Math.max(e.last, s.time)
      m.set(s.instanceId, e)
    }
    return [...m].sort((a, b) => b[1].last - a[1].last)
  }, [items])
  const allTags = useMemo(() => [...new Set((items ?? []).flatMap((s) => s.tags))].sort(), [items])
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (items ?? []).filter((s) => (!pack || s.instanceId === pack) && (!tag || s.tags.includes(tag)) && (!q || s.instance.toLowerCase().includes(q) || s.file.toLowerCase().includes(q) || s.tags.some((x) => x.includes(q))))
  }, [items, query, tag, pack])
  const date = (ms: number) => new Date(ms).toLocaleString(settings.language === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

  if (items && !items.length)
    return (
      <div>
        {!embedded && <PageHeader title={t('shots.title')} />}
        <Empty icon={<ImageIcon size={20} />} title={t('shots.empty')} text={t('shots.emptyText')} />
      </div>
    )

  const update = (s: GalleryItem, patch: Partial<GalleryItem> | null) => {
    setItems((all) => (patch ? all?.map((x) => (keyOf(x) === keyOf(s) ? { ...x, ...patch } : x)) : all?.filter((x) => keyOf(x) !== keyOf(s))))
    setOpen((o) => (o && keyOf(o) === keyOf(s) ? (patch ? { ...o, ...patch } : undefined) : o))
  }

  return (
    <div>
      {!embedded && <PageHeader title={t('shots.title')} subtitle={items ? t('shots.count', { n: items.length }) : undefined} />}
      {packs.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label={t('shots.byPack')}>
          {[['', { name: t('shots.allPacks'), n: items?.length ?? 0 }] as const, ...packs].map(([id, p]) => (
            <button key={id || 'all'} onClick={() => { setPack(id); setShown(PAGE) }} aria-pressed={pack === id} className={cx('flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors', pack === id ? 'border-accent bg-hover text-fg' : 'border-line text-muted hover:bg-hover')}>
              <span className="max-w-[180px] truncate">{p.name}</span><span className="text-[11px] text-muted">{p.n}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input className="w-72" placeholder={t('shots.search')} aria-label={t('shots.search')} value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE) }} />
        {allTags.map((x) => (
          <button key={x} onClick={() => { setTag(tag === x ? '' : x); setShown(PAGE) }} aria-pressed={tag === x} className={cx('flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12px] transition-colors', tag === x ? 'border-accent bg-hover' : 'border-line text-muted hover:bg-hover')}>
            <Tag size={11} aria-hidden />{x}
          </button>
        ))}
      </div>
      {!items ? (
        <p className="text-[13px] text-muted">…</p>
      ) : !list.length ? (
        <p className="text-[13px] text-muted">{t('common.nothingFound')}</p>
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
            {list.slice(0, shown).map((s) => (
              <Thumb key={keyOf(s)} item={s} label={`${s.instance} · ${date(s.time)}`} onOpen={() => setOpen(s)} />
            ))}
          </div>
          {shown < list.length && (
            <div className="mt-4 flex justify-center">
              <Button onClick={() => setShown(shown + PAGE)}>{t('shots.more', { n: list.length - shown })}</Button>
            </div>
          )}
        </>
      )}
      <Viewer item={open} onClose={() => setOpen(undefined)} onChange={update} date={date} />
    </div>
  )
}

/** One preview; the picture is loaded only when the card scrolls into view. */
function Thumb({ item, label, onOpen }: { item: GalleryItem; label: string; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return
      io.disconnect()
      void api.gallery.thumb(item.instanceId, item.file).then(setSrc, () => undefined)
    }, { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [item.instanceId, item.file])
  return (
    <button ref={ref} onClick={onOpen} className="group overflow-hidden rounded-[12px] border border-line bg-card text-left transition-colors hover:border-accent/60">
      <span className="block aspect-video bg-hover">{src && <img src={src} alt="" className="size-full object-cover" draggable={false} />}</span>
      <span className="block truncate px-2.5 py-1.5 text-[11.5px] text-muted">{label}</span>
      {item.tags.length > 0 && <span className="block truncate px-2.5 pb-2 text-[11px] text-accent">{item.tags.map((x) => `#${x}`).join(' ')}</span>}
    </button>
  )
}

function Viewer({ item, onClose, onChange, date }: { item?: GalleryItem; onClose: () => void; onChange: (s: GalleryItem, patch: Partial<GalleryItem> | null) => void; date: (ms: number) => string }) {
  const { t, attempt, toast, supporter, dialogs } = useApp()
  const [src, setSrc] = useState<string>()
  const [tagText, setTagText] = useState('')
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setSrc(undefined)
    setTagText('')
    setCaption('')
    if (item) void api.gallery.full(item.instanceId, item.file).then(setSrc, () => undefined)
  }, [item?.instanceId, item?.file])
  if (!item) return null
  const saveTags = async (list: string[]) => {
    const r = await attempt(() => api.gallery.tags(item.instanceId, item.file, list))
    if (r) onChange(item, { tags: r })
  }
  const addTag = () => {
    const more = tagText.split(/[,\s#]+/).filter(Boolean)
    if (!more.length) return
    setTagText('')
    void saveTags([...item.tags, ...more])
  }
  const send = async () => {
    setBusy(true)
    const ok = await attempt(async () => (await api.gallery.telegram(item.instanceId, item.file, caption), true))
    setBusy(false)
    if (ok) toast(t('shots.sent'))
  }
  const remove = async () => {
    if (await attempt(async () => (await api.gallery.remove(item.instanceId, item.file), true))) {
      onChange(item, null)
      toast(t('shots.removed'))
    }
  }
  return (
    <Modal open onClose={onClose} title={`${item.instance} · ${date(item.time)}`} width={900}>
      <div className="mb-4 grid aspect-video place-items-center overflow-hidden rounded-[12px] border border-line bg-black">
        {src ? <img src={src} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-[12px] text-muted">…</span>}
      </div>
      {supporter.active ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {item.tags.map((x) => (
              <span key={x} className="flex h-7 items-center gap-1 rounded-full border border-line pr-1 pl-2.5 text-[12px]">
                #{x}
                <button aria-label={t('common.remove')} onClick={() => void saveTags(item.tags.filter((y) => y !== x))} className="grid size-5 place-items-center rounded-full text-muted hover:bg-hover hover:text-fg"><X size={11} /></button>
              </span>
            ))}
            <Input className="h-7 w-44 text-[12px]" placeholder={t('shots.addTag')} aria-label={t('shots.addTag')} value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTag()} onBlur={addTag} />
          </div>
          <div className="flex items-center gap-2">
            <Input className="flex-1" placeholder={t('shots.caption')} aria-label={t('shots.caption')} maxLength={900} value={caption} onChange={(e) => setCaption(e.target.value)} />
            <Button variant="primary" disabled={busy} onClick={send}><Send size={14} aria-hidden />{t('shots.telegram')}</Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-line p-3 text-[12.5px] text-muted">
          <span className="flex items-center gap-2"><Lock size={13} aria-hidden />{t('shots.locked')}</span>
          <Button size="sm" onClick={() => dialogs.setSupport('perks')}>{t('poll.support')}</Button>
        </div>
      )}
      <div className="mt-4 flex items-center gap-2">
        <Button size="sm" onClick={() => attempt(() => api.screenshots.open(item.instanceId, item.file))}><ImageIcon size={13} aria-hidden />{t('shots.openFile')}</Button>
        <Button size="sm" variant="ghost" onClick={() => attempt(() => api.screenshots.folder(item.instanceId))}><FolderOpen size={13} aria-hidden />{t('common.openFolder')}</Button>
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={remove}><Trash2 size={13} aria-hidden />{t('shots.remove')}</Button>
      </div>
    </Modal>
  )
}
