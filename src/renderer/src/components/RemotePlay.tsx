import { Smartphone } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { api, useApp } from '../state'
import { Button, Group, Modal, Row, Toggle } from '../ui'

/** The phone asked (applelauncher.site/remote) to start the game on this PC: one click sets the helper up. */
export function RemoteInviteDialog() {
  const { t, attempt, toast } = useApp()
  const [invite, setInvite] = useState<{ device: string; at: number }>()
  const [busy, setBusy] = useState(false)
  useEffect(() => api.remote.onInvite(setInvite), [])
  const close = () => setInvite(undefined)
  const decline = async () => {
    close()
    await api.remote.decline().catch(() => undefined)
  }
  const enable = async () => {
    setBusy(true)
    const ok = await attempt(() => api.remote.enable().then(() => true))
    setBusy(false)
    if (ok === undefined) return
    close()
    toast(t('remote.enabled'))
  }
  return (
    <Modal
      open={!!invite}
      onClose={close}
      title={t('remote.title')}
      width={480}
      footer={
        <>
          <Button onClick={() => void decline()}>{t('remote.decline')}</Button>
          <Button variant="primary" disabled={busy} onClick={() => void enable()}><Smartphone size={14} /> {busy ? t('remote.enabling') : t('remote.allow')}</Button>
        </>
      }
    >
      <p className="text-[14px] font-medium">{t('remote.asks', { device: invite?.device ?? '' })}</p>
      <p className="mt-2 text-[13px] text-muted">{t('remote.explain')}</p>
    </Modal>
  )
}

/** Settings → Launcher: the same switch, on or off without the phone. */
export function RemoteSettings() {
  const { t, attempt, toast } = useApp()
  const [info, setInfo] = useState<{ supported: boolean; enabled: boolean; installed: boolean }>()
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => void api.remote.info().then(setInfo, () => undefined), [])
  useEffect(load, [load])
  if (!info?.supported) return null
  const toggle = async (on: boolean) => {
    setBusy(true)
    const r = await attempt(() => (on ? api.remote.enable() : api.remote.disable()).then(() => true))
    setBusy(false)
    load()
    if (r !== undefined) toast(t(on ? 'remote.enabled' : 'remote.disabled'))
  }
  return (
    <Group title={t('remote.title')}>
      <Row label={t('remote.switch')} hint={t('remote.hint')}>
        <Toggle label={t('remote.switch')} checked={info.enabled} disabled={busy || !info.installed} onChange={(v) => void toggle(v)} />
      </Row>
    </Group>
  )
}
