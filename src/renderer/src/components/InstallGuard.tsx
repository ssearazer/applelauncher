// Asks before installing a mod that clashes with what the pack already has (Modrinth only; a failed check never blocks).
import { TriangleAlert } from 'lucide-react'
import { useRef, useState } from 'react'
import type { ModSource } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Modal } from '../ui'

type Warn = Awaited<ReturnType<typeof api.mods.installCheck>>[number]

export function useInstallGuard() {
  const { t } = useApp()
  const [warns, setWarns] = useState<Warn[]>()
  const answer = useRef<(ok: boolean) => void>(undefined)
  const guard = async (instanceId: string, projectId: string, source: ModSource = 'modrinth') => {
    if (source !== 'modrinth') return true
    const w = await api.mods.installCheck(instanceId, projectId).catch(() => [] as Warn[])
    if (!w.length) return true
    setWarns(w)
    return new Promise<boolean>((res) => { answer.current = res })
  }
  const close = (ok: boolean) => {
    setWarns(undefined)
    answer.current?.(ok)
    answer.current = undefined
  }
  const dialog = (
    <Modal open={!!warns} onClose={() => close(false)} title={warns ? t('guard.title', { name: warns[0].title }) : ''} width={480}
      footer={<><Button onClick={() => close(false)}>{t('common.cancel')}</Button><Button variant="primary" onClick={() => close(true)}>{t('guard.anyway')}</Button></>}>
      <ul className="flex flex-col gap-2">
        {warns?.map((w, i) => (
          <li key={i} className="flex items-start gap-2.5 rounded-[12px] border border-[#ff9f0a]/40 bg-[#ff9f0a]/10 p-3 text-[13px]">
            <TriangleAlert size={16} className="mt-px shrink-0 text-[#ff9f0a]" />
            <span>{t(`guard.${w.why}`, { name: w.title, other: w.with })}</span>
          </li>
        ))}
      </ul>
    </Modal>
  )
  return { guard, dialog }
}
