import { BoostIcon, playWarp } from './Warp'
import { AlertTriangle, Check, Gauge, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { BoostPlan, Instance, PackIssue } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Modal, Skeleton } from '../ui'

/** One line about a problem the check found, with the fix it can do by itself. */
function IssueRow({ inst, issue, onFixed }: { inst: Instance; issue: PackIssue; onFixed: () => void }) {
  const { t, attempt } = useApp()
  const [busy, setBusy] = useState(false)
  const fix = async () => {
    setBusy(true)
    const ok = await attempt(async () => {
      if (issue.kind === 'missingDep' && issue.projectId) await api.mods.install(inst.id, issue.projectId, 'modrinth')
      else await api.mods.remove(inst.id, issue.file)
      return true
    })
    setBusy(false)
    if (ok) onFixed()
  }
  return (
    <li className="flex items-start gap-3 rounded-[12px] border border-line bg-card p-3">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{t(`check.${issue.kind}.title`, { name: issue.title, other: issue.other ?? '' })}</p>
        <p className="text-[12px] text-muted">{t(`check.${issue.kind}.text`, { name: issue.title, other: issue.other ?? '', mc: inst.minecraft })}</p>
      </div>
      <Button size="sm" disabled={busy} onClick={() => void fix()}>
        {busy ? t('check.fixing') : issue.kind === 'missingDep' ? t('check.install') : t('check.remove')}
      </Button>
    </li>
  )
}

/** The check of a pack: duplicates, mods for another game version or loader, missing dependencies, known conflicts, OptiFine. */
export function CheckDialog({ inst, open, onClose, onLaunch, preset }: { inst: Instance; open: boolean; onClose: () => void; onLaunch?: () => void; preset?: PackIssue[] }) {
  const { t } = useApp()
  const [issues, setIssues] = useState<PackIssue[]>()
  const [error, setError] = useState<string>()
  const run = () => {
    setIssues(undefined)
    setError(undefined)
    api.mods.check(inst.id).then(setIssues, (e: Error) => setError(e.message))
  }
  useEffect(() => {
    if (!open) return
    if (preset) setIssues(preset)
    else run()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the dialog opens
  }, [open, inst.id])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('check.title', { name: inst.name })}
      width={580}
      footer={
        <>
          <Button onClick={run} disabled={!issues}>{t('check.again')}</Button>
          {onLaunch ? <Button variant="primary" onClick={onLaunch}>{issues?.length ? t('check.launchAnyway') : t('home.play')}</Button> : <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>}
        </>
      }
    >
      {error ? (
        <p role="alert" className="text-[13px]">{error}</p>
      ) : !issues ? (
        <div className="space-y-2">
          <p className="text-[13px] text-muted">{t('check.running')}</p>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[58px] rounded-[12px]" />)}
        </div>
      ) : !issues.length ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <ShieldCheck size={28} aria-hidden />
          <p className="text-[14px] font-medium">{t('check.ok')}</p>
          <p className="text-[12px] text-muted">{t('check.okText')}</p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-muted">{t('check.found', { n: issues.length })}</p>
          <ul className="flex max-h-[52vh] flex-col gap-2 overflow-y-auto pr-1">
            {issues.map((x) => <IssueRow key={`${x.kind}:${x.file}:${x.other ?? ''}`} inst={inst} issue={x} onFixed={() => setIssues((l) => l?.filter((y) => y !== x))} />)}
          </ul>
        </>
      )}
    </Modal>
  )
}

/** "Speed up the pack": the well-known performance mods that fit this loader and game version, in one click. */
export function BoostDialog({ inst, open, onClose, onDone }: { inst: Instance; open: boolean; onClose: () => void; onDone: () => void }) {
  const { t, attempt, toast, jobs } = useApp()
  const [plan, setPlan] = useState<BoostPlan>()
  const [error, setError] = useState<string>()
  const job = jobs[`boost:${inst.id}`]
  const busy = !!job && !job.done
  useEffect(() => {
    if (!open) return
    setPlan(undefined)
    setError(undefined)
    api.mods.boostPlan(inst.id).then(setPlan, (e: Error) => setError(e.message))
  }, [open, inst.id])
  const go = async () => {
    if (!plan?.add.length) return
    const r = await attempt(() => api.mods.boost(inst.id, plan.add.map((x) => x.projectId)))
    if (!r) return
    if (r.added.length) playWarp({ title: 'Boosted', sub: t('boost.badge', { n: r.added.length, name: inst.name }) })
    toast(r.failed.length ? t('boost.partly', { n: r.added.length, failed: r.failed.join(', ') }) : t('boost.done', { n: r.added.length }))
    onDone()
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('boost.title')}
      width={540}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" className="boost-btn relative overflow-hidden" disabled={!plan?.add.length || busy} onClick={() => void go()}><BoostIcon size={15} /> {busy ? t('mods.installing') : t('boost.go', { n: plan?.add.length ?? 0 })}</Button>
        </>
      }
    >
      <p className="mb-3 text-[13px] text-muted">{t('boost.text')}</p>
      {error ? (
        <p role="alert" className="text-[13px]">{error}</p>
      ) : !plan ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[40px] rounded-[10px]" />)}</div>
      ) : (
        <ul className="flex flex-col gap-1.5 text-[13px]">
          {plan.add.map((m) => <li key={m.projectId} className="flex items-center gap-2"><Gauge size={14} aria-hidden /> {m.title}</li>)}
          {plan.have.map((m) => <li key={m} className="flex items-center gap-2 text-muted"><Check size={14} aria-hidden /> {t('boost.have', { name: m })}</li>)}
          {plan.skipped.map((m) => <li key={m.title} className="flex items-center gap-2 text-muted"><AlertTriangle size={14} aria-hidden /> {m.title}: {t(`boost.why.${m.why as 'version' | 'optifine' | 'renderer'}`)}</li>)}
          {!plan.add.length && <li className="pt-2 text-muted">{t('boost.nothing')}</li>}
        </ul>
      )}
      <p className="mt-4 text-[12px] text-muted">{t('boost.snapshot')}</p>
    </Modal>
  )
}

/** The check before a launch found problems: fix them, or start anyway. Rendered once by the app. */
export function PreflightDialog() {
  const { preflightAsk: ask } = useApp()
  if (!ask) return null
  return <CheckDialog inst={ask.inst} open preset={ask.issues} onClose={() => ask.answer(false)} onLaunch={() => ask.answer(true)} />
}
