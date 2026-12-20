import { BadgeCheck, Check, Crown, Pencil, Plus, Trash2, FlaskConical, History, Image, ImagePlus, LifeBuoy, Move, Palette, Pipette, Share2, Sparkles, Star, Wand2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { HERO_STYLES, type HeroStyle } from '../../../shared/types'
import { THEMES, accentTooFaint, cleanCustom, customSpec, parseThemeCode, themeCode, type CustomTheme } from '../../../shared/themes'
import { CAPES } from '../../../shared/capes'
import { CAPE_URLS } from '../capes'
import { ThanksCard } from './Thanks'
import { BOT_BUY_URL, ThemePreview } from '../pages/Settings'
import { api, useApp } from '../state'
import { SavedPromoCard } from './PromoCards'
import { Button, Input, Modal, PageHeader, Segmented, Toggle, cx } from '../ui'
import { MAX_MY_THEMES, myThemeCode, parseMyThemeCode } from '../../../shared/mythemes'
import { Mock } from '../pages/Builder'
import { openThemeStudio } from '../pages/ThemeStudio'

const PERKS = [
  { key: 'themes', icon: Palette },
  { key: 'hero', icon: Sparkles },
  { key: 'badge', icon: BadgeCheck },
  { key: 'beta', icon: FlaskConical },
  { key: 'snapshots', icon: History },
  { key: 'priority', icon: LifeBuoy }
] as const

const HERO_ICONS: Record<HeroStyle, typeof Image> = { classic: Image, pan: Move, aurora: Wand2, stars: Star, custom: ImagePlus }

/** What a supporter code gives, where to buy it and where to enter it. */
function PerksBody({ onActivated }: { onActivated: () => void }) {
  const { t, attempt, supporter, toast } = useApp()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const activate = async () => {
    setBusy(true)
    const ok = await attempt(async () => (await api.supporter.activate(code.trim()), true))
    setBusy(false)
    if (!ok) return
    setCode('')
    await supporter.reload()
    toast(t('sup.activated'))
    onActivated()
  }
  return (
    <>
      <p className="mb-4 text-[13px] text-muted">{t('sup.dialogPitch')}</p>
      <ul className="mb-5 grid grid-cols-2 gap-2 min-[1500px]:grid-cols-3">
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
        <Input id="sup-code" className="flex-1 font-mono text-[12px]" value={code} placeholder={t('sup.codePh')} aria-label={t('sup.code')} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code.trim() && !busy && void activate()} />
        <Button disabled={!code.trim() || busy} onClick={activate}>{t('sup.activate')}</Button>
      </div>
    </>
  )
}

/** The perks as a dialog, for buttons outside the cosmetics page (polls, recap, backups). */
export function SupportDialog() {
  const { t, dialogs, go } = useApp()
  return (
    <Modal open={dialogs.support === 'perks'} onClose={() => dialogs.setSupport(undefined)} title={t('sup.dialogTitle')} width={500}>
      {/* everything switches on at once, so there is nothing to restart: straight to the cosmetics */}
      <PerksBody onActivated={() => { dialogs.setSupport(undefined); go('cosmetics') }} />
    </Modal>
  )
}

/** The Cosmetics page: supporter looks, or what a subscription gives while there is none. */
export function Cosmetics() {
  const { t, supporter } = useApp()
  return (
    <div className="pb-6">
      <PageHeader title={t('cos.title')} subtitle={supporter.active ? undefined : t('cos.lockedHint')} />
      <SavedPromoCard />
      <div>{supporter.active ? <CosmeticsBody /> : <PerksBody onActivated={() => undefined} />}</div>
    </div>
  )
}

