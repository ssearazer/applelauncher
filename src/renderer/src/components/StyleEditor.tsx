// 2.1: the fine-tuning editor — nearly every element of the window, group by group. Used by the builder (a made
// launcher's look) and by Settings → Interface (the player's own window). Changes show on this window at once.
import { useRef, useState } from 'react'
import { Download, RotateCcw, Upload } from 'lucide-react'
import { STYLE_FIELDS, STYLE_GROUPS, STYLE_PRESETS, normalizeStyle, type StyleField, type StyleGroup, type UiStyle } from '../../../shared/style'
import { Button, Select, cx } from '../ui'

export function StyleEditor({ value, onChange, en }: { value: UiStyle; onChange: (s: UiStyle) => void; en: boolean }) {
  const L = (ru: string, eng: string) => (en ? eng : ru)
  const [group, setGroup] = useState<StyleGroup>('colors')
  const file = useRef<HTMLInputElement>(null)
  const set = (key: string, v: string | number | undefined) => {
    const next = { ...value }
    if (v === undefined) delete next[key]
    else next[key] = v
    onChange(normalizeStyle(next))
  }
  const changed = (g: StyleGroup) => STYLE_FIELDS.some((f) => f.group === g && value[f.key] !== undefined)
  const count = Object.keys(value).length

  const exportStyle = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
    a.download = 'style.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const importStyle = async (f: File | undefined) => {
    if (!f || f.size > 20_000) return
    try {
      onChange(normalizeStyle(JSON.parse(await f.text())))
    } catch {
      // not a style file: nothing changes
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[12px] text-muted">{L('Готовые:', 'Presets:')}</span>
        {STYLE_PRESETS.map((p) => (
          <Button key={p.id} size="sm" onClick={() => onChange(normalizeStyle({ ...value, ...p.style }))}>{L(p.ru, p.en)}</Button>
        ))}
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={exportStyle} disabled={!count} title={L('Сохранить в файл', 'Save to a file')}><Download size={13} /></Button>
        <Button size="sm" variant="ghost" onClick={() => file.current?.click()} title={L('Загрузить из файла', 'Load from a file')}><Upload size={13} /></Button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void importStyle(e.target.files?.[0]); e.target.value = '' }} />
        <Button size="sm" variant="ghost" disabled={!count} onClick={() => onChange({})}><RotateCcw size={13} /> {L('Сбросить всё', 'Reset all')}</Button>
      </div>
      <div className="flex gap-3">
        <div role="tablist" aria-label={L('Элементы', 'Elements')} className="flex w-[170px] shrink-0 flex-col gap-0.5">
          {STYLE_GROUPS.map(([id, ru, eng]) => (
            <button key={id} type="button" role="tab" aria-selected={group === id} onClick={() => setGroup(id)}
              className={cx('flex h-8 items-center justify-between rounded-[8px] px-2.5 text-left text-[12.5px] transition-colors', group === id ? 'bg-press text-fg' : 'text-muted hover:bg-hover hover:text-fg')}>
              {L(ru, eng)}
              {changed(id) && <span className="size-1.5 rounded-full bg-accent" aria-label={L('изменено', 'changed')} />}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 rounded-[14px] border border-line bg-card p-3.5">
          {STYLE_FIELDS.filter((f) => f.group === group).map((f) => (
            <FieldRow key={f.key} f={f} v={value[f.key]} en={en} onSet={(v) => set(f.key, v)} />
          ))}
        </div>
      </div>
    </div>
  )
}

function FieldRow({ f, v, en, onSet }: { f: StyleField; v: string | number | undefined; en: boolean; onSet: (v: string | number | undefined) => void }) {
  const label = en ? f.en : f.ru
  const reset = v !== undefined && (
    <button type="button" onClick={() => onSet(undefined)} title={en ? 'Reset' : 'Сбросить'} aria-label={`${en ? 'Reset' : 'Сбросить'}: ${label}`} className="grid size-6 shrink-0 place-items-center rounded-[6px] text-muted hover:bg-hover hover:text-fg">
      <RotateCcw size={12} />
    </button>
  )
  return (
    <div className="flex min-h-8 items-center gap-3">
      <span className={cx('w-[42%] shrink-0 text-[12.5px]', v === undefined ? 'text-muted' : 'text-fg')}>{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {f.type === 'color' && (
          <label className="relative flex h-7 cursor-pointer items-center gap-2 rounded-[8px] border border-line px-2 text-[12px]">
            <span className="size-4 rounded-[4px] border border-line" style={{ background: (v as string) ?? 'transparent' }} />
            <span className="font-mono text-muted">{(v as string) ?? (en ? 'from theme' : 'из темы')}</span>
            <input type="color" aria-label={label} value={(v as string) ?? '#808080'} onChange={(e) => onSet(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
        )}
        {f.type === 'range' && (
          <>
            <input type="range" aria-label={label} min={f.min} max={f.max} step={f.step} value={(v as number) ?? f.def} onChange={(e) => onSet(Number(e.target.value))} className={cx('min-w-0 flex-1 accent-[var(--accent)]', v === undefined && 'opacity-50')} />
            <span className="w-14 shrink-0 text-right font-mono text-[11.5px] text-muted">{(v as number) ?? f.def}{f.unit}</span>
          </>
        )}
        {f.type === 'choice' && (
          <Select label={label} className="min-w-0 flex-1" value={(v as string) ?? f.options[0][0]} onChange={(x) => onSet(x === f.options[0][0] ? undefined : x)} options={f.options.map(([value, ru, eng]) => ({ value, label: en ? eng : ru }))} />
        )}
        {reset}
      </div>
    </div>
  )
}
