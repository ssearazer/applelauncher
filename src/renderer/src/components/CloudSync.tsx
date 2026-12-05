import { Cloud } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CloudInfo } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Group, Modal, Row, Toggle } from '../ui'

/** Settings → Account → Cloud (supporters): settings, servers and profiles with their mods, on every computer. */
export function CloudSync() {
  const { t, attempt, toast, supporter, settings: s, setSettings, reloadInstances, reloadServers } = useApp()
  const [info, setInfo] = useState<CloudInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const en = s.language === 'en'
  const when = (ms: number) => new Date(ms).toLocaleString(en ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

  useEffect(() => {
    void api.cloud.info().then(setInfo, () => setInfo(null))
  }, [])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    await attempt(fn)
    setBusy(false)
  }
  const save = () =>
    run(async () => {
      const r = await api.cloud.save()
      setInfo(r)
      toast(r.left.length ? t('cloud.savedLeft', { list: r.left.join(', ') }) : t('cloud.saved'))
    })
  const setAuto = (on: boolean) =>
    run(async () => {
      await api.cloud.auto(on)
      setInfo((i) => (i ? { ...i, auto: on } : i))
    })
  const remove = () =>
    run(async () => {
      await api.cloud.remove()
      setInfo(await api.cloud.info())
      toast(t('cloud.removed'))
    })

  const has = !!info?.saved
  const locked = !supporter.active
  return (
    <>
      <Group title={t('cloud.title')}>
        <Row label={t('cloud.state')} hint={locked ? t('cloud.locked') : t('cloud.hint')}>
          <span className="flex items-center gap-2 text-[13px]">
            <Cloud size={14} aria-hidden className={has ? 'text-accent' : 'text-muted'} />
            {info === null ? '…' : has ? t('cloud.savedAt', { when: when(info.saved), device: info.device || '—' }) : t('cloud.empty')}
          </span>
        </Row>
        {has && info && (
          <Row label={t('cloud.contents')}>
            <span className="text-[13px] text-muted">{t('cloud.counts', { packs: info.packs.length, servers: info.servers.length, settings: info.settings })}</span>
          </Row>
        )}
        <Row label={t('cloud.auto')} hint={t('cloud.autoHint')}>
          <Toggle label={t('cloud.auto')} checked={!!info?.auto && !locked} disabled={busy || locked} onChange={setAuto} />
        </Row>
        <Row label={t('cloud.actions')}>
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="primary" disabled={busy || locked} onClick={save}>{t('cloud.save')}</Button>
            <Button size="sm" disabled={busy || !has} onClick={() => setRestoring(true)}>{t('cloud.restore')}</Button>
            {has && <Button size="sm" variant="ghost" disabled={busy} onClick={remove}>{t('cloud.remove')}</Button>}
          </div>
        </Row>
      </Group>
      {info && (
        <RestoreDialog
          open={restoring}
          info={info}
          onClose={() => setRestoring(false)}
          onDone={async () => {
            setRestoring(false)
            await Promise.all([setSettings({}), reloadInstances(), reloadServers()])
            setInfo(await api.cloud.info())
          }}
        />
      )}
    </>
  )
}

function RestoreDialog({ open, info, onClose, onDone }: { open: boolean; info: CloudInfo; onClose: () => void; onDone: () => Promise<void> }) {
  const { t, attempt, toast } = useApp()
  const missing = info.packs.filter((p) => !p.here)
  const newServers = info.servers.filter((x) => !x.here).length
  const [settings, setSettingsOn] = useState(true)
  const [servers, setServers] = useState(true)
  const [packs, setPacks] = useState<string[]>(() => missing.map((p) => p.key))
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setPacks(missing.map((p) => p.key))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const go = async () => {
    setBusy(true)
    const r = await attempt(() => api.cloud.restore({ settings, servers, packs }))
    setBusy(false)
    if (!r) return
    toast(t('cloud.restored', { settings: r.settings, servers: r.servers, packs: r.packs.length }) + (r.failed.length ? ' ' + t('cloud.failed', { list: r.failed.join(', ') }) : ''))
    await onDone()
  }
  const toggle = (k: string) => setPacks((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]))

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={t('cloud.restoreTitle')}
      width={520}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={busy || (!settings && !servers && !packs.length)} onClick={() => void go()}>{busy ? t('cloud.restoring') : t('cloud.restoreGo')}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-[13px]">
        <p className="text-muted">{t('cloud.restoreText')}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={settings} onChange={(e) => setSettingsOn(e.target.checked)} /> {t('cloud.pickSettings', { n: info.settings })}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={servers} onChange={(e) => setServers(e.target.checked)} /> {t('cloud.pickServers', { n: newServers })}
        </label>
        {info.packs.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <b className="text-[12px] font-semibold text-muted">{t('cloud.pickPacks')}</b>
            <div className="max-h-56 overflow-auto rounded-[10px] border border-line">
              {info.packs.map((p) => (
                <label key={p.key} className="flex items-center gap-2 border-b border-line px-3 py-2 last:border-b-0">
                  <input type="checkbox" disabled={p.here} checked={p.here || packs.includes(p.key)} onChange={() => toggle(p.key)} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="shrink-0 text-[12px] text-muted">{p.here ? t('cloud.here') : `${p.minecraft} · ${p.loader} · ${t('cloud.mods', { n: p.mods })}`}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