/** A titled block of the cosmetics page. */
function Section({ title, hint, children, aside }: { title: string; hint?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="cos-in mb-4 rounded-[16px] border border-line bg-card p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold">{title}</h3>
          {hint && <p className="mt-0.5 text-[12px] text-muted">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}

const BG_SWATCHES = { dark: ['#101418', '#0d0d12', '#14101c', '#0f1a14', '#1a1210', '#0b1320'], light: ['#f4f6f8', '#fbf8f1', '#f3f0fb', '#eef6f1', '#fbf1ee', '#eef3fb'] }
/** a light colour gets dark text on top of it */
const lumLight = (h: string) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 }
const ACCENT_SWATCHES = ['#5ac8fa', '#0a84ff', '#30d158', '#ffd60a', '#ff9f0a', '#ff453a', '#ff375f', '#bf5af2', '#64d2ff', '#ac8e68']

/** The supporter's own theme: base, background, accent and a glow; the preview follows every change before it is applied. */
function CustomThemeEditor() {
  const { t, settings: s, setSettings, toast } = useApp()
  const [paste, setPaste] = useState('')
  const pasted = parseThemeCode(paste)
  const share = async () => {
    await navigator.clipboard.writeText(themeCode(c)).catch(() => undefined)
    toast(t('cos.shareCopied', { code: themeCode(c) }))
  }
  const [c, setC] = useState<CustomTheme>(() => cleanCustom(s.customTheme))
  useEffect(() => setC(cleanCustom(s.customTheme)), [s.customTheme])
  const spec = customSpec(c)
  const on = s.theme === 'custom'
  const changed = JSON.stringify(c) !== JSON.stringify(cleanCustom(s.customTheme))
  const apply = () => void setSettings({ customTheme: c, theme: 'custom' })
  const swatch = (value: string, active: boolean, pick: () => void, label: string) => (
    <button key={value} type="button" role="radio" aria-checked={active} aria-label={label} title={value} onClick={pick} className={cx('h-7 w-7 rounded-full border transition-transform hover:scale-110', active ? 'border-transparent outline-2 outline-offset-2 outline-accent' : 'border-line')} style={{ background: value }} />
  )
  // the eyedropper wears the picked colour and looks selected when that colour is not one of the swatches
  const picker = (value: string, set: (v: string) => void, label: string, list: readonly string[]) => {
    const own = !list.some((v) => v.toLowerCase() === value.toLowerCase())
    return (
    <label className={cx('relative grid h-7 w-7 cursor-pointer place-items-center overflow-hidden rounded-full border transition-transform hover:scale-110', own ? 'border-transparent outline-2 outline-offset-2 outline-accent' : 'border-dashed border-line text-muted hover:text-fg')} style={own ? { background: value, color: lumLight(value) ? '#111114' : '#ffffff' } : undefined} title={own ? `${label}: ${value}` : label}>
      <Pipette size={13} aria-hidden />
      <input type="color" aria-label={label} value={value} onChange={(e) => set(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
    </label>
    )
  }
  return (
    <Section
      title={t('cos.custom')}
      hint={t('cos.customHint')}
      aside={on && !changed ? <span className="flex items-center gap-1 rounded-full bg-hover px-2.5 py-1 text-[11.5px] font-medium"><Check size={12} aria-hidden />{t('cos.customOn')}</span> : undefined}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_240px] min-[1500px]:grid-cols-[minmax(0,1fr)_380px] gap-4">
        <div className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12.5px] text-muted">{t('cos.base')}</span>
            <Segmented label={t('cos.base')} value={c.dark ? 'dark' : 'light'} onChange={(v) => setC((x) => ({ ...x, dark: v === 'dark', bg: BG_SWATCHES[v][0] }))} options={[{ value: 'dark', label: t('cos.baseDark') }, { value: 'light', label: t('cos.baseLight') }]} />
          </div>
          <div>
            <div className="mb-1.5 text-[12.5px] text-muted">{t('cos.bg')}</div>
            <div role="radiogroup" aria-label={t('cos.bg')} className="flex flex-wrap items-center gap-2">
              {BG_SWATCHES[c.dark ? 'dark' : 'light'].map((v) => swatch(v, c.bg === v, () => setC((x) => ({ ...x, bg: v })), v))}
              {picker(c.bg, (v) => setC((x) => ({ ...x, bg: v })), t('cos.ownColor'), BG_SWATCHES[c.dark ? 'dark' : 'light'])}
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-[12.5px] text-muted">{t('cos.accent')}</div>
            <div role="radiogroup" aria-label={t('cos.accent')} className="flex flex-wrap items-center gap-2">
              {ACCENT_SWATCHES.map((v) => swatch(v, c.accent === v, () => setC((x) => ({ ...x, accent: v })), v))}
              {picker(c.accent, (v) => setC((x) => ({ ...x, accent: v })), t('cos.ownColor'), ACCENT_SWATCHES)}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12.5px] text-muted">{t('cos.glow')}</span>
            <Toggle label={t('cos.glow')} checked={c.glow} onChange={(v) => setC((x) => ({ ...x, glow: v }))} />
          </div>
          {accentTooFaint(c) && <p role="status" className="rounded-[10px] border border-line bg-hover px-3 py-2 text-[12px] text-muted">{t('cos.faint')}</p>}
        </div>
        {/* a small window in the chosen colours */}
        <div className="flex flex-col gap-2">
          <div aria-hidden className="relative h-[150px] overflow-hidden rounded-[12px] border" style={{ background: spec.bg, borderColor: spec.border, backgroundImage: spec.image }}>
            <div className="absolute inset-y-0 left-0 flex w-[30%] flex-col gap-1.5 p-2" style={{ background: spec.surface }}>
              {[0, 1, 2, 3].map((i) => <span key={i} className="h-2 rounded-full" style={{ background: i === 0 ? spec.accent : spec.border, width: `${80 - i * 12}%` }} />)}
            </div>
            <div className="absolute inset-y-0 left-[30%] right-0 flex flex-col gap-2 p-3">
              <span className="text-[13px] font-semibold" style={{ color: spec.text }}>AppleLauncher</span>
              <span className="text-[10.5px]" style={{ color: spec.muted }}>{t('cos.previewText')}</span>
              <span className="h-6 rounded-[6px] border" style={{ background: spec.card, borderColor: spec.border }} />
              <span className="mt-auto grid h-7 w-24 place-items-center rounded-full text-[11px] font-semibold" style={{ background: spec.accent, color: spec.accentFg }}>{t('cos.previewPlay')}</span>
            </div>
          </div>
          <Button variant="primary" disabled={on && !changed} onClick={apply}>{on ? t('cos.customSave') : t('cos.customApply')}</Button>
          {changed && <button type="button" className="text-[11.5px] text-muted hover:text-fg" onClick={() => setC(cleanCustom(s.customTheme))}>{t('cos.customReset')}</button>}
          {/* share: a short code with the colours; paste someone's code to try it in the preview */}
          <div className="mt-1 flex items-center gap-1.5">
            <Input className="h-8 min-w-0 flex-1 font-mono text-[11.5px]" value={paste} placeholder={t('cos.pastePh')} aria-label={t('cos.paste')} aria-invalid={!!paste && !pasted}
              onChange={(e) => setPaste(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pasted) { setC(pasted); setPaste('') } }} />
            {pasted
              ? <Button size="sm" onClick={() => { setC(pasted); setPaste('') }}>{t('cos.pasteTry')}</Button>
              : <Button size="sm" title={t('cos.share')} aria-label={t('cos.share')} onClick={() => void share()}><Share2 size={13} aria-hidden /></Button>}
          </div>
          {!!paste && !pasted && <span className="text-[11px] text-muted">{t('cos.pasteBad')}</span>}
        </div>
      </div>
    </Section>
  )
}

