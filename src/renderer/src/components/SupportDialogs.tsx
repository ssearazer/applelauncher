import { BadgeCheck, Check, FlaskConical, History, Image, ImagePlus, LifeBuoy, Move, Palette, Sparkles, Star, Wand2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { HERO_STYLES, type HeroStyle } from '../../../shared/types'
import { THEMES } from '../../../shared/themes'
import { CAPES } from '../../../shared/capes'
import { CAPE_URLS } from '../capes'
import { ThanksDialog } from './Thanks'
import { BOT_BUY_URL, ThemePreview } from '../pages/Settings'
import { api, useApp } from '../state'
import { Button, Input, Modal, Toggle, cx } from '../ui'

const PERKS = [
  { key: 'themes', icon: Palette },
  { key: 'hero', icon: Sparkles },
  { key: 'badge', icon: BadgeCheck },
  { key: 'beta', icon: FlaskConical },
  { key: 'snapshots', icon: History },
  { key: 'priority', icon: LifeBuoy }
] as const

const HERO_ICONS: Record<HeroStyle, typeof Image> = { classic: Image, pan: Move, aurora: Wand2, stars: Star, custom: ImagePlus }

/** What a supporter code gives, where to buy it and where to enter it. Opened from the pill under the name. */
export function SupportDialog() {
  const { t, dialogs, attempt, supporter, toast } = useApp()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const open = dialogs.support === 'perks'
  useEffect(() => {
    if (open) setCode('')
  }, [open])
  const activate = async () => {
    setBusy(true)
    const ok = await attempt(async () => (await api.supporter.activate(code.trim()), true))
    setBusy(false)
    if (!ok) return
    await supporter.reload()
    toast(t('sup.activated'))
    // everything switches on at once, so there is nothing to restart: straight to the cosmetics
    dialogs.setSupport('cosmetics')
  }
  return (
    <Modal open={open} onClose={() => dialogs.setSupport(undefined)} title={t('sup.dialogTitle')} width={500}>
      <p className="mb-4 text-[13px] text-muted">{t('sup.dialogPitch')}</p>
      <ul className="mb-5 grid grid-cols-2 gap-2">
        {PERKS.map(({ key, icon: Icon }) => (
          <li key={key} className="flex items-start gap-2.5 rounded-[12px] border border-line p-2.5 text-[12.5px] leading-snug">
            <Icon size={16} className="mt-px shrink-0 text-accent" aria-hidden />
            <span>{t(`sup.perk.${key}`)}</span>
          </li>
        ))}
      </ul>
      <Button variant="primary" className="mb-4 w-full" onClick={() => attempt(() => api.app.openLink(BOT_BUY_URL))}>{t('sup.buy')}</Button>
      <label className="mb-1.5 block text-[12px] font-medium text-muted" htmlFor="sup-code">{t('sup.haveCode')}</label>
      <div className="flex gap-2">
        <Input id="sup-code" className="flex-1 font-mono text-[12px]" value={code} placeholder="ALS1-…" aria-label={t('sup.code')} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code.trim() && !busy && void activate()} />
        <Button disabled={!code.trim() || busy} onClick={activate}>{t('sup.activate')}</Button>
      </div>
    </Modal>
  )
}

