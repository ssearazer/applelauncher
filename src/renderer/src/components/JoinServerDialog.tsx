import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { versionFits, type Server } from '../../../shared/servers'
import { useServerStatus } from '../server-status'
import { api, useApp } from '../state'
import { Button, Modal, cx } from '../ui'
import { Block } from './Block'
import { LOADER_NAME } from './InstanceDialog'
import { PackTile } from './PackIcon'

/**
 * "Join" on a server: asks which profile to play it with, then starts that profile and connects to the server.
 * The profile used last time is preselected; profiles that match the server's game version are marked.
 */
export function JoinServerDialog() {
  const { join, servers } = useApp()
  const server = servers.find((s) => s.id === join.serverId)
  // keep the last server while the window fades out
  const [shown, setShown] = useState(server)
  useEffect(() => {
    if (server) setShown(server)
  }, [server])
  return shown ? <Body open={!!server} server={shown} /> : null
}

function Body({ open, server }: { open: boolean; server: Server }) {
  const { t, instances, selected, account, launch, join, dialogs, setSettings, attempt, go } = useApp()
  const { status } = useServerStatus(server)
  const [pick, setPick] = useState<string>()
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches

  useEffect(() => {
    if (!open) return
    const last = instances.find((i) => i.id === server.lastInstance)
    setPick((last ?? selected ?? instances[0])?.id)
  }, [open, server.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const busy = launch.phase !== 'idle' && launch.phase !== 'error'
  const chosen = instances.find((i) => i.id === pick)

  const play = async () => {
    if (!chosen) return
    if (!account) {
      join.close()
      return dialogs.setAccounts(true)
    }
    await setSettings({ selectedInstance: chosen.id })
    join.close()
    await attempt(() => api.launch.start(chosen.id, server.id))
  }

  return (
    <Modal
      open={open}
      onClose={join.close}
      title={t('servers.joinTitle', { name: server.name })}
      width={480}
      footer={
        instances.length === 0 ? (
          <Button variant="primary" onClick={() => { join.close(); go('packs') }}>{t('nav.packs')}</Button>
        ) : (
          <>
            <Button onClick={join.close}>{t('common.cancel')}</Button>
            <Button variant="primary" disabled={!chosen || busy} title={busy ? t('servers.busy') : undefined} onClick={play}>{t('servers.play')}</Button>
          </>
        )
      }
    >
      {instances.length === 0 ? (
        <p className="py-2 text-[13px] text-muted">{t('servers.noPacks')}</p>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-muted">
            {t('servers.joinText')}
            {status?.online && status.version ? ` ${t('servers.serverVersion', { v: status.version })}` : ''}
          </p>
          <ul role="radiogroup" aria-label={t('servers.joinText')} className="flex max-h-[340px] flex-col gap-1.5 overflow-y-auto pr-1">
            {instances.map((i) => {
              const on = i.id === pick
              const fits = versionFits(i.minecraft, status?.version)
              return (
                <li key={i.id}>
                  <button
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPick(i.id)}
                    onDoubleClick={play}
                    className={cx('flex w-full items-center gap-3 rounded-[14px] border p-2.5 text-left transition-colors hover:bg-hover', on ? 'border-accent/60 bg-hover' : 'border-line')}
                  >
                    {!i.iconImage && (!i.icon || i.icon === 'block') ? <span className="grid size-10 shrink-0 place-items-center"><Block size={34} dark={dark} /></span> : <PackTile icon={i.icon} image={i.iconImage} size={40} />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{i.name}</span>
                      <span className="block truncate text-[12px] text-muted">
                        {i.minecraft} · {LOADER_NAME[i.loader]}
                        {i.id === server.lastInstance ? ` · ${t('servers.last')}` : ''}
                        {fits ? ` · ${t('servers.fits')}` : ''}
                      </span>
                    </span>
                    {on && <Check size={16} aria-hidden />}
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Modal>
  )
}
