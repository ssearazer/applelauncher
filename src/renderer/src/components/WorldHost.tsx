import { Globe } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, useApp } from '../state'
import { Button, Modal } from '../ui'

type Status = Awaited<ReturnType<typeof api.world.status>>

/**
 * A friend asked to join: open the single-player world to them. The e4mc mod gives the world an internet address once it is
 * opened to LAN in the game; the launcher reads that address from the game log and hands it to friends, so their Join works.
 */
export function WorldHost({ open, onClose, nick }: { open: boolean; onClose: () => void; nick: string }) {
  const { t, toast, instances, launch } = useApp()
  const [status, setStatus] = useState<Status>()
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [restart, setRestart] = useState(false)
  const modded = instances.filter((i) => i.loader !== 'vanilla')

  useEffect(() => {
    if (!open) return
    setRestart(false)
    void api.world.status().then(setStatus, () => setStatus({ running: null }))
  }, [open, launch.phase])
  useEffect(() => setPick((p) => p || modded[0]?.id || ''), [modded])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  // the game is running: put e4mc in, and say whether the game must be restarted for it
  const prepareRunning = (id: string) =>
    run(async () => {
      if (await api.world.prepare(id)) setRestart(true)
      setStatus(await api.world.status())
    })
  // the game is not running: put e4mc in and start the chosen profile
  const prepareAndStart = () =>
    run(async () => {
      await api.world.prepare(pick)
      await api.launch.start(pick)
      onClose()
      toast(t('world.started'))
    })

  const running = status?.running ? status : undefined
  return (
    <Modal open={open} onClose={onClose} title={t('world.title', { nick })}>
      <div className="space-y-3 text-[13px]">
        <p className="text-muted">{t('world.intro', { nick })}</p>
        {!status && <p className="text-muted">{t('friends.chatLoading')}</p>}

        {running?.vanilla && <p className="text-[#ff9f0a]">{t('world.vanilla', { name: running.name })}</p>}

        {running && !running.vanilla && !running.ready && !restart && (
          <Button variant="primary" disabled={busy} onClick={() => void prepareRunning(running.running)}>
            <Globe size={14} aria-hidden /> {t('world.install', { name: running.name })}
          </Button>
        )}
        {restart && <p className="text-[#ff9f0a]">{t('world.restart')}</p>}

        {running && running.ready && !restart && (
          <ol className="list-decimal space-y-1 pl-5">
            <li>{t('world.step1')}</li>
            <li>{t('world.step2')}</li>
            <li>{t('world.step3', { nick })}</li>
          </ol>
        )}

        {status && !running && (
          modded.length ? (
            <div className="space-y-2">
              <p>{t('world.pick')}</p>
              <select value={pick} onChange={(e) => setPick(e.target.value)} className="h-9 w-full rounded-[10px] border border-line bg-card px-2 text-[13px]" aria-label={t('world.pick')}>
                {modded.map((i) => (
                  <option key={i.id} value={i.id}>{`${i.name} · ${i.minecraft} · ${i.loader}`}</option>
                ))}
              </select>
              <Button variant="primary" disabled={busy || !pick || (launch.phase !== 'idle' && launch.phase !== 'error')} onClick={() => void prepareAndStart()}>
                <Globe size={14} aria-hidden /> {t('world.start')}
              </Button>
            </div>
          ) : (
            <p className="text-[#ff9f0a]">{t('world.noModded')}</p>
          )
        )}
        <p className="text-[12px] text-muted">{t('world.note')}</p>
      </div>
    </Modal>
  )
}