/** Shown right after a code is activated, and from the pill under the name for supporters. */
export function CosmeticsDialog() {
  const { t, dialogs, settings: s, setSettings, supporter, attempt } = useApp()
  const open = dialogs.support === 'cosmetics' && supporter.active
  const [thanks, setThanks] = useState(false)
  const themes = THEMES.filter((d) => d.group === 'supporter')
  const date = (ms: number) => new Date(ms).toLocaleDateString(s.language === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
  const hero = async (v: HeroStyle) => {
    if (v === 'custom' && !s.heroImage) return pickImage()
    await setSettings({ heroStyle: v })
  }
  const pickImage = async () => {
    if (await attempt(async () => (await api.supporter.pickHero(), true))) await supporter.reload()
  }
  return (
    <Modal
      open={open}
      onClose={() => dialogs.setSupport(undefined)}
      title={t('cos.title')}
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={() => setThanks(true)}>{t('thanks.title')}</Button>
          <Button variant="primary" onClick={() => dialogs.setSupport(undefined)}>{t('cos.done')}</Button>
        </>
      }
    >
      <p className="mb-1 text-[13px]">{t('cos.thanks')}</p>
      <p className="mb-5 text-[12px] text-muted">
        {supporter.active && (supporter.expires ? t('sup.until', { date: date(supporter.expires) }) : t('sup.forever'))} · {t('cos.badge')}
      </p>

      <h3 className="mb-2 text-[12px] font-medium text-muted">{t('cos.themes')}</h3>
      <div role="radiogroup" aria-label={t('cos.themes')} className="mb-5 grid grid-cols-5 gap-2">
        {themes.map((d) => {
          const on = s.theme === d.id
          return (
            <button key={d.id} role="radio" aria-checked={on} onClick={() => !on && void setSettings({ theme: d.id })} className={cx('flex flex-col gap-1.5 rounded-[12px] border p-1.5 text-left transition-colors', on ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>
              <span className="relative block h-[54px] overflow-hidden rounded-[8px] border border-line"><ThemePreview id={d.id} /></span>
              <span className="flex items-center justify-between gap-1 px-0.5 text-[11.5px] font-medium">
                <span className="truncate">{t(`theme.${d.id}`)}</span>
                {on && <Check size={12} aria-hidden className="shrink-0" />}
              </span>
            </button>
          )
        })}
      </div>

      <h3 className="mb-2 text-[12px] font-medium text-muted">{t('cos.hero')}</h3>
      <div role="radiogroup" aria-label={t('cos.hero')} className="mb-2 grid grid-cols-5 gap-2">
        {HERO_STYLES.map((v) => {
          const on = s.heroStyle === v
          const Icon = HERO_ICONS[v]
          return (
            <button key={v} role="radio" aria-checked={on} onClick={() => void hero(v)} className={cx('flex flex-col items-center gap-1.5 rounded-[12px] border px-1.5 py-3 text-[11.5px] font-medium transition-colors', on ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>
              <Icon size={18} strokeWidth={1.6} className={on ? 'text-accent' : 'text-muted'} aria-hidden />
              {t(`hero.${v}`)}
            </button>
          )
        })}
      </div>
      {s.heroStyle === 'custom' && <Button size="sm" className="mb-2" onClick={pickImage}>{t('hero.pick')}</Button>}
      <p className="mb-5 text-[12px] text-muted">{t('hero.hint')}</p>

      <h3 className="mb-2 text-[12px] font-medium text-muted">{t('cape.title')}</h3>
      <div role="radiogroup" aria-label={t('cape.title')} className="mb-2 flex flex-wrap gap-2">
        <button role="radio" aria-checked={!s.cape} onClick={() => void setSettings({ cape: '' })} className={cx('grid h-[80px] w-[50px] place-items-center rounded-[8px] border text-[10.5px] text-muted transition-colors', !s.cape ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>{t('cape.none')}</button>
        {CAPES.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={s.cape === c}
            aria-label={t(`cape.${c}`)}
            title={t(`cape.${c}`)}
            onClick={() => void setSettings({ cape: c })}
            className={cx('h-[80px] w-[50px] rounded-[8px] border bg-no-repeat transition-transform [image-rendering:pixelated] hover:-translate-y-0.5', s.cape === c ? 'border-accent outline-2 outline-offset-2 outline-accent' : 'border-line')}
            style={{ backgroundImage: `url(${CAPE_URLS[c]})`, backgroundSize: '320px 160px', backgroundPosition: '-5px -5px' }}
          />
        ))}
      </div>
      <p className="mb-5 text-[12px] text-muted">{t('cape.hint')}</p>

      <div className="flex items-center justify-between gap-4 rounded-[12px] border border-line p-3">
        <div>
          <div className="text-[13px] font-medium">{t('sup.beta')}</div>
          <div className="text-[12px] text-muted">{t('sup.betaHint')}</div>
        </div>
        <Toggle label={t('sup.beta')} checked={s.betaUpdates} onChange={(v) => void setSettings({ betaUpdates: v })} />
      </div>
      <ThanksDialog open={thanks} onClose={() => setThanks(false)} />
    </Modal>
  )
}
