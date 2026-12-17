import { ArrowRight, Camera, Check, ChevronDown, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { launchedAt } from '../../../shared/library'
import type { Instance, ModUpdate, ModUpdateResult, Snapshot } from '../../../shared/types'
import { api, formatBytes, useApp } from '../state'
import { Button, IconButton, Modal, Progress, Skeleton, cx } from '../ui'
import { ModIcon } from '../pages/Mods'
import { Markdown } from './Markdown'

/** "Today at 14:30" style date of a snapshot, in the launcher's language. */
export function useSnapshotDate() {
  const { settings } = useApp()
  return (at: number) => launchedAt(at, Date.now(), settings.language)
}

/* ---------- updates ---------- */

/** Finds newer releases of the installed mods and installs the chosen ones; a snapshot is saved before anything changes. */
export function UpdatesDialog({ inst, open, onClose, onDone }: { inst: Instance; open: boolean; onClose: () => void; onDone: () => void }) {
  const { t, attempt, jobs } = useApp()
  const [list, setList] = useState<ModUpdate[]>()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [notes, setNotes] = useState<Set<string>>(new Set())
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<ModUpdateResult>()
  const job = jobs[`mod:update:${inst.id}`]

  useEffect(() => {
    if (!open) return
    setList(undefined)
    setResult(undefined)
    void attempt(() => api.mods.checkUpdates(inst.id)).then((l) => {
      setList(l ?? [])
      setPicked(new Set((l ?? []).map((u) => u.file)))
    })
  }, [open, inst.id, attempt])

  const run = async () => {
    if (!list) return
    setRunning(true)
    const r = await attempt(() => api.mods.update(inst.id, list.filter((u) => picked.has(u.file)).map(({ file, title, source, projectId, versionId }) => ({ file, title, source, projectId, versionId }))))
    setRunning(false)
    if (r) {
      setResult(r)
      onDone()
    }
  }

  const toggle = (file: string) => setPicked((p) => {
    const n = new Set(p)
    if (n.has(file)) n.delete(file)
    else n.add(file)
    return n
  })
  const all = !!list?.length && picked.size === list.length

  const footer = result ? (
    <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>
  ) : list?.length ? (
    <>
      <Button onClick={onClose} disabled={running}>{t('common.cancel')}</Button>
      <Button variant="primary" onClick={() => void run()} disabled={running || picked.size === 0}>{t('upd.run', { n: picked.size })}</Button>
    </>
  ) : undefined

  return (
    <Modal open={open} onClose={() => !running && onClose()} title={t('upd.title')} width={600} footer={footer}>
      {!list && (
        <div className="space-y-2">
          <p className="text-[13px] text-muted">{t('upd.checking')}</p>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[52px] rounded-[12px]" />)}
        </div>
      )}
      {list && !result && !running && list.length === 0 && <p className="py-6 text-center text-[13px] text-muted">{t('upd.none')}</p>}
      {list && !result && !running && list.length > 0 && (
        <>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-medium">{t('upd.found', { n: list.length })}</p>
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-muted">
              <input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(list.map((u) => u.file)))} className="accent-[var(--accent)]" />
              {t('upd.all')}
            </label>
          </div>
          <ul className="flex max-h-[46vh] flex-col gap-1.5 overflow-y-auto">
            {list.map((u) => (
              <li key={u.file}>
                <label className={cx('flex cursor-pointer items-center gap-3 rounded-[12px] border border-line p-2.5 transition-colors hover:bg-hover', !picked.has(u.file) && 'opacity-60')}>
                  <input type="checkbox" checked={picked.has(u.file)} onChange={() => toggle(u.file)} className="accent-[var(--accent)]" />
                  <ModIcon url={u.iconUrl ?? undefined} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{u.title}</span>
                    <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
                      <span className="truncate">{u.from}</span>
                      <ArrowRight size={12} className="shrink-0" aria-hidden />
                      <span className="truncate text-fg">{u.to}</span>
                    </span>
                  </span>
                  {u.changelog && (
                    <button
                      type="button"
                      aria-expanded={notes.has(u.file)}
                      onClick={(e) => { e.preventDefault(); setNotes((n) => { const x = new Set(n); x.has(u.file) ? x.delete(u.file) : x.add(u.file); return x }) }}
                      className="flex h-7 shrink-0 items-center gap-1 rounded-[8px] border border-line px-2.5 text-[12px] font-medium text-muted transition-colors hover:text-fg"
                    >
                      {t('upd.notes')} <ChevronDown size={12} className={cx('transition-transform', notes.has(u.file) && 'rotate-180')} aria-hidden />
                    </button>
                  )}
                </label>
                {u.changelog && notes.has(u.file) && (
                  <div className="mx-2.5 mt-1 max-h-48 overflow-y-auto rounded-[10px] bg-hover px-3 py-2 text-[12px] leading-[1.5] text-muted"><Markdown text={u.changelog} /></div>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-muted">{t('upd.note')}</p>
        </>
      )}
      {running && (
        <div className="py-4">
          <p className="mb-2 truncate text-[13px]">{job?.title ?? t('upd.working')}</p>
          <Progress value={job?.progress} />
        </div>
      )}
      {result && (
        <div className="py-2">
          <p className="text-[14px] font-semibold">{t('upd.done', { n: result.updated })}</p>
          {result.failed.length > 0 && (
            <div className="mt-2">
              <p className="text-[12px] text-muted">{t('upd.failed', { n: result.failed.length })}</p>
              <ul className="mt-1 text-[12px]">{result.failed.map((f) => <li key={f.title}><span className="font-medium">{f.title}</span><span className="text-muted">: {f.error}</span></li>)}</ul>
            </div>
          )}
          <p className="mt-3 text-[12px] text-muted">{t('upd.rollback')}</p>
        </div>
      )}
    </Modal>
  )
}

/* ---------- snapshots ---------- */

export function SnapshotsDialog({ inst, open, onClose, onChanged }: { inst: Instance; open: boolean; onClose: () => void; onChanged: () => void }) {
  const { t, attempt, toast } = useApp()
  const when = useSnapshotDate()
  const [list, setList] = useState<Snapshot[]>()
  const [busy, setBusy] = useState(false)
  const reload = async () => setList((await attempt(() => api.snapshots.list(inst.id))) ?? [])
  useEffect(() => {
    if (open) {
      setList(undefined)
      void reload()
    }
  }, [open, inst.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true)
    const ok = (await attempt(fn)) !== undefined
    setBusy(false)
    if (ok && done) toast(done)
    await reload()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('snap.title')}
      width={560}
      footer={<Button onClick={() => void act(() => api.snapshots.create(inst.id), t('snap.created'))} disabled={busy}><Camera size={14} /> {t('snap.create')}</Button>}
    >
      <p className="mb-3 text-[12px] text-muted">{t('snap.hint')}</p>
      {!list && <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-[56px] rounded-[12px]" />)}</div>}
      {list?.length === 0 && <p className="py-6 text-center text-[13px] text-muted">{t('snap.empty')}</p>}
      {!!list?.length && (
        <ul className="flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto">
          {list.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-[12px] border border-line p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">{when(s.created)}</p>
                <p className="truncate text-[12px] text-muted">{t(`snap.reason.${s.reason}`)} · {t('snap.mods', { n: s.mods })}{s.bytes ? ` · ${formatBytes(s.bytes)}` : ''}</p>
              </div>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => {
                  if (!confirm(t('snap.restoreConfirm', { date: when(s.created) }))) return
                  void act(async () => {
                    await api.snapshots.restore(inst.id, s.id)
                    onChanged()
                    return true
                  }, t('snap.restored'))
                }}
              >
                <RotateCcw size={13} /> {t('snap.restore')}
              </Button>
              <IconButton label={t('snap.remove')} disabled={busy} onClick={() => void act(() => api.snapshots.remove(inst.id, s.id).then(() => true))}>
                <Trash2 size={15} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

/* ---------- updates across every build ---------- */

/** Checks every modded build for newer add-ons and updates the chosen builds in one go; each build gets a snapshot first. */
export function AllUpdatesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, attempt, instances } = useApp()
  const modded = instances.filter((i) => i.loader !== 'vanilla')
  const [found, setFound] = useState<{ inst: Instance; list: ModUpdate[] }[]>()
  const [checked, setChecked] = useState(0)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [running, setRunning] = useState<string>()
  const [done, setDone] = useState<{ name: string; updated: number; failed: number }[]>()
  const [queue, setQueue] = useState<{ id: string; name: string; n: number }[]>([])
  const [finished, setFinished] = useState<string[]>([])

  useEffect(() => {
    if (!open) return
    let gone = false
    setFound(undefined)
    setDone(undefined)
    setChecked(0)
    void (async () => {
      const out: { inst: Instance; list: ModUpdate[] }[] = []
      // one build at a time: Modrinth and CurseForge limit how fast they may be asked
      for (const inst of modded) {
        const list = await api.mods.checkUpdates(inst.id).catch(() => [] as ModUpdate[])
        if (gone) return
        if (list.length) out.push({ inst, list })
        setChecked((n) => n + 1)
      }
      setFound(out)
      setPicked(new Set(out.map((f) => f.inst.id)))
    })()
    return () => {
      gone = true
    }
    // the list of builds is read once per opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const run = async () => {
    if (!found) return
    const results: { name: string; updated: number; failed: number }[] = []
    const todo = found.filter((f) => picked.has(f.inst.id))
    setQueue(todo.map((f) => ({ id: f.inst.id, name: f.inst.name, n: f.list.length })))
    setFinished([])
    for (const { inst, list } of todo) {
      setRunning(inst.name)
      const r = await attempt(() => api.mods.update(inst.id, list.map(({ file, title, source, projectId, versionId }) => ({ file, title, source, projectId, versionId }))))
      results.push({ name: inst.name, updated: r?.updated ?? 0, failed: r ? r.failed.length : list.length })
      setFinished((f) => [...f, inst.id])
    }
    setRunning(undefined)
    setDone(results)
  }
  const total = found?.filter((f) => picked.has(f.inst.id)).reduce((n, f) => n + f.list.length, 0) ?? 0
  const toggle = (id: string) => setPicked((p) => {
    const n = new Set(p)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })

  const footer = done ? (
    <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>
  ) : found?.length ? (
    <>
      <Button onClick={onClose} disabled={!!running}>{t('common.cancel')}</Button>
      <Button variant="primary" onClick={() => void run()} disabled={!!running || total === 0}>{t('upd.run', { n: total })}</Button>
    </>
  ) : undefined

  return (
    <Modal open={open} onClose={() => !running && onClose()} title={t('updAll.title')} width={600} footer={footer}>
      {!found && (
        <div className="space-y-2">
          <p className="text-[13px] text-muted">{t('updAll.checking', { n: checked, total: modded.length })}</p>
          <Progress value={modded.length ? checked / modded.length : undefined} />
        </div>
      )}
      {found && !done && !running && found.length === 0 && <p className="py-6 text-center text-[13px] text-muted">{t('updAll.none')}</p>}
      {found && !done && !running && found.length > 0 && (
        <>
          <p className="mb-2 text-[12px] text-muted">{t('updAll.hint')}</p>
          <ul className="flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto">
            {found.map(({ inst, list }) => (
              <li key={inst.id}>
                <label className={cx('flex cursor-pointer items-start gap-3 rounded-[12px] border border-line p-3 transition-colors hover:bg-hover', !picked.has(inst.id) && 'opacity-60')}>
                  <input type="checkbox" checked={picked.has(inst.id)} onChange={() => toggle(inst.id)} className="mt-1 accent-[var(--accent)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{inst.name} · {t('upd.found', { n: list.length })}</span>
                    <span className="block truncate text-[12px] text-muted">{list.map((u) => u.title).join(', ')}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      {running && (
        // a spinning ring, a shimmering bar over all packs and a checklist that ticks off pack after pack
        <div className="flex flex-col items-center gap-4 py-3" aria-live="polite">
          <div className="upd-orbit relative grid size-16 place-items-center rounded-full">
            <RefreshCw size={24} className="upd-spin text-accent" aria-hidden />
          </div>
          <p className="text-[13.5px] font-medium">{t('updAll.running', { name: running })}</p>
          <div className="w-full">
            <div className="upd-bar h-2 overflow-hidden rounded-full bg-hover">
              <div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out" style={{ width: `${Math.max(6, ((finished.length + 0.5) / Math.max(1, queue.length)) * 100)}%` }} />
            </div>
            <p className="mt-1.5 text-right text-[11.5px] text-muted tabular-nums">{finished.length} / {queue.length}</p>
          </div>
          <ul className="flex w-full flex-col gap-1">
            {queue.map((q) => {
              const ok = finished.includes(q.id), now = !ok && q.name === running
              return (
                <li key={q.id} className={cx('upd-row flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[12.5px] transition-colors', now ? 'bg-hover text-fg' : ok ? 'text-fg' : 'text-muted')}>
                  {ok ? <Check size={14} className="upd-pop text-accent" aria-hidden /> : now ? <RefreshCw size={14} className="upd-spin" aria-hidden /> : <span className="size-[14px] rounded-full border border-line" aria-hidden />}
                  <span className="flex-1 truncate">{q.name}</span>
                  <span className="text-muted tabular-nums">{t('upd.found', { n: q.n })}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {done && (
        <ul className="flex flex-col gap-1.5">
          {done.map((d) => (
            <li key={d.name} className="flex justify-between rounded-[12px] border border-line p-3 text-[13px]">
              <span className="truncate font-medium">{d.name}</span>
              <span className="text-muted">{t('updAll.result', { n: d.updated })}{d.failed ? ` · ${t('updAll.failed', { n: d.failed })}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