/** «Мои темы»: whole designs of AppleLauncher (menu, corners, font, colours, picture, fine-tuning), made in the theme studio. */
function MyThemes() {
  const { settings: s, setSettings, go, toast } = useApp()
  const en = s.language === 'en'
  const L = (ru: string, eng: string) => (en ? eng : ru)
  const [paste, setPaste] = useState('')
  const pasted = parseMyThemeCode(paste)
  const full = s.myThemes.length >= MAX_MY_THEMES
  const share = async (code: string) => {
    await navigator.clipboard.writeText(code).catch(() => undefined)
    toast(L('Код темы скопирован: отправьте его другу', 'Theme code copied: send it to a friend'))
  }
  const remove = (id: string) => void setSettings({ myThemes: s.myThemes.filter((x) => x.id !== id), ...(s.myTheme === id ? { myTheme: '' } : {}) })
  return (
    <Section
      title={L('Мои темы', 'My themes')}
      hint={L('Свой дизайн AppleLauncher, как в конструкторе: где меню, главный экран, скругления, шрифт, цвета, фон и каждая деталь', 'Your own AppleLauncher design, like in the builder: menu, home screen, corners, font, colours, background and every detail')}
      aside={<Button size="sm" variant="primary" disabled={full} title={full ? L(`Не больше ${MAX_MY_THEMES} тем`, `Up to ${MAX_MY_THEMES} themes`) : undefined} onClick={() => openThemeStudio(go)}><Plus size={13} aria-hidden /> {L('Создать тему', 'New theme')}</Button>}
    >
      {s.myThemes.length > 0 && (
        <div role="radiogroup" aria-label={L('Мои темы', 'My themes')} className="mb-3 grid grid-cols-3 gap-2.5 min-[1500px]:grid-cols-5">
          {s.myThemes.map((m) => {
            const on = s.myTheme === m.id
            return (
              <div key={m.id} className={cx('flex flex-col gap-2 rounded-[12px] border p-2', on ? 'border-accent bg-hover' : 'border-line')}>
                <button type="button" role="radio" aria-checked={on} onClick={() => void setSettings({ myTheme: on ? '' : m.id })} title={on ? L('Выключить', 'Turn off') : L('Включить', 'Turn on')} className="text-left">
                  <Mock look={m.look} accent={m.accent} light={m.theme === 'light'} />
                </button>
                <div className="flex items-center gap-1 px-0.5">
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium">{m.name}</span>
                  {on && <Check size={13} aria-label={L('Включена', 'On')} className="shrink-0 text-accent" />}
                  <button type="button" aria-label={L('Изменить', 'Edit')} title={L('Изменить', 'Edit')} onClick={() => openThemeStudio(go, m.id)} className="grid size-6 place-items-center rounded-[7px] text-muted hover:bg-hover hover:text-fg"><Pencil size={12} /></button>
                  <button type="button" aria-label={L('Поделиться кодом', 'Share code')} title={L('Поделиться кодом', 'Share code')} onClick={() => void share(myThemeCode(m))} className="grid size-6 place-items-center rounded-[7px] text-muted hover:bg-hover hover:text-fg"><Share2 size={12} /></button>
                  <button type="button" aria-label={L('Удалить', 'Delete')} title={L('Удалить', 'Delete')} onClick={() => remove(m.id)} className="grid size-6 place-items-center rounded-[7px] text-muted hover:bg-hover hover:text-[#ff453a]"><Trash2 size={12} /></button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {s.myTheme && <p className="mb-3 text-[12px] text-muted">{L('Пока включена своя тема, обычные темы ниже не действуют. Нажмите на неё ещё раз, чтобы выключить.', 'While your own theme is on, the themes below do not apply. Click it again to turn it off.')}</p>}
      <div className="flex items-center gap-1.5">
        <Input className="h-8 min-w-0 flex-1 font-mono text-[11.5px]" value={paste} placeholder={L('Вставьте код темы от друга (ALT1-…)', 'Paste a theme code from a friend (ALT1-…)')} aria-label={L('Код темы', 'Theme code')} aria-invalid={!!paste && !pasted} onChange={(e) => setPaste(e.target.value)} />
        <Button size="sm" disabled={!pasted || full} onClick={() => { if (pasted) { setPaste(''); openThemeStudio(go, pasted) } }}>{L('Открыть', 'Open')}</Button>
      </div>
    </Section>
  )
}

function CosmeticsBody() {
  const { t, settings: s, setSettings, supporter, attempt } = useApp()
  const themes = THEMES.filter((d) => d.group === 'supporter' && d.id !== 'custom')
  const date = (ms: number) => new Date(ms).toLocaleDateString(s.language === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
  const daysLeft = supporter.expires ? Math.max(0, Math.ceil((supporter.expires - Date.now()) / 86_400_000)) : 0
  const hero = async (v: HeroStyle) => {
    if (v === 'custom' && !s.heroImage) return pickImage()
    await setSettings({ heroStyle: v })
  }
  const pickImage = async () => {
    if (await attempt(async () => (await api.supporter.pickHero(), true))) await supporter.reload()
  }
  return (
    <>
      {/* who you are here: the status, how long it lasts and the thanks */}
      <section className="cos-in relative mb-4 overflow-hidden rounded-[18px] border border-line p-5" style={{ background: 'radial-gradient(600px 220px at 100% 0%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 70%), var(--card)' }}>
        <div className="flex items-center gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-accent text-accent-fg"><Crown size={22} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[16px] font-semibold">{t('cos.status')}</span>
              <span className="flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium"><BadgeCheck size={12} aria-hidden className="text-accent" />Supporter</span>
            </div>
            <p className="mt-0.5 text-[12.5px] text-muted">{t('cos.thanks')}</p>
          </div>
          <div className="text-right">
            <div className="text-[22px] font-semibold leading-none tracking-tight">{supporter.expires ? daysLeft : '∞'}</div>
            <div className="mt-1 text-[11px] text-muted">{supporter.expires ? t('cos.daysLeft') : t('sup.forever')}</div>
          </div>
        </div>
        {supporter.expires ? (
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-[12px] text-muted">
            <span>{t('sup.until', { date: date(supporter.expires) })}</span>
            <button type="button" className="font-medium text-fg hover:underline" onClick={() => attempt(() => api.app.openLink(BOT_BUY_URL))}>{t('cos.extend')}</button>
          </div>
        ) : null}
      </section>

      <MyThemes />
      <CustomThemeEditor />

      <Section title={t('cos.themes')} hint={t('cos.themesHint')}>
        <div role="radiogroup" aria-label={t('cos.themes')} className="grid grid-cols-4 gap-2.5 min-[1500px]:grid-cols-7">
          {themes.map((d) => {
            const on = s.theme === d.id
            return (
              <button key={d.id} role="radio" aria-checked={on} onClick={() => !on && void setSettings({ theme: d.id })} className={cx('group flex flex-col gap-2 rounded-[12px] border p-2 text-left transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5', on ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>
                <span className="relative block h-[64px] overflow-hidden rounded-[8px] border border-line"><ThemePreview id={d.id} /></span>
                <span className="flex items-center justify-between gap-1 px-0.5 text-[12px] font-medium">
                  <span className="truncate">{t(`theme.${d.id}`)}</span>
                  {on && <Check size={13} aria-hidden className="shrink-0 text-accent" />}
                </span>
              </button>
            )
          })}
        </div>
      </Section>

      <Section title={t('cos.hero')} hint={t('hero.hint')} aside={s.heroStyle === 'custom' ? <Button size="sm" onClick={pickImage}>{t('hero.pick')}</Button> : undefined}>
        <div role="radiogroup" aria-label={t('cos.hero')} className="grid grid-cols-5 gap-2.5">
          {HERO_STYLES.map((v) => {
            const on = s.heroStyle === v
            const Icon = HERO_ICONS[v]
            return (
              <button key={v} role="radio" aria-checked={on} onClick={() => void hero(v)} className={cx('flex flex-col items-center gap-2 rounded-[12px] border px-2 py-4 text-[12px] font-medium transition-[transform,background-color,border-color] duration-200 hover:-translate-y-0.5', on ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>
                <Icon size={20} strokeWidth={1.6} className={on ? 'text-accent' : 'text-muted'} aria-hidden />
                {t(`hero.${v}`)}
              </button>
            )
          })}
        </div>
      </Section>

      <Section title={t('cape.title')} hint={t('cape.hint')}>
        <div role="radiogroup" aria-label={t('cape.title')} className="flex flex-wrap gap-2.5">
          <button role="radio" aria-checked={!s.cape} onClick={() => void setSettings({ cape: '' })} className={cx('grid h-[84px] w-[54px] place-items-center rounded-[10px] border text-[10.5px] text-muted transition-colors', !s.cape ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>{t('cape.none')}</button>
          {CAPES.map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={s.cape === c}
              aria-label={t(`cape.${c}`)}
              title={t(`cape.${c}`)}
              onClick={() => void setSettings({ cape: c })}
              className={cx('h-[84px] w-[54px] rounded-[10px] border bg-no-repeat transition-transform duration-200 [image-rendering:pixelated] hover:-translate-y-1', s.cape === c ? 'border-accent outline-2 outline-offset-2 outline-accent' : 'border-line')}
              style={{ backgroundImage: `url(${CAPE_URLS[c]})`, backgroundSize: '336px 168px', backgroundPosition: '-5px -5px' }}
            />
          ))}
        </div>
      </Section>

      <section className="cos-in mb-4 flex items-center justify-between gap-4 rounded-[16px] border border-line bg-card p-4">
        <div className="flex items-start gap-3">
          <FlaskConical size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <div>
            <div className="text-[13.5px] font-semibold">{t('sup.beta')}</div>
            <div className="text-[12px] text-muted">{t('sup.betaHint')}</div>
          </div>
        </div>
        <Toggle label={t('sup.beta')} checked={s.betaUpdates} onChange={(v) => void setSettings({ betaUpdates: v })} />
      </section>
      <ThanksCard />
    </>
  )
}
