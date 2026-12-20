import { Archive, CloudDownload, CloudUpload, Globe, Lock, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CloudWorld, Instance, WorldInfo } from '../../../shared/types'
import { api, formatBytes, useApp } from '../state'
import { Button, IconButton, Modal, Segmented, Skeleton, Toggle } from '../ui'
import { useSnapshotDate } from './ModTools'

/** Copies of the profile's worlds: made before each launch (supporters), restored in one click. */
export function WorldBackupsDialog({ inst, open, onClose }: { inst: Instance; open: boolean; onClose: () => void }) {
  const { t, attempt, toast, supporter, settings: s, setSettings, dialogs, launch } = useApp()
  const when = useSnapshotDate()
  const [list, setList] = useState<WorldInfo[]>()
  const [busy, setBusy] = useState(false)
  // worlds in the cloud: only with a site account (and for supporters)
  const [cloud, setCloud] = useState<{ worlds: CloudWorld[]; slots: number } | null>()
  const reloadCloud = async () => {
    if (!supporter.active || !(await api.account.get().catch(() => null))) return setCloud(null)
    setCloud(await api.worlds.cloudList().catch(() => null))
  }
  const reload = async () => {
    setList((await attempt(() => api.worlds.list(inst.id))) ?? [])
    await reloadCloud()
  }
  useEffect(() => {
    if (open) {
      setList(undefined)
      void reload()
    }
  }, [open, inst.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    const ok = (await attempt(async () => (await fn(), true))) !== undefined
    setBusy(false)
    if (ok) toast(done)
    await reload()
  }
  const running = launch.phase === 'running' && launch.instanceId === inst.id
  return (
    <Modal open={open} onClose={onClose} title={t('worlds.title')} width={600}>
      {!supporter.active ? (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-[12px] border border-line p-3 text-[12.5px] text-muted">
          <span className="flex items-center gap-2"><Lock size={13} aria-hidden />{t('worlds.locked')}</span>
          <Button size="sm" onClick={() => dialogs.setSupport('perks')}>{t('poll.support')}</Button>
        </div>
      ) : (
        <div className="mb-3 flex items-center justify-between gap-4 rounded-[12px] border border-line p-3">
          <div>
            <div className="text-[13px] font-medium">{t('worlds.auto')}</div>
            <div className="text-[12px] text-muted">{t('worlds.autoHint')}</div>
          </div>
          <Toggle label={t('worlds.auto')} checked={s.worldBackups} onChange={(v) => void setSettings({ worldBackups: v })} />
        </div>
      )}
      {supporter.active && s.worldBackups && (
        <div className="mb-3 flex items-center justify-between gap-4 rounded-[12px] border border-line p-3">
          <div>
            <div className="text-[13px] font-medium">{t('worlds.every')}</div>
            <div className="text-[12px] text-muted">{t('worlds.everyHint')}</div>
          </div>
          <Segmented
            label={t('worlds.every')}
            value={String(s.worldBackupEvery ?? 0)}
            onChange={(v) => void setSettings({ worldBackupEvery: Number(v) as 0 | 10 | 20 | 30 | 60 })}
            options={[{ value: '0', label: t('worlds.everyOff') }, ...['10', '20', '30', '60'].map((m) => ({ value: m, label: `${m} ${s.language === 'en' ? 'min' : 'мин'}` }))]}
          />
        </div>
      )}
      {!list && <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-[72px] rounded-[12px]" />)}</div>}
      {list?.length === 0 && <p className="py-6 text-center text-[13px] text-muted">{t('worlds.empty')}</p>}
      <ul className="flex max-h-[55vh] flex-col gap-2 overflow-y-auto">
        {list?.map((w) => (
          <li key={w.name} className="rounded-[12px] border border-line p-3">
            <div className="flex items-center gap-2">
              <Globe size={15} className="shrink-0 text-accent" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">{w.name}</p>
                <p className="text-[12px] text-muted">{w.exists ? t('worlds.played', { date: when(w.played) }) : t('worlds.gone')}</p>
              </div>
              {supporter.active && w.exists && (
                <Button size="sm" disabled={busy || running} onClick={() => void act(() => api.worlds.backup(inst.id, w.name), t('worlds.saved'))}>
                  <Archive size={13} /> {t('worlds.backupNow')}
                </Button>
              )}
              {cloud && w.exists && (
                <IconButton label={t('worlds.toCloud')} disabled={busy || running} onClick={() => void act(() => api.worlds.cloudUpload(inst.id, w.name), t('worlds.inCloud', { world: w.name }))}>
                  <CloudUpload size={15} />
                </IconButton>
              )}
            </div>
            {w.backups.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 border-t border-line pt-2">
                {w.backups.map((b) => (
                  <li key={b.id} className="flex items-center gap-2 text-[12px]">
                    <span className="flex-1 text-muted">{when(b.time)} · {t(`worlds.reason.${b.reason}`)} · {formatBytes(b.size)}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy || running || !supporter.active}
                      onClick={() => {
                        if (!confirm(t('worlds.restoreConfirm', { world: w.name, date: when(b.time) }))) return
                        void act(() => api.worlds.restore(inst.id, w.name, b.id), t('worlds.restored'))
                      }}
                    >
                      <RotateCcw size={12} /> {t('worlds.restore')}
                    </Button>
                    <IconButton label={t('common.remove')} disabled={busy} onClick={() => void act(() => api.worlds.remove(inst.id, w.name, b.id), t('worlds.removed'))}>
                      <Trash2 size={13} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {cloud && (
        <section className="mt-4 border-t border-line pt-3">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-[13px] font-semibold">{t('worlds.cloud')}</h3>
            <span className="text-[12px] text-muted">{t('worlds.cloudSlots', { n: cloud.worlds.length, max: cloud.slots })}</span>
          </div>
          {cloud.worlds.length === 0 ? (
            <p className="text-[12px] text-muted">{t('worlds.cloudEmpty')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {cloud.worlds.map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-[12px]">
                  <span className="min-w-0 flex-1 truncate"><span className="font-medium text-fg">{c.world}</span> <span className="text-muted">· {c.pack} · {when(c.saved)} · {formatBytes(c.size)}</span></span>
                  <Button size="sm" variant="ghost" disabled={busy || running} onClick={() => {
                    if (!confirm(t('worlds.cloudConfirm', { world: c.world, pack: inst.name }))) return
                    void act(() => api.worlds.cloudRestore(inst.id, c.id, c.world), t('worlds.restored'))
                  }}><CloudDownload size={12} /> {t('worlds.cloudGet')}</Button>
                  <IconButton label={t('common.remove')} disabled={busy} onClick={() => { if (confirm(t('worlds.cloudRemove', { world: c.world }))) void act(() => api.worlds.cloudRemove(c.id), t('worlds.removed')) }}>
                    <Trash2 size={13} />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Modal>
  )
}
