import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { FRAMES, NICK_COLORS } from '../../../shared/look'
import type { SiteProfile } from '../../../shared/types'
import { api, useApp } from '../state'
import { Button, Group, Row, cx } from '../ui'
import { SITE, SiteAvatar, SiteNick } from './SiteUser'

/** the same swatches the site's cabinet shows */
const SWATCH: Record<string, string> = {
  gold: '#f2c14e', rose: '#ff7aa8', sky: '#6cc4ff', mint: '#2fbf8f', violet: '#9b6cff',
  aurora: 'linear-gradient(135deg,#2dd4bf,#818cf8)', sunset: 'linear-gradient(135deg,#ff9f2e,#ff5e9c)',
  neon: '#39ff88', sakura: '#ff7aa8', pixel: 'repeating-conic-gradient(#e8b84a 0 25%,#5a3c0a 0 50%) 0 0/8px 8px'
}

/** Settings → Account: how the player looks on the forum and in friends' lists; supporters pick colour and frame here. */
export function ProfileLook() {
  const { t, attempt, supporter, settings } = useApp()
  const [p, setP] = useState<SiteProfile | null>(null)
  const [busy, setBusy] = useState(false)
  const en = settings.language === 'en'

  useEffect(() => {
    void api.account.profile().then(setP, () => setP(null))
  }, [])
  if (!p) return null
  const cabinet = () => attempt(() => api.app.openLink(SITE + (en ? '/account-en.html' : '/account.html')))
  if (!p.nick || !p.id)
    return (
      <Group title={t('look.title')}>
        <Row label={t('look.noNick')} hint={t('look.noNickHint')}>
          <Button size="sm" onClick={cabinet}>{t('acc.openSite')}</Button>
        </Row>
      </Group>
    )

  const pick = async (look: { nickColor?: string; frame?: string }) => {
    setBusy(true)
    const r = await attempt(() => api.account.look(look))
    setBusy(false)
    if (r) setP(r)
  }
  const locked = !supporter.active
  const me = { id: p.id, nick: p.nick, avatar: p.gif && locked ? 0 : p.avatar, color: locked ? undefined : p.nickColor || undefined, frame: locked ? undefined : p.frame || undefined }

  const Swatches = ({ list, value, onPick, label }: { list: readonly string[]; value: string; onPick: (v: string) => void; label: string }) => (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap justify-end gap-1.5">
      {['', ...list].map((v) => (
        <button
          key={v || 'none'}
          role="radio"
          aria-checked={value === v}
          aria-label={v ? t(`look.${v}` as 'look.gold') : t('look.none')}
          title={v ? t(`look.${v}` as 'look.gold') : t('look.none')}
          disabled={busy || locked}
          onClick={() => void onPick(v)}
          className={cx('grid size-6 place-items-center rounded-full border border-line transition-transform enabled:hover:scale-110 disabled:opacity-50', value === v && 'ring-2 ring-accent ring-offset-2 ring-offset-[var(--bg)]')}
          style={{ background: v ? SWATCH[v] : 'transparent' }}
        >
          {!v && <span className="block h-px w-3.5 rotate-45 bg-muted" />}
          {v && value === v && <Check size={12} className="text-white mix-blend-difference" aria-hidden />}
        </button>
      ))}
    </div>
  )

  return (
    <Group title={t('look.title')}>
      <div className="relative overflow-hidden border-b border-line">
        {p.cover > 0 && !locked ? (
          <img src={`${SITE}/api/acc/cover/${p.id}?v=${p.cover}`} alt="" className="absolute inset-0 size-full object-cover opacity-80" draggable={false} />
        ) : (
          <div className="hero-aurora absolute -inset-[20%] opacity-40" aria-hidden />
        )}
        <div className="relative flex items-center gap-3 bg-gradient-to-t from-black/50 to-transparent px-4 pt-10 pb-3">
          <SiteAvatar user={me} size={48} />
          <div className="min-w-0">
            <SiteNick user={me} className="block truncate text-[17px] font-semibold text-white" />
            <span className="text-[12px] text-white/75">{t('look.preview')}</span>
          </div>
        </div>
      </div>
      <Row label={t('look.nickColor')} hint={locked ? t('sup.locked') : undefined}>
        <Swatches list={NICK_COLORS} value={locked ? '' : p.nickColor} label={t('look.nickColor')} onPick={(v) => pick({ nickColor: v })} />
      </Row>
      <Row label={t('look.frame')}>
        <Swatches list={FRAMES} value={locked ? '' : p.frame} label={t('look.frame')} onPick={(v) => pick({ frame: v })} />
      </Row>
      <Row label={t('look.more')} hint={t('look.moreHint')}>
        <Button size="sm" onClick={cabinet}>{t('acc.openSite')}</Button>
      </Row>
    </Group>
  )
}
