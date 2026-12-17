import { Check, FileText, History, RotateCcw, Sparkles, TriangleAlert, Wrench, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AiFixResult, CrashDiagnosis, CrashHelp, Instance } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Progress, Skeleton } from '../ui'
import { useSnapshotDate } from './ModTools'
import { VersionsDialog, type VersionTarget } from '../pages/Mods'

type Action = { key: string; label: string; run: () => Promise<unknown> }

/**
 * Appears under the Play row after the game crashed. It reads the game log right away (no AI, no click) and explains the
 * known causes, each with a fix: switch off a mod, install a missing one, change memory, reset Java, or roll the modpack
 * back to the snapshot taken before the last mod update. The AI repair stays available as an extra step when it is set up.
 */
export function CrashFix({ inst, crashed, onEdit }: { inst: Instance; crashed: boolean; onEdit: (id: string) => void }) {
  const { t, settings, setSettings, toast, attempt, reloadInstances, dialogs } = useApp()
  const when = useSnapshotDate()
  const [diag, setDiag] = useState<CrashDiagnosis>()
  const [done, setDone] = useState<Set<string>>(new Set())
  const [working, setWorking] = useState<string>()
  const [closed, setClosed] = useState(false)
  // AI repair, as before
  const [ai, setAi] = useState<'idle' | 'working' | 'done'>('idle')
  const [aiStep, setAiStep] = useState('')
  const [aiResult, setAiResult] = useState<AiFixResult>()
  const [versionsOf, setVersionsOf] = useState<VersionTarget>()

  useEffect(() => api.ai.onStep((s) => setAiStep(s.text)), [])
  useEffect(() => {
    if (!crashed) {
      setDiag(undefined)
      setDone(new Set())
      setClosed(false)
      setAi('idle')
      setAiResult(undefined)
      return
    }
    let live = true
    api.crash.diagnose(inst.id).then((d) => live && setDiag(d), () => live && setDiag({ findings: [], aiAvailable: false }))
    return () => {
      live = false
    }
  }, [crashed, inst.id])

  if (!crashed || closed) return null

  const run = async (a: Action) => {
    setWorking(a.key)
    const ok = (await attempt(a.run)) !== undefined
    setWorking(undefined)
    if (ok) {
      setDone((d) => new Set(d).add(a.key))
      toast(t('crash.fixed'))
      await reloadInstances()
    }
  }

  const sentence = (f: CrashHelp) => {
    const [a = '', b = ''] = f.names
    const [need = '', have = ''] = (f.detail ?? '').split('/')
    const key = f.kind === 'missing-dependency' && f.enable?.length ? ('crash.k.missing-dependency-off' as const) : (`crash.k.${f.kind}` as const)
    return t(key, { a, b: b || f.install?.title || f.enable?.[0]?.title || '', detail: f.detail ?? '', need, have })
  }

  const actions = (f: CrashHelp): Action[] => {
    const out: Action[] = []
    for (const x of f.enable ?? []) out.push({ key: `on:${x.file}`, label: t('crash.enable', { name: x.title }), run: () => api.mods.toggle(inst.id, x.file).then(() => true) })
    if (f.install) {
      const label = t(f.kind === 'wrong-dependency' ? 'crash.update' : 'crash.install', { name: f.install.title })
      out.push({ key: `install:${f.install.projectId}`, label, run: () => api.mods.install(inst.id, f.install!.projectId) })
    }
    const offKinds = ['wrong-game-version', 'incompatible', 'duplicate', 'wrong-loader', 'suspect']
    if (offKinds.includes(f.kind)) {
      // two copies of one mod: offer to switch off all but the first; otherwise every named mod that is still on
      const files = (f.kind === 'duplicate' ? f.files.slice(1) : f.files).filter((x) => x.enabled)
      if (files.length) {
        out.push({
          key: `fix:${files.map((x) => x.file).join('|')}`,
          label: t('crash.fix'),
          // another version of one of the mods first; switching a mod off is the last resort
          run: async () => {
            const swapped = f.kind === 'duplicate' ? undefined : await api.mods.fixVersions(inst.id, files.map((x) => x.file))
            if (swapped) return toast(t('crash.swapped', { name: swapped.title, from: swapped.from, to: swapped.to })), true
            await api.mods.toggle(inst.id, files[0].file)
            toast(t('crash.switchedOff', { name: files[0].title }))
            return true
          }
        })
      }
    }
    if (f.kind === 'memory' || f.kind === 'memory-reserve') out.push({ key: 'memory', label: t('crash.memory'), run: async () => { onEdit(inst.id); return true } })
    if (f.kind === 'java-version' && (inst.javaPath || settings.javaPath)) {
      out.push({
        key: 'java',
        label: t('crash.resetJava'),
        run: async () => {
          if (inst.javaPath) await api.instances.update(inst.id, { javaPath: '' })
          else await setSettings({ javaPath: '' })
          return true
        }
      })
    }
    return out
  }

  const runAi = async () => {
    setAi('working')
    setAiStep('')
    try {
      setAiResult(await api.ai.fix(inst.id, settings.language === 'en' ? 'en' : 'ru'))
      setAi('done')
      await reloadInstances()
    } catch (e) {
      toast((e as Error).message, 'error')
      setAi('idle')
    }
  }

  const snap = diag?.updateSnapshot
  const restoreKey = snap ? `restore:${snap.id}` : ''

  return (
    <section role="status" aria-live="polite" className="mt-4 rounded-[16px] border border-line bg-card p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-line bg-hover text-muted"><TriangleAlert size={16} aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold">{t('crash.title')}</p>
          {!diag && <p className="text-[12px] text-muted">{t('crash.checking')}</p>}
          {diag && diag.findings.length === 0 && <p className="text-[12px] text-muted">{t('crash.unknown')}</p>}
        </div>
        <button aria-label={t('common.close')} onClick={() => setClosed(true)} className="grid size-7 shrink-0 place-items-center rounded-[8px] text-muted hover:bg-hover hover:text-fg"><X size={14} /></button>
      </div>

      {/* the mods changed since the last good game: offer going back first, in one click */}
      {diag?.fresh && snap && !done.has(restoreKey) && (
        <div className="crash-fresh mt-3 flex flex-wrap items-center gap-3 rounded-[12px] border border-accent/50 bg-accent/10 p-3">
          <RotateCcw size={18} className="shrink-0 text-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold">{t('crash.freshTitle')}</p>
            <p className="text-[12px] text-muted">{t('crash.freshText', { what: snap.label, when: when(snap.created) })}</p>
          </div>
          <Button size="sm" variant="primary" disabled={!!working} onClick={() => void run({ key: restoreKey, label: '', run: () => api.snapshots.restore(inst.id, snap.id) })}>{t('crash.freshGo')}</Button>
        </div>
      )}
      {!diag && <Skeleton className="mt-3 h-[44px] rounded-[10px]" />}

      {diag && diag.findings.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {diag.findings.map((f, i) => {
            const acts = actions(f)
            const picks = f.files.filter((x) => x.projectId && x.source)
            return (
              <li key={i} className="rounded-[12px] border border-line p-3">
                <p className="text-[13px]">{sentence(f)}</p>
                <p className="mt-1 select-text whitespace-pre-wrap break-words font-mono text-[11px] text-muted">{f.line}</p>
                {acts.length + picks.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {acts.map((a) => (
                      <Button key={a.key} size="sm" variant={a.key.startsWith('fix:') ? 'primary' : undefined} disabled={!!working || done.has(a.key)} onClick={() => void run(a)}>
                        {done.has(a.key) ? <Check size={13} /> : <Wrench size={13} />} {a.label}
                      </Button>
                    ))}
                    {picks.map((x) => (
                      <Button key={`v:${x.file}`} size="sm" variant="ghost" disabled={!!working} onClick={() => setVersionsOf({ source: x.source!, projectId: x.projectId!, title: x.title, file: x.file })}>
                        <History size={13} /> {t('crash.versions', { name: x.title })}
                      </Button>
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {diag && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {snap && (
            <Button size="sm" variant="primary" disabled={!!working || done.has(restoreKey)} onClick={() => void run({ key: restoreKey, label: '', run: () => api.snapshots.restore(inst.id, snap.id) })}>
              {done.has(restoreKey) ? <Check size={13} /> : <RotateCcw size={13} />} {t('crash.restore')} ({when(snap.created)})
            </Button>
          )}
          <Button size="sm" onClick={() => dialogs.setLogs(true)}><FileText size={13} /> {t('crash.openLog')}</Button>
          {diag.aiAvailable && inst.loader !== 'vanilla' && ai === 'idle' && <Button size="sm" onClick={() => void runAi()}><Sparkles size={13} /> {t('crash.ai')}</Button>}
        </div>
      )}

      {ai === 'working' && (
        <div className="mt-3">
          <div className="flex items-center gap-3">
            <p className="min-w-0 flex-1 truncate text-[12px]">{t('fix.working')} <span className="text-muted">{aiStep}</span></p>
            <Button size="sm" onClick={() => void api.ai.cancel().catch(() => undefined)}>{t('ai.stop')}</Button>
          </div>
          <Progress className="mt-2" />
        </div>
      )}
      {ai === 'done' && aiResult && (
        <div className="mt-3 rounded-[12px] border border-line p-3 text-[12px]">
          <p className="font-semibold">{aiResult.disabled.length || aiResult.added.length ? t('fix.done') : t('fix.nothing')}</p>
          {aiResult.diagnosis && <p className="mt-1">{aiResult.diagnosis}</p>}
          {aiResult.disabled.length > 0 && <p className="mt-1 text-muted">{t('fix.disabled', { n: aiResult.disabled.length })}</p>}
          {aiResult.added.length > 0 && <p className="mt-1 text-muted">{t('fix.added', { n: aiResult.added.length })}</p>}
        </div>
      )}
      <VersionsDialog inst={inst} target={versionsOf} onClose={() => { setVersionsOf(undefined); void reloadInstances() }} />
    </section>
  )
}
