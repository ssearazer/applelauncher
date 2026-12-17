// "A modpack in 30 seconds": pick what it is for and the game version; the launcher creates a Fabric pack, adds the
// speed-up mods and the mods for that goal, and shows each step as it goes.
import { Check, Crosshair, Gauge, Loader2, Mountain, Sparkles, Sun, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { McVersion } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Modal, Select, cx } from '../ui'
import { playWarp } from './Warp'

type Goal = 'pvp' | 'survival' | 'weak' | 'shaders'
const GOALS: { id: Goal; icon: typeof Gauge; mods: string[]; packs: string[] }[] = [
  { id: 'pvp', icon: Crosshair, mods: ['zoomify', 'appleskin', 'sodium-extra'], packs: [] },
  { id: 'survival', icon: Mountain, mods: ['appleskin', 'jade', 'xaeros-minimap', 'mouse-tweaks'], packs: [] },
  { id: 'weak', icon: Gauge, mods: ['sodium-extra', 'moreculling'], packs: [] },
  { id: 'shaders', icon: Sun, mods: ['iris'], packs: [] }
]
type Step = { key: string; label: string; state: 'wait' | 'run' | 'ok' | 'fail' }

export function QuickPackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, reloadInstances, setSettings, toast } = useApp()
  const [goal, setGoal] = useState<Goal>('pvp')
  const [versions, setVersions] = useState<McVersion[]>([])
  const [mc, setMc] = useState('')
  const [steps, setSteps] = useState<Step[]>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!open) return
    setSteps(undefined)
    setError(undefined)
    api.versions.minecraft().then((v) => {
      const rel = v.filter((x) => x.type === 'release').slice(0, 12)
      setVersions(rel)
      setMc((m) => m || rel[0]?.id || '')
    }, () => undefined)
  }, [open])
  const busy = !!steps && !error && steps.some((s) => s.state !== 'ok' && s.state !== 'fail')
  const set = (key: string, state: Step['state'], label?: string) => setSteps((l) => l?.map((s) => (s.key === key ? { ...s, state, label: label ?? s.label } : s)))

  const go = async () => {
    const g = GOALS.find((x) => x.id === goal)!
    setError(undefined)
    setSteps([
      { key: 'loader', label: t('quick.stepLoader'), state: 'wait' },
      { key: 'create', label: t('quick.stepCreate'), state: 'wait' },
      { key: 'boost', label: t('quick.stepBoost'), state: 'wait' },
      { key: 'extra', label: t('quick.stepExtra', { goal: t(`quick.${goal}`) }), state: 'wait' }
    ])
    try {
      set('loader', 'run')
      const loaders = await api.versions.loaders('fabric', mc)
      if (!loaders.length) throw new Error(t('quick.noFabric', { v: mc }))
      set('loader', 'ok', t('quick.stepLoaderDone', { v: loaders[0] }))
      set('create', 'run')
      const inst = await api.instances.create({ name: `${t(`quick.${goal}`)} ${mc}`, minecraft: mc, loader: 'fabric', loaderVersion: loaders[0] })
      set('create', 'ok')
      set('boost', 'run')
      const plan = await api.mods.boostPlan(inst.id).catch(() => undefined)
      const boosted = plan?.add.length ? await api.mods.boost(inst.id, plan.add.map((m) => m.projectId)).catch(() => undefined) : undefined
      set('boost', boosted || plan ? 'ok' : 'fail', t('quick.stepBoostDone', { n: boosted?.added.length ?? 0 }))
      set('extra', 'run')
      let n = 0
      for (const slug of g.mods) {
        const ok = await api.mods.install(inst.id, slug, 'modrinth').then(() => true, () => false)
        if (ok) n++
      }
      set('extra', n ? 'ok' : 'fail', t('quick.stepExtraDone', { n, all: g.mods.length }))
      await reloadInstances()
      await setSettings({ selectedInstance: inst.id })
      playWarp({ title: t('quick.ready'), sub: inst.name })
      toast(t('quick.done', { name: inst.name }))
    } catch (e) {
      setError((e as Error).message)
      setSteps((l) => l?.map((s) => (s.state === 'run' ? { ...s, state: 'fail' } : s)))
    }
  }

  const finished = !!steps && !busy
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={t('quick.title')} width={560}
      footer={finished && !error ? <Button variant="primary" onClick={onClose}>{t('common.close')}</Button> : (
        <>
          <Button onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={busy || !mc} onClick={() => void go()}><Sparkles size={14} /> {error ? t('quick.retry') : t('quick.go')}</Button>
        </>
      )}>
      {!steps || error ? (
        <>
          <p className="mb-3 text-[13px] text-muted">{t('quick.text')}</p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('quick.goal')}>
            {GOALS.map(({ id, icon: Icon }) => (
              <button key={id} type="button" role="radio" aria-checked={goal === id} onClick={() => setGoal(id)}
                className={cx('flex items-start gap-3 rounded-[14px] border p-3 text-left transition-[border-color,background-color,transform] active:scale-[0.98]', goal === id ? 'border-accent bg-accent/10' : 'border-line hover:bg-hover')}>
                <span className={cx('grid size-9 shrink-0 place-items-center rounded-[10px]', goal === id ? 'bg-accent text-accent-fg' : 'bg-press text-muted')}><Icon size={17} /></span>
                <span className="min-w-0"><span className="block text-[13.5px] font-semibold">{t(`quick.${id}`)}</span><span className="block text-[12px] text-muted">{t(`quick.${id}Text`)}</span></span>
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <span className="text-[13px] text-muted">{t('quick.version')}</span>
            <Select className="w-44" label={t('quick.version')} value={mc} onChange={setMc} options={versions.map((v) => ({ value: v.id, label: v.id }))} />
            <span className="text-[12px] text-muted">Fabric</span>
          </div>
          {error && <p role="alert" className="mt-3 text-[13px] text-[#ff6961]">{error}</p>}
        </>
      ) : (
        <ul className="flex flex-col gap-1.5 py-1" aria-live="polite">
          {steps.map((s) => (
            <li key={s.key} className={cx('flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[13px] transition-colors', s.state === 'run' && 'bg-hover', s.state === 'wait' && 'text-muted')}>
              {s.state === 'ok' ? <Check size={15} className="upd-pop text-accent" /> : s.state === 'fail' ? <X size={15} className="text-[#ff6961]" /> : s.state === 'run' ? <Loader2 size={15} className="upd-spin" /> : <span className="size-[15px] rounded-full border border-line" />}
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
