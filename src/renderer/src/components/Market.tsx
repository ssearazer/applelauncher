import { Blocks, Crown, Download, EyeOff, Heart, RefreshCw, Store, Trash2, Upload } from 'lucide-react'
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
/** Each pack gets its own cover colour, the same every time, from its number. */
const cover = (id: number) => {
  const h = (id * 47) % 360
  return `radial-gradient(120% 140% at 0% 0%, hsl(${h} 70% 55% / .55), transparent 60%), radial-gradient(120% 140% at 100% 100%, hsl(${(h + 60) % 360} 70% 50% / .45), transparent 60%), var(--hover)`
}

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
  const isBusy = (id: number) => !!jobs[`market:${id}`] && !jobs[`market:${id}`].done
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
      {/* what this tab is, and the way to add your own */}
      <section className="mb-4 flex items-center gap-4 overflow-hidden rounded-[20px] border border-line p-5" style={{ background: 'radial-gradient(500px 200px at 100% 0%, color-mix(in srgb, var(--accent) 18%, transparent), transparent 70%), var(--card)' }}>
        <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-hover text-accent"><Store size={22} aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{t('market.heroTitle')}</h2>
          <p className="text-[12.5px] text-muted">{t('market.heroText')}</p>
        </div>
        <Button variant="primary" onClick={() => setPublishing(true)}><Upload size={14} /> {t('market.publish')}</Button>
      </section>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchField value={q} onChange={setQ} placeholder={t('market.search')} className="min-w-[220px] flex-1" />
        <Select className="w-44" label={t('filters.sort')} value={sort} onChange={(v) => setSort(v as Sort)} options={(['popular', 'likes', 'new', 'updated'] as const).map((v) => ({ value: v, label: t(`market.sort.${v}`) }))} />
        <Select className="w-40" label={t('market.loader')} value={loader} onChange={setLoader} options={[{ value: '', label: t('market.anyLoader') }, ...['fabric', 'forge', 'neoforge', 'quilt', 'vanilla'].map((l) => ({ value: l, label: loaderName(l) }))]} />
      </div>
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        {['', ...TAGS].map((x) => (
          <button key={x || 'all'} onClick={() => setTag(x)} className={cx('shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors', tag === x ? 'border-accent bg-accent text-accent-fg' : 'border-line text-muted hover:bg-hover hover:text-fg')}>
            {x ? t(tagKey(x)) : t('market.allTags')}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mb-3 text-[13px]">{error}</p>}
      {!items ? (
        <div className="grid grid-cols-3 gap-3 min-[1700px]:grid-cols-4">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[236px] rounded-[18px]" />)}</div>
      ) : !items.length && !error ? (
        <Empty icon={<Store size={20} />} title={t('market.empty')} text={t('market.emptyText')} action={<Button variant="primary" onClick={() => setPublishing(true)}>{t('market.publishFirst')}</Button>} />
      ) : (
        <>
          {/* the most popular pack opens the list in a large card, when nothing is filtered */}
          {!q && !tag && !loader && sort === 'popular' && items[0] && (
            <Featured it={items[0]} busy={isBusy(items[0].id)} onOpen={() => void openItem(items[0].id)} onInstall={() => void install(items[0].id)} onLike={() => void like(items[0])} />
          )}
          <ul className="grid grid-cols-3 gap-3 min-[1700px]:grid-cols-4">
            {(!q && !tag && !loader && sort === 'popular' ? items.slice(1) : items).map((it) => (
              <PackCard key={it.id} it={it} busy={isBusy(it.id)} onOpen={() => void openItem(it.id)} onInstall={() => void install(it.id)} onLike={() => void like(it)} />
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

type CardProps = { it: MarketItem; busy: boolean; onOpen: () => void; onInstall: () => void; onLike: () => void }

function LikeButton({ it, onLike }: { it: MarketItem; onLike: () => void }) {
  const { t } = useApp()
  return (
    <button type="button" onClick={onLike} aria-pressed={!!it.liked} aria-label={t('market.like')} title={t('market.like')} className={cx('relative inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors', it.liked ? 'border-[#ff375f]/50 bg-[#ff375f]/12 text-[#ff375f]' : 'border-line text-muted hover:text-fg')}>
      <Heart size={13} aria-hidden fill={it.liked ? 'currentColor' : 'none'} />{compact(it.likes)}
    </button>
  )
}

/** A pack in the list: a cover in its own colour, who made it, what is inside; like and install without opening it. */
function PackCard({ it, busy, onOpen, onInstall, onLike }: CardProps) {
  const { t } = useApp()
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-[18px] border border-line bg-card transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-fg/20 hover:shadow-[var(--shadow-pop)]">
      <button type="button" onClick={onOpen} aria-label={it.title} className="absolute inset-0 z-0" />
      <div className="pointer-events-none relative grid h-[92px] place-items-center" style={{ background: cover(it.id) }}>
        <span className="transition-transform duration-300 group-hover:scale-110"><PackTile icon={icon(it.icon)} size={52} /></span>
        <span className="absolute top-2.5 left-2.5 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">{loaderName(it.loader)} {it.minecraft}</span>
      </div>
      <div className="pointer-events-none relative flex flex-1 flex-col p-3.5">
        <span className="truncate text-[14px] font-semibold">{it.title}</span>
        <span className="truncate text-[12px] text-muted">{t('market.by', { nick: it.author.nick })}</span>
        <span className="mt-1.5 line-clamp-2 min-h-[34px] text-[12px] leading-[17px] text-muted">{it.about || t('market.noAbout')}</span>
        {it.tags.length > 0 && <span className="mt-2 flex gap-1 overflow-hidden">{it.tags.slice(0, 2).map((x) => <span key={x} className="shrink-0 rounded-full border border-line px-2 py-px text-[10.5px] text-muted">{t(tagKey(x))}</span>)}</span>}
        <span className="mt-auto flex items-center gap-2 pt-3 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1"><Blocks size={12} aria-hidden />{it.mods}</span>
          <span className="inline-flex items-center gap-1"><Download size={12} aria-hidden />{compact(it.downloads)}</span>
          <span className="flex-1" />
          <span className="pointer-events-auto"><LikeButton it={it} onLike={onLike} /></span>
          <button type="button" disabled={busy} onClick={onInstall} aria-label={t('share.install')} title={t('share.install')} className="pointer-events-auto relative grid size-8 place-items-center rounded-full bg-accent text-accent-fg transition-transform duration-150 hover:scale-105 disabled:opacity-50">
            <Download size={14} aria-hidden />
          </button>
        </span>
      </div>
    </li>
  )
}

/** The pack players like most, as a wide card above the list. */
function Featured({ it, busy, onOpen, onInstall, onLike }: CardProps) {
  const { t } = useApp()
  return (
    <div className="group relative mb-3 flex overflow-hidden rounded-[20px] border border-line bg-card transition-[box-shadow,border-color] duration-200 hover:border-fg/20 hover:shadow-[var(--shadow-pop)]">
      <button type="button" onClick={onOpen} aria-label={it.title} className="absolute inset-0 z-0" />
      <div className="pointer-events-none relative grid w-[220px] shrink-0 place-items-center" style={{ background: cover(it.id) }}>
        <span className="transition-transform duration-300 group-hover:scale-110"><PackTile icon={icon(it.icon)} size={76} /></span>
      </div>
      <div className="pointer-events-none relative flex min-w-0 flex-1 flex-col p-5">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-fg"><Crown size={11} aria-hidden />{t('market.featured')}</span>
        <span className="mt-2 truncate text-[20px] font-bold tracking-[-0.02em]">{it.title}</span>
        <span className="text-[12.5px] text-muted">{t('market.by', { nick: it.author.nick })} · {loaderName(it.loader)} {it.minecraft} · {t('market.mods', { n: it.mods })}</span>
        <span className="mt-2 line-clamp-2 text-[13px] text-muted">{it.about || t('market.noAbout')}</span>
        <span className="mt-auto flex items-center gap-2 pt-4">
          <button type="button" disabled={busy} onClick={onInstall} className="pointer-events-auto relative inline-flex h-9 items-center gap-2 rounded-[11px] bg-accent px-4 text-[13px] font-semibold text-accent-fg transition-transform hover:-translate-y-px disabled:opacity-50">
            <Download size={14} aria-hidden />{busy ? t('mods.installing') : t('share.install')}
          </button>
          <span className="pointer-events-auto"><LikeButton it={it} onLike={onLike} /></span>
          <span className="ml-2 inline-flex items-center gap-1 text-[12px] text-muted"><Download size={12} aria-hidden />{compact(it.downloads)}</span>
        </span>
      </div>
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
          <div className="mb-4 flex items-center gap-4 rounded-[16px] p-4" style={{ background: cover(item.id) }}>
            <PackTile icon={icon(item.icon)} size={60} />
            <div className="min-w-0 text-[12.5px]">
              <p className="font-medium">{t('market.by', { nick: item.author.nick })}</p>
              <p className="text-muted">{loaderName(item.loader)} {item.minecraft} · {new Date(item.updated).toLocaleDateString()}</p>
              {item.unlisted && <p className="inline-flex items-center gap-1 text-muted"><EyeOff size={12} aria-hidden /> {t('market.unlisted')}</p>}
            </div>
          </div>
          <div className="mb-4 grid grid-cols-4 gap-2">
            {([[t('market.statDl'), compact(item.downloads)], [t('market.statLikes'), compact(item.likes)], [t('market.statMods'), String(item.mods)], [t('market.statRev'), String(item.rev)]] as const).map(([k, v]) => (
              <div key={k} className="rounded-[12px] border border-line p-2.5 text-center">
                <div className="text-[17px] font-semibold">{v}</div>
                <div className="text-[11px] text-muted">{k}</div>
              </div>
            ))}
          </div>
          {item.tags.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5">{item.tags.map((x) => <span key={x} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">{t(tagKey(x))}</span>)}</div>}
          {item.about && <p className="mb-3 whitespace-pre-wrap text-[13px]">{item.about}</p>}
          {item.modlist.length > 0 && (
            <>
              <p className="mb-1.5 text-[12px] font-medium text-muted">{t('market.modlist')}</p>
              <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">{item.modlist.map((m) => <span key={m} className="rounded-[8px] bg-hover px-2 py-0.5 text-[11.5px]">{m}</span>)}</div>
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

