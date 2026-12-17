import { Gift, Ticket, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PromoBanner, SavedPromo } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button } from '../ui'


/** What a discount or bonus promo gives, in one short phrase. */
function gives(t: ReturnType<typeof useApp>['t'], p: { kind: string; pct?: number; bonus?: number; days?: number }) {
  if (p.kind === 'discount') return t('promo.pct', { n: p.pct ?? 0 })
  if (p.kind === 'bonus') return t('promo.bonus', { n: p.bonus ?? 0 })
  return p.days ? t('promo.days', { n: p.days }) : t('promo.forever')
}

/** Cosmetics: the discount or bonus saved on the site account, with a way to use it in the bot. */
export function SavedPromoCard() {
  const { t, attempt } = useApp()
  const [p, setP] = useState<SavedPromo | undefined>()
  useEffect(() => {
    let live = true
    api.account.get().then((a) => live && setP(a?.promo), () => undefined)
    return () => {
      live = false
    }
  }, [])
  if (!p) return null
  return (
    <div className="mb-4 flex items-center gap-4 rounded-[18px] border border-accent/40 bg-[color-mix(in_srgb,var(--accent)_8%,transparent)] p-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent text-accent-fg" aria-hidden><Ticket size={20} /></span>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-semibold">{t('promo.saved', { what: gives(t, p) })}</div>
        <div className="mt-0.5 truncate text-[12.5px] text-muted">
          {t('promo.code')} <b className="font-mono text-fg">{p.code}</b>
          {p.tiers.length ? ` · ${p.tiers.join(', ')}` : ''}
          {p.until ? ` · ${t('promo.until', { date: new Date(p.until).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) })}` : ''}
        </div>
      </div>
      <Button variant="primary" onClick={() => attempt(() => api.app.openLink(p.bot))}>{p.kind === 'discount' ? t('promo.buyDiscount') : t('promo.buyBonus')}</Button>
    </div>
  )
}

const HIDE_KEY = 'al-promo-hide'

/** Home: the promo the owner put on the site's banner. Free days are activated right here, a discount opens the bot. */
export function HomePromoBanner() {
  const { t, attempt, supporter, toast } = useApp()
  const [p, setP] = useState<PromoBanner | null>(null)
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) ?? '')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    api.account.promoBanner().then((b) => live && setP(b), () => undefined)
    return () => {
      live = false
    }
  }, [])
  // free days would replace a code the player already has, so supporters only see discounts and bonuses
  if (!p || hidden === p.code || (p.kind === 'days' && supporter.active)) return null
  const hide = () => {
    localStorage.setItem(HIDE_KEY, p.code)
    setHidden(p.code)
  }
  const activate = async () => {
    setBusy(true)
    const ok = await attempt(async () => (await api.supporter.activate(p.code), true))
    setBusy(false)
    if (!ok) return
    await supporter.reload()
    toast(t('sup.activated'))
    hide()
  }
  const meta = [
    gives(t, p),
    p.left != null && t('promo.left', { n: p.left }),
    p.until && t('promo.until', { date: new Date(p.until).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) })
  ].filter(Boolean).join(' · ')
  return (
    <div className="relative flex items-center gap-4 overflow-hidden rounded-[20px] border border-accent/40 bg-[linear-gradient(100deg,color-mix(in_srgb,var(--accent)_14%,transparent),transparent_70%)] p-4 pr-12">
      <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent text-accent-fg" aria-hidden><Gift size={20} /></span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{p.title || gives(t, p)}</div>
        {p.text && <div className="truncate text-[12.5px] text-muted">{p.text}</div>}
        <div className="mt-0.5 text-[11.5px] text-muted">{meta}</div>
      </div>
      <span className="hidden shrink-0 rounded-[10px] border border-dashed border-accent/60 px-3 py-1.5 font-mono text-[13px] font-semibold tracking-wider min-[1100px]:block">{p.code}</span>
      {p.bot ? (
        <Button variant="primary" onClick={() => attempt(() => api.app.openLink(p.bot!))}>{t('promo.useBot')}</Button>
      ) : (
        <Button variant="primary" disabled={busy} onClick={() => void activate()}>{t('promo.activate')}</Button>
      )}
      <button type="button" aria-label={t('promo.hide')} title={t('promo.hide')} onClick={hide} className="absolute top-3 right-3 grid size-7 place-items-center rounded-full text-muted hover:bg-hover hover:text-fg">
        <X size={14} aria-hidden />
      </button>
    </div>
  )
}
