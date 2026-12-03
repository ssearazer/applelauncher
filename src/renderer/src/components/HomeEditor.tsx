import { Reorder, useDragControls } from 'framer-motion'
import { GripVertical, Pencil, Plus, RotateCcw, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { OPTIONAL_SECTIONS, PRIMARY_ACTIONS, QUICK_ACTIONS, defaultHome, type HomeLayout, type HomeSectionId, type QuickActionId } from '../../../shared/home-layout'
import { useApp } from '../state'
import { Button, IconButton, Segmented, Select, cx } from '../ui'
import { ACTION_ICON, SECTION_ICON } from './home-meta'

export type EditorTab = 'widgets' | 'buttons'
const DRAG_TYPE = 'text/x-home-section'
const isOptional = (id: string): id is HomeSectionId => (OPTIONAL_SECTIONS as string[]).includes(id)

/** One section of the home page while editing: a dashed frame with a grip to drag it and buttons to change or remove it. */
export function EditItem({ id, children, onRemove, onButtons }: { id: HomeSectionId; children: ReactNode; onRemove: () => void; onButtons: () => void }) {
  const { t } = useApp()
  const controls = useDragControls()
  return (
    <Reorder.Item as="div" value={id} dragListener={false} dragControls={controls} whileDrag={{ scale: 1.01, zIndex: 20 }} className="relative rounded-[28px] border border-dashed border-fg/25 bg-bg p-1.5">
      <button
        aria-label={t('homeEdit.move')}
        title={t('homeEdit.move')}
        onPointerDown={(e) => controls.start(e)}
        className="absolute top-1/2 left-2 z-10 grid size-7 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-[8px] text-muted transition-colors hover:bg-hover hover:text-fg active:cursor-grabbing"
      >
        <GripVertical size={18} aria-hidden />
      </button>
      {/* nothing inside the page reacts while it is being rearranged */}
      <div className="pointer-events-none pl-9 select-none" inert>{children}</div>
      <div className="absolute top-3 right-3 z-10 flex gap-1">
        {(id === 'hero' || id === 'quick') && (
          <IconButton label={t('homeEdit.editButtons')} onClick={onButtons} className="border border-line bg-card"><Pencil size={15} /></IconButton>
        )}
        {id !== 'hero' && (
          <IconButton label={t('homeEdit.remove')} onClick={onRemove} className="border border-line bg-card"><X size={15} /></IconButton>
        )}
      </div>
    </Reorder.Item>
  )
}

/** The place a section from the side panel is dropped on. */
export function DropZone({ onDrop }: { onDrop: (id: HomeSectionId) => void }) {
  const { t } = useApp()
  const [over, setOver] = useState(false)
  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const id = e.dataTransfer.getData(DRAG_TYPE)
        if (isOptional(id)) onDrop(id)
      }}
      className={cx('mt-5 flex h-[84px] shrink-0 items-center justify-center gap-2 rounded-[24px] border border-dashed text-[15px] transition-colors', over ? 'border-fg bg-hover text-fg' : 'border-fg/30 text-muted')}
    >
      <Plus size={16} aria-hidden /> {t('homeEdit.drop')}
    </div>
  )
}

