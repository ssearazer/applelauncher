import { PACK_ICONS, type PackIcon as Id } from '../../../shared/types'
import { PACK_GLYPH } from '../pack-icons'
import { useApp } from '../state'
import { cx } from '../ui'

/** Small tile with a profile's picture (cards, lists). */
export function PackTile({ icon, image, size = 44, className }: { icon?: Id; image?: string; size?: number; className?: string }) {
  if (image) return <img src={image} alt="" draggable={false} style={{ width: size, height: size }} className={cx('shrink-0 rounded-[12px] border border-line object-cover', className)} />
  const G = PACK_GLYPH[icon ?? 'block']
  return (
    <span style={{ width: size, height: size }} className={cx('grid shrink-0 place-items-center rounded-[12px] border border-line bg-hover text-muted', className)}>
      <G size={Math.round(size * 0.42)} aria-hidden />
    </span>
  )
}

/** Grid for choosing a picture; used in the profile dialog. */
export function IconPicker({ value, onChange }: { value: Id; onChange: (i: Id) => void }) {
  const { t } = useApp()
  return (
    <div role="radiogroup" aria-label={t('instance.icon')} className="grid grid-cols-9 gap-1.5">
      {PACK_ICONS.map((id) => {
        const G = PACK_GLYPH[id]
        const on = id === value
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={t(`icon.${id}`)}
            title={t(`icon.${id}`)}
            onClick={() => onChange(id)}
            className={cx('grid aspect-square place-items-center rounded-[10px] border transition-colors', on ? 'border-accent bg-accent text-accent-fg' : 'border-line text-muted hover:bg-hover hover:text-fg')}
          >
            <G size={16} aria-hidden />
          </button>
        )
      })}
    </div>
  )
}
