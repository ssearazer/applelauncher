// Compare two modpacks side by side and copy mods from one into the other (the right version is picked for the target).
import { ArrowLeftRight, ArrowRight, Check, Copy } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { compareMods, modKey } from '../../../shared/compare'
import type { Instance, ModFile } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Modal, Select, Skeleton, cx } from '../ui'
import { ModIcon } from '../pages/Mods'

/** Installs the mods into the target pack one by one; mods without a catalog page cannot be copied. */
export async function copyMods(target: Instance, mods: ModFile[]): Promise<{ ok: number; failed: string[] }> {
  let ok = 0
  const failed: string[] = []
  for (const m of mods) {
    if (!m.projectId) { failed.push(m.title); continue }
    await api.mods.install(target.id, m.projectId, m.source ?? 'modrinth').then(() => ok++, () => failed.push(m.title))
  }
  return { ok, failed }
}

function Column({ title, list, picked, onPick, tone }: { title: string; list: ModFile[]; picked?: Set<string>; onPick?: (k: string) => void; tone?: 'a' | 'b' | 'both' }) {
  return (
    <section className="flex min-h-0 flex-col rounded-[14px] border border-line">
      <h4 className={cx('flex items-center justify-between border-b border-line px-3 py-2 text-[12.5px] font-semibold', tone === 'both' && 'text-muted')}>{title}<span className="text-muted tabular-nums">{list.length}</span></h4>
      <ul className="flex max-h-[42vh] flex-col gap-0.5 overflow-y-auto p-1.5">
        {list.map((m) => {
          const k = modKey(m)
          const can = !!onPick && !!m.projectId
          return (
            <li key={m.file}>
              <button type="button" disabled={!can} onClick={() => onPick?.(k)} aria-pressed={picked?.has(k)}
                className={cx('flex w-full items-center gap-2 rounded-[9px] px-2 py-1.5 text-left text-[12.5px] transition-colors', can && 'hover:bg-hover', picked?.has(k) && 'bg-accent/10')}>
                {onPick && <span className={cx('grid size-4 shrink-0 place-items-center rounded-[5px] border', picked?.has(k) ? 'border-accent bg-accent text-accent-fg' : 'border-line', !can && 'opacity-30')}>{picked?.has(k) && <Check size={10} strokeWidth={3} />}</span>}
                <ModIcon url={m.iconUrl} size={24} />
                <span className="min-w-0 flex-1 truncate">{m.title}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function CompareDialog({ base, open, onClose }: { base?: Instance; open: boolean; onClose: () => void }) {
  const { t, instances, toast } = useApp()
  const modded = instances.filter((i) => i.loader !== 'vanilla')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [ma, setMa] = useState<ModFile[]>()
  const [mb, setMb] = useState<ModFile[]>()
  const [pickA, setPickA] = useState<Set<string>>(new Set())
  const [pickB, setPickB] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    const first = base?.id ?? modded[0]?.id ?? ''
    setA(first)
    setB(modded.find((i) => i.id !== first)?.id ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, base?.id])
  const load = (id: string, set: (v?: ModFile[]) => void) => { set(undefined); if (id) void api.mods.list(id).then(set, () => set([])) }
  useEffect(() => { load(a, setMa); setPickA(new Set()) }, [a])
  useEffect(() => { load(b, setMb); setPickB(new Set()) }, [b])
  const diff = useMemo(() => (ma && mb ? compareMods(ma, mb) : undefined), [ma, mb])
  const ia = instances.find((i) => i.id === a), ib = instances.find((i) => i.id === b)
  const toggle = (set: (f: (p: Set<string>) => Set<string>) => void) => (k: string) => set((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const copy = async (from: ModFile[], keys: Set<string>, to: Instance) => {
    setBusy(true)
    const r = await copyMods(to, from.filter((m) => keys.has(modKey(m))))
    setBusy(false)
    toast(r.failed.length ? t('cmp.copiedPartly', { n: r.ok, name: to.name, failed: r.failed.join(', ') }) : t('cmp.copied', { n: r.ok, name: to.name }))
    load(a, setMa)
    load(b, setMb)
    setPickA(new Set())
    setPickB(new Set())
  }
  const opts = modded.map((i) => ({ value: i.id, label: `${i.name} · ${i.minecraft}` }))
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={t('cmp.title')} width={860}
      footer={<Button onClick={onClose} disabled={busy}>{t('common.close')}</Button>}>
      <div className="mb-3 flex items-center gap-2">
        <Select className="flex-1" label={t('cmp.a')} value={a} onChange={setA} options={opts} />
        <button type="button" aria-label={t('cmp.swap')} title={t('cmp.swap')} onClick={() => { setA(b); setB(a) }} className="grid size-9 shrink-0 place-items-center rounded-[10px] text-muted hover:bg-hover hover:text-fg"><ArrowLeftRight size={16} /></button>
        <Select className="flex-1" label={t('cmp.b')} value={b} onChange={setB} options={opts} />
      </div>
      {!diff ? <Skeleton className="h-[240px] rounded-[14px]" /> : a === b ? <p className="py-8 text-center text-[13px] text-muted">{t('cmp.same')}</p> : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Column title={t('cmp.onlyIn', { name: ia?.name ?? '' })} list={diff.onlyA} picked={pickA} onPick={toggle(setPickA)} tone="a" />
            <Column title={t('cmp.both')} list={diff.both} tone="both" />
            <Column title={t('cmp.onlyIn', { name: ib?.name ?? '' })} list={diff.onlyB} picked={pickB} onPick={toggle(setPickB)} tone="b" />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy || !pickA.size || !ib} onClick={() => ib && ma && void copy(ma, pickA, ib)}><Copy size={13} /> {t('cmp.copyTo', { n: pickA.size, name: ib?.name ?? '' })} <ArrowRight size={13} /></Button>
            <span className="flex-1" />
            <Button size="sm" disabled={busy || !pickB.size || !ia} onClick={() => ia && mb && void copy(mb, pickB, ia)}><Copy size={13} /> {t('cmp.copyTo', { n: pickB.size, name: ia?.name ?? '' })}</Button>
          </div>
          <p className="mt-2 text-[12px] text-muted">{t('cmp.note')}</p>
        </>
      )}
    </Modal>
  )
}