/** "Home settings" panel: the sections that can be added, and the buttons. */
export function HomePanel({ draft, setDraft, tab, setTab }: { draft: HomeLayout; setDraft: (f: (d: HomeLayout) => HomeLayout) => void; tab: EditorTab; setTab: (t: EditorTab) => void }) {
  const { t } = useApp()
  const free = OPTIONAL_SECTIONS.filter((id) => !draft.sections.includes(id))
  const unusedActions = QUICK_ACTIONS.filter((a) => !draft.quick.includes(a))

  return (
    <aside aria-label={t('homeEdit.panel')} className="flex w-[300px] shrink-0 flex-col overflow-y-auto rounded-[24px] border border-line bg-card p-5">
      <h2 className="text-[22px] leading-tight font-bold tracking-[-0.025em]">{t('homeEdit.panel')}</h2>
      <Segmented
        label={t('homeEdit.panel')}
        value={tab}
        onChange={setTab}
        options={[{ value: 'widgets', label: t('homeEdit.widgets') }, { value: 'buttons', label: t('homeEdit.buttons') }]}
      />

      {tab === 'widgets' ? (
        <div className="mt-5">
          <p className="mb-3 text-[13px] text-muted">{t('homeEdit.addSections')}</p>
          {free.length === 0 ? (
            <p className="rounded-[14px] border border-line px-4 py-3 text-[13px] text-muted">{t('homeEdit.allAdded')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {free.map((id) => {
                const Icon = SECTION_ICON[id]
                return (
                  <li
                    key={id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG_TYPE, id)
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    className="flex h-[52px] cursor-grab items-center gap-3.5 rounded-[14px] border border-line bg-hover pr-2 pl-4 active:cursor-grabbing"
                  >
                    <Icon size={20} className="shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{t(`sect.${id}`)}</span>
                    <IconButton label={`${t('homeEdit.add')}: ${t(`sect.${id}`)}`} onClick={() => setDraft((d) => ({ ...d, sections: [...d.sections, id] }))}><Plus size={18} /></IconButton>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-5">
          <div>
            <h3 className="mb-1 text-[15px] font-semibold">{t('homeEdit.quick')}</h3>
            <p className="mb-2.5 text-[12px] text-muted">{draft.sections.includes('quick') ? t('homeEdit.quickHint') : t('homeEdit.quickOff')}</p>
            {draft.quick.length === 0 ? (
              <p className="mb-2.5 rounded-[12px] border border-line px-3 py-2.5 text-[12px] text-muted">{t('homeEdit.noQuick')}</p>
            ) : (
              <Reorder.Group as="ul" axis="y" values={draft.quick} onReorder={(quick: QuickActionId[]) => setDraft((d) => ({ ...d, quick }))} className="mb-2.5 flex flex-col gap-1.5">
                {draft.quick.map((a) => {
                  const Icon = ACTION_ICON[a]
                  return (
                    <Reorder.Item as="li" key={a} value={a} className="flex h-10 cursor-grab items-center gap-2.5 rounded-[12px] border border-line bg-hover pr-1 pl-2 active:cursor-grabbing">
                      <GripVertical size={15} className="shrink-0 text-muted" aria-hidden />
                      <Icon size={16} className="shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-[13px]">{t(`home.act.${a}`)}</span>
                      <IconButton label={t('common.remove')} className="size-7" onClick={() => setDraft((d) => ({ ...d, quick: d.quick.filter((x) => x !== a) }))}><X size={14} /></IconButton>
                    </Reorder.Item>
                  )
                })}
              </Reorder.Group>
            )}
            {unusedActions.length > 0 && (
              <Select
                label={t('homeEdit.addButton')}
                placeholder={t('homeEdit.addButton')}
                onChange={(v) => setDraft((d) => ({ ...d, quick: [...d.quick, v as QuickActionId] }))}
                options={unusedActions.map((a) => ({ value: a, label: t(`home.act.${a}`) }))}
              />
            )}
          </div>

          <div className="border-t border-line pt-5">
            <h3 className="mb-3 text-[15px] font-semibold">{t('homeEdit.launch')}</h3>
            <label className="mb-1.5 block text-[12px] text-muted">{t('homeEdit.primary')}</label>
            <Select
              label={t('homeEdit.primary')}
              value={draft.primary}
              onChange={(v) => setDraft((d) => ({ ...d, primary: v as HomeLayout['primary'] }))}
              options={PRIMARY_ACTIONS.map((p) => ({ value: p, label: t(`homeEdit.primary.${p}`) }))}
            />
            <label className="mt-3.5 mb-1.5 block text-[12px] text-muted">{t('homeEdit.secondary')}</label>
            <Select
              label={t('homeEdit.secondary')}
              value={draft.secondary}
              onChange={(v) => setDraft((d) => ({ ...d, secondary: v as HomeLayout['secondary'] }))}
              up
              options={[
                { value: 'menu', label: t('homeEdit.secondary.menu') },
                { value: 'none', label: t('homeEdit.secondary.none') },
                ...QUICK_ACTIONS.map((a) => ({ value: a, label: t(`home.act.${a}`) }))
              ]}
            />
          </div>
        </div>
      )}

      <div className="mt-auto pt-6">
        <div className="border-t border-line pt-4">
          <Button className="w-full" onClick={() => setDraft(() => defaultHome())}><RotateCcw size={14} /> {t('homeEdit.reset')}</Button>
        </div>
      </div>
    </aside>
  )
}
