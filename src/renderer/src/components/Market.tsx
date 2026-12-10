import { Download, EyeOff, Heart, RefreshCw, Store, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PACK_ICONS, type Instance, type MarketItem, type PackIcon } from '../../../shared/types'
import { compact } from '../pages/Mods'
import { api, shareSummary, useApp } from '../state'
import type { Key } from '../i18n'
import { Button, Empty, Input, Modal, SearchField, Select, Skeleton, Toggle, cx } from '../ui'
import { LOADER_NAME } from './InstanceDialog'
import { PackTile } from './PackIcon'

type Sort = 'popular' | 'likes' | 'new' | 'updated'
type Detail = MarketItem & { modlist: string[]; can: { edit: boolean; mod: boolean } }
const TAGS = ['adventure', 'tech', 'magic', 'survival', 'building', 'pvp', 'horror', 'optimization', 'quests', 'skyblock', 'cozy', 'hardcore', 'multiplayer', 'shaders', 'vanilla-plus', 'kids'] as const
const tagKey = (x: string) => `market.tag.${x}` as Key
const icon = (i: string) => ((PACK_ICONS as readonly string[]).includes(i) ? (i as PackIcon) : 'block')
const loaderName = (l: string) => LOADER_NAME[l as keyof typeof LOADER_NAME] ?? l

/** Packs that players published on applelauncher.site: browse, install, like, publish your own and keep them updated. */
export function Market({ onInstalled }: { onInstalled: () => void }) {
  const { t, attempt, toast, reloadInstances, setSettings, jobs, instances } = useApp()
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('popular')
  const [tag, setTag] = useState('')
  const [loader, setLoader] = useState('')
  const [items, setItems] = useState<MarketItem[]>()
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState<Detail>()
  const [publishing, setPublishing] = useState(false)
  const [updates, setUpdates] = useState<{ instanceId: string; id: number; rev: number; title: string }[]>([])
  const req = useRef(0)

  const load = useCallback(async (p: number) => {
    const n = ++req.current
    setError(undefined)
    if (p === 1) setItems(undefined)
    try {
      const r = await api.market.browse({ q: q || undefined, sort, tag: tag || undefined, loader: loader || undefined, page: p })
      if (n !== req.current) return
      setItems((x) => (p === 1 ? r.items : [...(x ?? []), ...r.items]))
      setPage(r.page)
      setPages(r.pages)
    } catch (e) {
      if (n === req.current) setError((e as Error).message), setItems((x) => x ?? [])
    }
  }, [q, sort, tag, loader])
  useEffect(() => {
    const h = setTimeout(() => void load(1), 300)
    return () => clearTimeout(h)
  }, [load])
  const checkUpdates = useCallback(() => api.market.updates().then(setUpdates, () => undefined), [])
  useEffect(() => void checkUpdates(), [checkUpdates, instances.length])

  const install = async (id: number) => {
    const r = await attempt(() => api.market.install(id))
    if (!r) return
    await reloadInstances()
    await setSettings({ selectedInstance: r.instance.id })
    toast(shareSummary(t, r))
    setOpen(undefined)
    onInstalled()
  }
  const update = async (u: (typeof updates)[number]) => {
    const r = await attempt(() => api.market.update(u.instanceId))
    if (!r) return
    toast(t('market.updated', { name: u.title, added: r.added, changed: r.changed, removed: r.removed }))
    await reloadInstances()
    void checkUpdates()
  }
  const openItem = async (id: number) => {
    const d = await attempt(() => api.market.item(id))
    if (d) setOpen(d)
  }
  const like = async (it: MarketItem) => {
    const r = await attempt(() => api.market.like(it.id, !it.liked))
    if (!r) return
    setItems((x) => x?.map((y) => (y.id === r.id ? { ...y, ...r } : y)))
    setOpen((d) => (d && d.id === r.id ? { ...d, ...r } : d))
  }

  return (
    <div>
      {updates.length > 0 && (
        <div className="mb-4 rounded-[16px] border border-line bg-card p-3">
          <p className="mb-2 px-1 text-[13px] font-medium">{t('market.updatesTitle')}</p>
          <ul className="flex flex-col gap-1.5">
            {updates.map((u) => {
              const busy = !!jobs[`market:update:${u.instanceId}`] && !jobs[`market:update:${u.instanceId}`].done
              return (
                <li key={u.instanceId} className="flex items-center gap-3 px-1 text-[13px]">
                  <span className="min-w-0 flex-1 truncate">{instances.find((i) => i.id === u.instanceId)?.name ?? u.title}</span>
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => void update(u)}><RefreshCw size={13} /> {busy ? t('market.updating') : t('market.update')}</Button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchField value={q} onChange={setQ} placeholder={t('market.search')} className="min-w-[220px] flex-1" />
        <Select className="w-44" label={t('filters.sort')} value={sort} onChange={(v) => setSort(v as Sort)} options={(['popular', 'likes', 'new', 'updated'] as const).map((v) => ({ value: v, label: t(`market.sort.${v}`) }))} />
        <Select className="w-40" label={t('market.loader')} value={loader} onChange={setLoader} options={[{ value: '', label: t('market.anyLoader') }, ...['fabric', 'forge', 'neoforge', 'quilt', 'vanilla'].map((l) => ({ value: l, label: loaderName(l) }))]} />
        <Button variant="primary" onClick={() => setPublishing(true)}><Upload size={14} /> {t('market.publish')}</Button>
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {['', ...TAGS].map((x) => (
          <button key={x || 'all'} onClick={() => setTag(x)} className={cx('rounded-full border px-2.5 py-1 text-[12px] transition-colors', tag === x ? 'border-accent bg-accent text-accent-fg' : 'border-line text-muted hover:bg-hover')}>
            {x ? t(tagKey(x)) : t('market.allTags')}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mb-3 text-[13px]">{error}</p>}
      {!items ? (
        <div className="grid grid-cols-2 gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[112px] rounded-[14px]" />)}</div>
      ) : !items.length && !error ? (
        <Empty icon={<Store size={20} />} title={t('market.empty')} text={t('market.emptyText')} action={<Button variant="primary" onClick={() => setPublishing(true)}>{t('market.publishFirst')}</Button>} />
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-2">
            {items.map((it) => (
              <li key={it.id}>
                <button onClick={() => void openItem(it.id)} className="flex w-full gap-3 rounded-[14px] border border-line bg-card p-3 text-left transition-colors hover:bg-hover">
                  <PackTile icon={icon(it.icon)} size={48} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-[13px] font-medium">{it.title}</span>
                      <span className="shrink-0 text-[12px] text-muted">{it.author.nick}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[12px] text-muted">{it.about || t('market.noAbout')}</span>
                    <span className="mt-auto flex items-center gap-3 pt-2 text-[12px] text-muted">
                      <span>{loaderName(it.loader)} {it.minecraft}</span>
                      <span>{t('market.mods', { n: it.mods })}</span>
                      <span className="flex-1" />
                      <span className="inline-flex items-center gap-1"><Download size={12} aria-hidden />{compact(it.downloads)}</span>
                      <span className={cx('inline-flex items-center gap-1', it.liked && 'text-fg')}><Heart size={12} aria-hidden fill={it.liked ? 'currentColor' : 'none'} />{compact(it.likes)}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {page < pages && <div className="mt-4 flex justify-center"><Button onClick={() => void load(page + 1)}>{t('mods.more')}</Button></div>}
        </>
      )}
      <ItemDialog item={open} onClose={() => setOpen(undefined)} onInstall={install} onLike={like} onRemoved={() => { setOpen(undefined); void load(1) }} />
      <PublishDialog open={publishing} onClose={() => setPublishing(false)} onDone={() => { setPublishing(false); void load(1) }} />
    </div>
  )
}

function ItemDialog({ item, onClose, onInstall, onLike, onRemoved }: { item?: Detail; onClose: () => void; onInstall: (id: number) => void; onLike: (it: MarketItem) => void; onRemoved: () => void }) {
  const { t, jobs, attempt, toast } = useApp()
  const busy = !!item && !!jobs[`market:${item.id}`] && !jobs[`market:${item.id}`].done
  const remove = async () => {
    if (!item || !confirm(t('market.confirmRemove', { name: item.title }))) return
    if (await attempt(() => api.market.remove(item.id))) {
      toast(t('market.removed'))
      onRemoved()
    }
  }
  return (
    <Modal
      open={!!item}
      onClose={onClose}
      title={item?.title ?? ''}
      width={600}
      footer={
        item && (
          <>
            {(item.can.edit || item.can.mod) && <Button onClick={() => void remove()}><Trash2 size={14} /> {t('common.remove')}</Button>}
            <Button onClick={() => onLike(item)}><Heart size={14} fill={item.liked ? 'currentColor' : 'none'} /> {item.likes}</Button>
            <Button variant="primary" disabled={busy} onClick={() => onInstall(item.id)}><Download size={14} /> {busy ? t('mods.installing') : t('share.install')}</Button>
          </>
        )
      }
    >
      {item && (
        <>
          <div className="mb-3 flex items-center gap-3">
            <PackTile icon={icon(item.icon)} size={52} />
            <div className="min-w-0 text-[12px] text-muted">
              <p>{t('market.by', { nick: item.author.nick })} · {loaderName(item.loader)} {item.minecraft} · {t('market.mods', { n: item.mods })}</p>
              <p>{t('market.stats', { d: item.downloads, rev: item.rev, date: new Date(item.updated).toLocaleDateString() })}</p>
              {item.unlisted && <p className="inline-flex items-center gap-1"><EyeOff size={12} aria-hidden /> {t('market.unlisted')}</p>}
            </div>
          </div>
          {item.tags.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5">{item.tags.map((x) => <span key={x} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">{t(tagKey(x))}</span>)}</div>}
          {item.about && <p className="mb-3 whitespace-pre-wrap text-[13px]">{item.about}</p>}
          {item.modlist.length > 0 && (
            <>
              <p className="mb-1.5 text-[12px] font-medium text-muted">{t('market.modlist')}</p>
              <p className="max-h-40 overflow-y-auto text-[12px] text-muted">{item.modlist.join(' · ')}</p>
            </>
          )}
        </>
      )}
    </Modal>
  )
}

/** Publishes a profile, or a new revision of a pack already published from it. */
function PublishDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { t, instances, attempt, toast, reloadInstances } = useApp()
  const [inst, setInst] = useState<Instance>()
  const [mine, setMine] = useState<MarketItem[]>([])
  const [title, setTitle] = useState('')
  const [about, setAbout] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [unlisted, setUnlisted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [signedIn, setSignedIn] = useState<boolean>()
  useEffect(() => {
    if (!open) return
    api.account.get().then((a) => setSignedIn(!!a), () => setSignedIn(false))
    api.market.mine().then((r) => setMine(r.items), () => setMine([]))
    setInst((i) => i ?? instances[0])
  }, [open, instances])
  // a profile that was already published fills the form with what is on the site
  const existing = inst?.market ? mine.find((m) => m.id === inst.market!.id) : undefined
  useEffect(() => {
    setTitle(existing?.title ?? inst?.name ?? '')
    setAbout(existing?.about ?? '')
    setTags(existing?.tags ?? [])
    setUnlisted(!!existing?.unlisted)
  }, [inst?.id, existing?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    if (!inst) return
    setBusy(true)
    const r = await attempt(() => api.market.publish(inst.id, { ...(existing ? { id: existing.id } : {}), title: title.trim(), about: about.trim(), tags, unlisted }))
    setBusy(false)
    if (!r) return
    await reloadInstances()
    toast(existing ? t('market.republished', { rev: r.rev }) : t('market.published'))
    onDone()
  }
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={existing ? t('market.updateTitle') : t('market.publishTitle')}
      width={560}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={busy || !inst || title.trim().length < 3 || !signedIn} onClick={() => void go()}><Upload size={14} /> {busy ? t('market.publishing') : existing ? t('market.publishUpdate') : t('market.publish')}</Button>
        </>
      }
    >
      {signedIn === false && <p role="alert" className="mb-3 rounded-[10px] border border-line p-2.5 text-[12px]">{t('market.signIn')}</p>}
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[12px] text-muted">
          {t('home.profile')}
          <Select label={t('home.profile')} value={inst?.id ?? ''} onChange={(v) => setInst(instances.find((i) => i.id === v))} options={instances.map((i) => ({ value: i.id, label: i.name, hint: `${loaderName(i.loader)} ${i.minecraft}` }))} />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-muted">
          {t('market.titleField')}
          <Input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-muted">
          {t('market.aboutField')}
          <textarea value={about} maxLength={2000} rows={4} onChange={(e) => setAbout(e.target.value)} className="resize-none rounded-[10px] border border-line bg-hover px-3 py-2 text-[13px] text-fg outline-none focus:border-fg/40" />
        </label>
        <div>
          <p className="mb-1.5 text-[12px] text-muted">{t('market.tagsField')}</p>
          <div className="flex flex-wrap gap-1.5">
            {TAGS.map((x) => {
              const on = tags.includes(x)
              return (
                <button key={x} type="button" aria-pressed={on} onClick={() => setTags((l) => (on ? l.filter((y) => y !== x) : l.length < 5 ? [...l, x] : l))} className={cx('rounded-full border px-2.5 py-1 text-[12px]', on ? 'border-accent bg-accent text-accent-fg' : 'border-line text-muted hover:bg-hover')}>
                  {t(tagKey(x))}
                </button>
              )
            })}
          </div>
        </div>
        <label className="flex items-center justify-between gap-3 text-[13px]">
          <span>
            {t('market.unlistedField')}
            <span className="block text-[12px] text-muted">{t('market.unlistedHint')}</span>
          </span>
          <Toggle label={t('market.unlistedField')} checked={unlisted} onChange={setUnlisted} />
        </label>
        <p className="text-[12px] text-muted">{existing ? t('market.updateNote') : t('market.publishNote')}</p>
      </div>
    </Modal>
  )
}

