import { applyUserStyle, brand } from '../brand'
import { StyleEditor } from '../components/StyleEditor'
import type { UiStyle } from '../../../shared/style'
import { Check, Cpu, Lock, Gamepad2, Paintbrush, UserRound, Wrench } from 'lucide-react'
import { docsUrl } from '../components/home-meta'
import { useEffect, useRef, useState } from 'react'
import { defaultHome, sameHome } from '../../../shared/home-layout'
import { HERO_STYLES, PERF_PROFILES, SEASONS, SOUND_THEMES, type Settings as S } from '../../../shared/types'
import { BACKDROPS, SUPPORTER_THEMES, THEMES, THEME_GROUPS, THEME_SEASON, themeDef, themeMonth, themeOpen, type Theme } from '../../../shared/themes'
import { AccountSettings } from '../components/AccountSettings'
import { RemoteSettings } from '../components/RemotePlay'
import { api, useApp } from '../state'
import { applyThemeVars } from '../theme'
import { cue } from '../sounds'
import { Button, Group, Input, PageHeader, Row, Segmented, Select, Toggle, cx } from '../ui'

type Section = 'site' | 'appearance' | 'minecraft' | 'launcher' | 'advanced'
const SECTIONS: { id: Section; icon: typeof Cpu }[] = [
  { id: 'site', icon: UserRound },
  { id: 'appearance', icon: Paintbrush },
  { id: 'minecraft', icon: Gamepad2 },
  { id: 'launcher', icon: Cpu },
  { id: 'advanced', icon: Wrench }
]

const CHANNEL_URL = 'https://t.me/applelauncher'
const SUPPORT_TG = '@applelaunchersupport'
const SUPPORT_URL = 'https://t.me/applelaunchersupport'
const SUPPORT_MAIL = 'applelaunchersupport@gmail.com'
const BOT_URL = 'https://t.me/applelauncherbot'
/** opens the bot straight on the supporter screen with the «Купить код» button */
export const BOT_BUY_URL = `${BOT_URL}?start=buy`

/** Number field that saves on blur/Enter, so typing "4" on the way to "4096" doesn't hit validation. */
function NumberField({ value, onSave, min, max, step = 1, width = 'w-24', suffix }: { value: number; onSave: (n: number) => void; min: number; max: number; step?: number; width?: string; suffix?: string }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  const commit = () => {
    const n = Math.round(Number(v))
    if (Number.isFinite(n) && n >= min && n <= max) n !== value && onSave(n)
    else setV(String(value))
  }
  return (
    <span className="flex items-center gap-1.5">
      <Input type="number" min={min} max={max} step={step} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} className={cx(width, 'text-right')} />
      {suffix && <span className="text-[12px] text-muted">{suffix}</span>}
    </span>
  )
}

function TextField({ value, onSave, placeholder }: { value: string; onSave: (s: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return <Input value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className="w-72" />
}

function PathRow({ label, hint, value, pick, onReset }: { label: string; hint?: string; value: string; pick: () => void; onReset?: () => void }) {
  const { t } = useApp()
  return (
    <Row label={label} hint={hint}>
      <span className="max-w-[260px] truncate text-[12px] text-muted" title={value}>{value || t('settings.javaAuto')}</span>
      <Button size="sm" onClick={pick}>{t('common.choose')}</Button>
      {onReset && value && <Button size="sm" variant="ghost" onClick={onReset}>{t('common.reset')}</Button>}
    </Row>
  )
}

export function Settings() {
  const { t } = useApp()
  // another page can ask to open a section (Friends → Account)
  const [section, setSection] = useState<Section>(() => {
    const want = sessionStorage.getItem('settings:section') as Section | null
    sessionStorage.removeItem('settings:section')
    return want && SECTIONS.some((x) => x.id === want) ? want : 'appearance'
  })
  return (
    <div className="flex gap-6">
      <nav aria-label={t('nav.settings')} className="sticky top-0 flex w-44 shrink-0 flex-col gap-0.5 self-start">
        <h1 className="mb-4 px-2 text-[28px] leading-tight font-semibold tracking-[-0.02em]">{t('nav.settings')}</h1>
        {SECTIONS.map(({ id, icon: Icon }) => (
          <button key={id} onClick={() => setSection(id)} aria-current={section === id ? 'page' : undefined} className={cx('flex h-8 items-center gap-2.5 rounded-[8px] px-2 text-[13px] transition-colors', section === id ? 'bg-press text-fg' : 'text-muted hover:bg-hover hover:text-fg')}>
            <span className="grid size-6 place-items-center rounded-[6px] border border-line bg-card"><Icon size={13} aria-hidden /></span>
            {t(`settings.${id}`)}
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 pt-1">
        {section === 'site' && <AccountSettings />}
        {section === 'appearance' && <Appearance />}
        {section === 'minecraft' && <Minecraft />}
        {section === 'launcher' && <Launcher />}
        {section === 'advanced' && <Advanced />}
      </div>
    </div>
  )
}

function useSet() {
  const { setSettings } = useApp()
  return <K extends keyof S>(k: K) => (v: S[K]) => setSettings({ [k]: v } as Partial<S>)
}

type Preview = { bg: string; surface: string; card: string; border: string; accent: string }
const BASE_PREVIEW: Record<'dark' | 'light', Preview> = {
  dark: { bg: '#0b0b0b', surface: '#0e0e0e', card: '#141414', border: '#222222', accent: '#ffffff' },
  light: { bg: '#ffffff', surface: '#f5f5f7', card: '#fafafa', border: '#e5e5e7', accent: '#111111' }
}

/** A tiny window in the theme's colours: sidebar, page, two cards and an accent pill. */
export function Mini({ p, backdrop }: { p: Preview; backdrop?: boolean }) {
  return (
    <span aria-hidden className="absolute inset-0 flex" style={backdrop ? { background: 'linear-gradient(135deg, #3b5bff, #b44bff 55%, #ff7a59)' } : undefined}>
      <span className="h-full w-[26%]" style={{ background: p.surface }} />
      <span className="flex flex-1 flex-col gap-1.5 p-2" style={{ background: p.bg }}>
        <span className="h-2 w-1/2 rounded-full" style={{ background: p.accent }} />
        <span className="h-3.5 rounded-[4px] border" style={{ background: p.card, borderColor: p.border }} />
        <span className="h-3.5 rounded-[4px] border" style={{ background: p.card, borderColor: p.border }} />
      </span>
    </span>
  )
}

export function ThemePreview({ id }: { id: Theme }) {
  const def = themeDef(id)
  if (id === 'system') {
    return (
      <>
        <Mini p={BASE_PREVIEW.dark} />
        <span aria-hidden className="absolute inset-0" style={{ clipPath: 'polygon(50% 0, 100% 0, 100% 100%, 50% 100%)' }}><Mini p={BASE_PREVIEW.light} /></span>
      </>
    )
  }
  const v = def.vars
  return <Mini p={v ? { bg: v.bg, surface: v.surface, card: v.card, border: v.border, accent: v.accent } : BASE_PREVIEW[id === 'light' ? 'light' : 'dark']} backdrop={!!def.material} />
}

function ThemePicker() {
  const { t, settings: s, setSettings, supporter, toast } = useApp()
  const monthName = (m: number) => new Date(2000, m, 1).toLocaleString(s.language === 'en' ? 'en' : 'ru', { day: 'numeric', month: 'long' })
  const pick = (id: Theme) => {
    if (SUPPORTER_THEMES.has(id) && !supporter.active) return toast(t('sup.locked'))
    if (!themeOpen(id)) return toast(t('theme.opensIn', { month: monthName(themeMonth(id)) }))
    // a seasonal theme brings its seasonal effect along; the effect can still be changed separately
    const season = THEME_SEASON[id]
    void setSettings({ theme: id, ...(season ? { season } : {}), ...(s.autoSeason ? { autoSeason: false } : {}) })
  }
  return (
    <div className="mb-2">
      {THEME_GROUPS.map((g) => (
        <section key={g} className="mb-5">
          <h3 className="mb-2 px-1 text-[12px] font-medium text-muted">{t(`theme.group.${g}`)}</h3>
          {g === 'glass' && <p className="mb-2 px-1 text-[12px] text-muted">{t('theme.glassHint')}</p>}
          {g === 'seasons' && <p className="mb-2 px-1 text-[12px] text-muted">{t('theme.seasonFx')}</p>}
          {g === 'monthly' && <p className="mb-2 px-1 text-[12px] text-muted">{t('theme.monthlyHint')}</p>}
          <div role="radiogroup" aria-label={t(`theme.group.${g}`)} className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2">
            {THEMES.filter((d) => d.group === g).map((d) => {
              const on = s.theme === d.id
              const locked = (SUPPORTER_THEMES.has(d.id) && !supporter.active) || !themeOpen(d.id)
              return (
                <button
                  key={d.id}
                  role="radio"
                  aria-checked={on}
                  onClick={() => !on && pick(d.id)}
                  className={cx('flex flex-col gap-1.5 rounded-[12px] border p-1.5 text-left transition-colors', on ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}
                >
                  <span className="relative block h-[64px] overflow-hidden rounded-[8px] border border-line"><ThemePreview id={d.id} /></span>
                  <span className="flex items-center justify-between gap-1 px-1 pb-0.5 text-[12px] font-medium">
                    <span className="truncate">{t(`theme.${d.id}`)}</span>
                    {on && <Check size={13} aria-hidden className="shrink-0" />}
                    {locked && !on && <Lock size={12} aria-label={t('sup.badge')} className="shrink-0 text-muted" />}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

/** Previews while dragging and saves on release, like the memory slider. */
function Transparency() {
  const { t, settings: s, setSettings } = useApp()
  const [v, setV] = useState(s.transparency)
  useEffect(() => setV(s.transparency), [s.transparency])
  return (
    <span className="flex items-center gap-3">
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(v * 100)}
        aria-label={t('settings.transparency')}
        onChange={(e) => { const n = Number(e.target.value) / 100; setV(n); applyThemeVars(s.theme, n) }}
        onPointerUp={() => v !== s.transparency && void setSettings({ transparency: v })}
        onKeyUp={() => v !== s.transparency && void setSettings({ transparency: v })}
        className="w-44"
      />
      <span className="w-10 text-right text-[12px] text-muted tabular-nums">{Math.round(v * 100)}%</span>
    </span>
  )
}

/** Background of the launch card on the home screen. Everything but the classic picture is for supporters. */
function HeroPicker() {
  const { t, settings: s, setSettings, supporter, toast, attempt } = useApp()
  const choose = async (v: S['heroStyle']) => {
    if (v !== 'classic' && !supporter.active) return toast(t('sup.locked'))
    if (v === 'custom' && !s.heroImage) return pickImage()
    await setSettings({ heroStyle: v })
  }
  const pickImage = async () => {
    if (!supporter.active) return toast(t('sup.locked'))
    if (await attempt(async () => (await api.supporter.pickHero(), true))) await supporter.reload()
  }
  return (
    <Group title={t('hero.title')}>
      <Row label={t('hero.title')} hint={t('hero.hint')}>
        <Segmented label={t('hero.title')} value={supporter.active ? s.heroStyle : 'classic'} onChange={(v) => void choose(v)} options={HERO_STYLES.map((v) => ({ value: v, label: t(`hero.${v}`) }))} />
      </Row>
      {supporter.active && s.heroStyle === 'custom' && (
        <Row label={t('hero.pick')}>
          <Button size="sm" onClick={pickImage}>{t('hero.pick')}</Button>
        </Row>
      )}
    </Group>
  )
}

function Appearance() {
  const { t, settings: s } = useApp()
  const set = useSet()
  return (
    <>
      <PageHeader title={t('settings.appearance')} />
      <h2 className="mb-3 px-1 text-[15px] font-semibold">{t('settings.theme')}</h2>
      <ThemePicker />
      <HeroPicker />
      <Group>
        {themeDef(s.theme).material && (
          <Row label={t('settings.transparency')} hint={t('settings.transparencyHint')}>
            <Transparency />
          </Row>
        )}
        {themeDef(s.theme).material && (
          <Row label={t('settings.backdrop')} hint={t('settings.backdropHint')}>
            <Select className="w-44" label={t('settings.backdrop')} value={s.backdrop} onChange={(v) => set('backdrop')(v as S['backdrop'])} options={BACKDROPS.map((b) => ({ value: b, label: t(`backdrop.${b}`) }))} />
          </Row>
        )}
        <Row label={t('settings.animations')} hint={t('settings.animationsHint')}>
          <Toggle label={t('settings.animations')} checked={s.animations} onChange={set('animations')} />
        </Row>
        <Row label={t('settings.season')} hint={t('settings.seasonHint')}>
          <Segmented label={t('settings.season')} value={s.season} onChange={set('season')} options={SEASONS.map((v) => ({ value: v, label: t(`season.${v}`) }))} />
        </Row>
        <SupporterExtras />
        <Row label={t('settings.scale')}>
          <Select className="w-28" label={t('settings.scale')} value={String(s.scale)} onChange={(v) => set('scale')(Number(v))} options={[0.8, 0.9, 1, 1.1, 1.25, 1.5].map((n) => ({ value: String(n), label: `${Math.round(n * 100)}%` }))} />
        </Row>
      </Group>
      <FineTuning />
    </>
  )
}

/** 2.1: the player's own fine-tuning of nearly every element; shown at once, saved a moment after the last change. */
function FineTuning() {
  const { settings: s, setSettings } = useApp()
  const en = s.language === 'en'
  const [v, setV] = useState(s.uiStyle)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => setV(s.uiStyle), [s.uiStyle])
  useEffect(() => () => clearTimeout(timer.current), [])
  const change = (next: UiStyle) => {
    setV(next)
    applyUserStyle(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void setSettings({ uiStyle: next }), 400)
  }
  return (
    <>
      <h2 className="mt-8 mb-1 px-1 text-[15px] font-semibold">{en ? 'Fine-tuning' : 'Детальная настройка'}</h2>
      <p className="mb-3 px-1 text-[12.5px] text-muted">{en ? 'Colours, background, text, buttons, the Play button, cards, fields, menu, switches, dialogs, scrollbars and motion. Works on top of the theme.' : 'Цвета, фон, текст, кнопки, «Играть», карточки, поля, меню, переключатели, окна, прокрутка и анимации. Поверх выбранной темы.'}</p>
      <StyleEditor value={v} onChange={change} en={en} />
    </>
  )
}

function Minecraft() {
  const { t, settings: s, attempt, supporter, toast } = useApp()
  const set = useSet()
  const [ram, setRam] = useState<number>()
  const [mem, setMem] = useState(s.memory)
  useEffect(() => setMem(s.memory), [s.memory])
  useEffect(() => {
    // navigator.deviceMemory is capped at 8 in Chromium; good enough for a soft hint
    setRam((navigator as Navigator & { deviceMemory?: number }).deviceMemory)
  }, [])
  return (
    <>
      <PageHeader title={t('settings.minecraft')} />
      <Group title={t('settings.performance')}>
        <Row label={t('perf.title')} hint={supporter.active ? t(`perf.hint.${s.perf || 'off'}`) : t('sup.locked')}>
          <Segmented
            label={t('perf.title')}
            value={supporter.active ? s.perf : ''}
            onChange={(v) => (v && !supporter.active ? toast(t('sup.locked')) : void set('perf')(v))}
            options={PERF_PROFILES.map((v) => ({ value: v, label: t(`perf.${v || 'off'}`) }))}
          />
        </Row>
        {(!s.perf || !supporter.active) && <Row label={t('settings.memory')} hint={t('settings.memoryHint')}>
          <input
            type="range"
            min={1024}
            max={Math.max(16384, s.memory)}
            step={512}
            value={mem}
            onChange={(e) => setMem(Number(e.target.value))}
            onPointerUp={() => mem !== s.memory && set('memory')(mem)}
            onKeyUp={() => mem !== s.memory && set('memory')(mem)}
            aria-label={t('settings.memory')}
            className="w-48 accent-[var(--fg)]"
          />
          <span className="w-16 text-right text-[13px] tabular-nums">{(mem / 1024).toFixed(1)} {t('settings.gb')}</span>
        </Row>}
        <PathRow label={t('settings.java')} hint={t('settings.javaHint')} value={s.javaPath} pick={async () => { const p = await attempt(() => api.app.pickJava()); if (p) await set('javaPath')(p) }} onReset={() => set('javaPath')('')} />
        <Row label={t('settings.jvmArgs')} hint={t('settings.jvmHint')}>
          <TextField value={s.jvmArgs} onSave={set('jvmArgs')} placeholder="-XX:+UseG1GC" />
        </Row>
      </Group>
      {ram !== undefined && ram < 8 && s.memory > ram * 1024 * 0.75 && <p className="-mt-4 mb-6 px-1 text-[12px] text-muted">{t('settings.memoryWarn')}</p>}
      <Group title={t('settings.window')}>
        <Row label={t('settings.resolution')}>
          <NumberField value={s.width} onSave={set('width')} min={320} max={7680} />
          <span className="text-muted">×</span>
          <NumberField value={s.height} onSave={set('height')} min={240} max={4320} />
        </Row>
        <Row label={t('settings.fullscreen')}>
          <Toggle label={t('settings.fullscreen')} checked={s.fullscreen} onChange={set('fullscreen')} />
        </Row>
      </Group>
      <Group title={t('settings.files')}>
        <PathRow label={t('settings.gameDir')} hint={t('settings.gameDirHint')} value={s.gameDir} pick={async () => { const p = await attempt(() => api.app.pickDir()); if (p) await set('gameDir')(p) }} />
      </Group>
    </>
  )
}

function Launcher() {
  const { t, settings: s, attempt, toast, update, instances, homeEdit, go, setSettings } = useApp()
  const set = useSet()
  const [checking, setChecking] = useState(false)
  const check = async () => {
    setChecking(true)
    const r = await attempt(() => api.app.checkUpdates())
    setChecking(false)
    if (!r) return
    if (r.status === 'dev') return toast(t('settings.updDev'))
    if (r.status === 'latest') return toast(t('settings.updLatest'))
    // nothing installs by itself: the same question as at startup
    update.setOffer({ version: r.version })
  }
  return (
    <>
      <PageHeader title={t('settings.launcher')} />
      <Group>
        <Row label={t('settings.autostart')} hint={t('settings.autostartHint')}>
          <Toggle label={t('settings.autostart')} checked={s.autostart} onChange={set('autostart')} />
        </Row>
        <Row label={t('settings.closeOnLaunch')} hint={t('settings.closeOnLaunchHint')}>
          <Toggle label={t('settings.closeOnLaunch')} checked={s.closeOnLaunch} onChange={set('closeOnLaunch')} />
        </Row>
        <Row label={t('settings.language')}>
          <Segmented label={t('settings.language')} value={s.language} onChange={set('language')} options={[{ value: 'ru', label: 'Русский' }, { value: 'en', label: 'English' }]} />
        </Row>
      </Group>
      <RemoteSettings />
      <Group title={t('settings.home')}>
        <Row label={t('settings.homeEdit')} hint={instances.length ? t('settings.homeEditHint') : t('settings.homeNoPacks')}>
          <Button size="sm" disabled={instances.length === 0} onClick={() => { homeEdit.set(true); go('home') }}>{t('settings.homeEditBtn')}</Button>
        </Row>
        <Row label={t('settings.homeReset')} hint={t('settings.homeResetHint')}>
          <Button size="sm" disabled={sameHome(s.home, defaultHome())} onClick={async () => { await setSettings({ home: defaultHome() }); toast(t('settings.homeResetDone')) }}>{t('common.reset')}</Button>
        </Row>
      </Group>
      <Group title={t('settings.history')}>
        <Row label={t('settings.historyOn')} hint={t('settings.historyOnHint')}>
          <Toggle label={t('settings.historyOn')} checked={s.recentEnabled} onChange={set('recentEnabled')} />
        </Row>
        <Row label={t('settings.historyClear')} hint={t('settings.historyClearHint')}>
          <Button size="sm" disabled={s.recent.length === 0} onClick={async () => { await setSettings({ recent: [] }); toast(t('settings.historyCleared')) }}>{t('common.clear')}</Button>
        </Row>
      </Group>
      <SupporterGroup />
      <HelpGroup />
      <TelegramGroup />
      {brand && (
        <Group title={brand.name}>
          <Row label={s.language === 'en' ? 'Made in the AppleLauncher builder' : 'Сделан в конструкторе AppleLauncher'} hint={s.language === 'en' ? 'Its author releases new versions by rebuilding it' : 'Новые версии выходят, когда автор пересобирает лаунчер'}>
            <Button size="sm" variant="ghost" onClick={() => attempt(() => api.app.openExternal('https://applelauncher.site'))}>applelauncher.site</Button>
          </Row>
        </Group>
      )}
      <Group title={t('settings.updates')}>
        {!brand && <Row label={t('settings.autoUpdate')} hint={t('settings.autoUpdateHint')}>
          <Toggle label={t('settings.autoUpdate')} checked={s.checkUpdates} onChange={set('checkUpdates')} />
        </Row>}
        <Row label={t('settings.crashReports')} hint={t('settings.crashReportsHint')}>
          <Segmented label={t('settings.crashReports')} value={s.crashReports} onChange={(v) => void setSettings({ crashReports: v })} options={(['', 'on', 'off'] as const).map((v) => ({ value: v, label: t(`settings.crashReports.${v || 'ask'}`) }))} />
        </Row>
        {!brand && <Row label={t('settings.checkNow')}>
          <Button size="sm" disabled={checking} onClick={check}>{checking ? t('settings.checking') : t('settings.check')}</Button>
        </Row>}
      </Group>
      <Group title={t('settings.files')}>
        <PathRow label={t('settings.downloads')} hint={t('settings.downloadsHint')} value={s.downloadsDir} pick={async () => { const p = await attempt(() => api.app.pickDir()); if (p) await set('downloadsDir')(p) }} />
      </Group>
    </>
  )
}

/** The documentation page on the website: install, every feature, questions and answers. */
function HelpGroup() {
  const { t, attempt, settings: s } = useApp()
  return (
    <Group title={t('docs.title')}>
      <Row label={t('docs.open')} hint={t('docs.hint')}>
        <Button size="sm" variant="primary" onClick={() => attempt(() => api.app.openLink(docsUrl(s.language)))}>{t('contacts.open')}</Button>
      </Row>
    </Group>
  )
}

/** The bot, the channel and the support chat, one click each. */
function TelegramGroup() {
  const { t, attempt } = useApp()
  const open = (url: string) => () => attempt(() => api.app.openLink(url))
  return (
    <Group title={t('tg.title')}>
      <Row label={t('tg.bot')} hint={`@applelauncherbot · ${t('tg.botHint')}`}>
        <Button size="sm" variant="primary" onClick={open(BOT_URL)}>{t('contacts.open')}</Button>
      </Row>
      <Row label={t('contacts.channel')} hint={t('contacts.channelHint')}>
        <Button size="sm" onClick={open(CHANNEL_URL)}>{t('contacts.open')}</Button>
      </Row>
      <Row label={t('contacts.support')} hint={`${SUPPORT_TG} · ${t('contacts.supportHint')}`}>
        <Button size="sm" onClick={open(SUPPORT_URL)}>{t('contacts.open')}</Button>
      </Row>
    </Group>
  )
}

/** Codes are bought from the developer in Telegram; the launcher only checks their signature. */
function SupporterGroup() {
  const { t, settings: s, attempt, toast, supporter, setSettings, dialogs, go } = useApp()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const date = (ms: number) => new Date(ms).toLocaleDateString(s.language === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
  const activate = async () => {
    setBusy(true)
    const ok = await attempt(async () => (await api.supporter.activate(code.trim()), true))
    setBusy(false)
    if (!ok) return
    setCode('')
    await supporter.reload()
    toast(t('sup.activated'))
    go('cosmetics')
  }
  const status = supporter.active
    ? supporter.expires ? t('sup.until', { date: date(supporter.expires) }) : t('sup.forever')
    : supporter.reason === 'expired' ? t('sup.expired', { date: date(supporter.expires ?? 0) })
    : supporter.reason === 'revoked' ? t('sup.revoked')
    : supporter.reason === 'invalid' ? t('sup.invalid') : undefined
  return (
    <Group title={t('sup.title')}>
      {supporter.active ? (
        <Row label={t('sup.active')} hint={status}>
          <Button size="sm" variant="ghost" onClick={async () => { if (await attempt(async () => (await api.supporter.remove(), true))) { await supporter.reload(); toast(t('sup.removed')) } }}>{t('sup.remove')}</Button>
        </Row>
      ) : (
        <>
          <div className="px-4 py-3 text-[13px]">
            <p className="mb-1.5">{t('sup.pitch')}</p>
            <ul className="list-disc space-y-0.5 pl-5 text-muted">
              {(['themes', 'hero', 'badge', 'beta', 'snapshots', 'priority'] as const).map((k) => <li key={k}>{t(`sup.perk.${k}`)}</li>)}
            </ul>
            {status && <p className="mt-2 text-[12px] text-accent">{status}</p>}
          </div>
          <Row label={t('sup.buy')}>
            <Button size="sm" onClick={() => attempt(() => api.app.openLink(BOT_BUY_URL))}>{t('contacts.open')}</Button>
          </Row>
          <Row label={t('sup.code')}>
            <Input className="w-64 font-mono text-[12px]" value={code} placeholder={t('sup.codePh')} aria-label={t('sup.code')} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code.trim() && !busy && void activate()} />
            <Button size="sm" disabled={!code.trim() || busy} onClick={activate}>{t('sup.activate')}</Button>
          </Row>
        </>
      )}
      {supporter.active && (
        <>
          <Row label={t('sup.beta')} hint={t('sup.betaHint')}>
            <Toggle label={t('sup.beta')} checked={s.betaUpdates} onChange={(v) => void setSettings({ betaUpdates: v })} />
          </Row>
          <p className="px-4 py-3 text-[12px] text-muted">{t('sup.priority')}</p>
        </>
      )}
    </Group>
  )
}

function Advanced() {
  const { t, settings: s, attempt, toast, selected, launch, dialogs } = useApp()
  const set = useSet()
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.app.info>>>()
  useEffect(() => void api.app.info().then(setInfo), [])
  const busy = ['preparing', 'downloading', 'verifying', 'launching', 'running'].includes(launch.phase)
  return (
    <>
      <PageHeader title={t('settings.advanced')} />
      {!brand && <Group title={t('settings.account')}>
        <Row label={t('settings.clientId')} hint={t('settings.clientIdHint')}>
          <TextField value={s.msClientId} onSave={set('msClientId')} placeholder="00000000-0000-0000-0000-000000000000" />
        </Row>
        <Row label={t('settings.azureGuide')}>
          <Button size="sm" variant="ghost" onClick={() => attempt(() => api.app.openExternal('https://aka.ms/mce-reviewappid'))}>{t('settings.openGuide')}</Button>
        </Row>
      </Group>}
      <Group title={t('settings.maintenance')}>
        <Row label={t('logs.title')} hint={t('settings.logsHint')}>
          <Button size="sm" onClick={() => dialogs.setLogs(true)}>{t('settings.show')}</Button>
          <Button size="sm" variant="ghost" onClick={() => attempt(() => api.app.openLogs())}>{t('logs.folder')}</Button>
        </Row>
        <Row label={t('settings.verify')} hint={selected ? t('settings.verifyHint', { name: selected.name }) : t('settings.verifyNone')}>
          <Button size="sm" disabled={!selected || busy} onClick={async () => { if (selected && (await attempt(async () => (await api.launch.verify(selected.id), true)))) toast(t('versions.verified')) }}>{t('settings.verifyBtn')}</Button>
        </Row>
        <Row label={t('settings.cache')} hint={t('settings.cacheHint')}>
          <Button size="sm" disabled={busy} onClick={async () => { if (await attempt(async () => (await api.app.clearCache(), true))) toast(t('settings.cacheCleared')) }}>{t('settings.clear')}</Button>
        </Row>
      </Group>
      <Group title={t('contacts.title')}>
        <Row label={t('contacts.mail')} hint={SUPPORT_MAIL}>
          <Button size="sm" onClick={() => attempt(() => api.app.mailSupport())}>{t('contacts.write')}</Button>
          <Button size="sm" variant="ghost" onClick={async () => { if (await attempt(async () => (await navigator.clipboard.writeText(SUPPORT_MAIL), true))) toast(t('contacts.copied')) }}>{t('contacts.copy')}</Button>
        </Row>
      </Group>
      <Group title={t('settings.about')}>
        <Row label="AppleLauncher" hint={info ? `${t('settings.version')} ${info.version}` : undefined} />
        {info && <Row label="Electron" hint={`Electron ${info.electron}, Chromium ${info.chrome}, Node ${info.node}`} />}
        <Row label={t('settings.disclaimer')} hint={t('settings.disclaimerText')} />
      </Group>
    </>
  )
}

/** Sounds, the launch splash and the calendar theme: for supporters. */
function SupporterExtras() {
  const { t, settings: s, supporter, toast } = useApp()
  const set = useSet()
  const guard = <V,>(fn: (v: V) => unknown, free: (v: V) => boolean) => (v: V) => (!supporter.active && !free(v) ? toast(t('sup.locked')) : void fn(v))
  const locked = supporter.active ? undefined : t('sup.locked')
  return (
    <>
      <Row label={t('sound.title')} hint={locked ?? t('sound.hint')}>
        <Segmented
          label={t('sound.title')}
          value={supporter.active ? s.sounds : 'off'}
          onChange={guard((v: S['sounds']) => { void set('sounds')(v); cue('ready', v) }, (v) => v === 'off')}
          options={SOUND_THEMES.map((v) => ({ value: v, label: t(`sound.${v}`) }))}
        />
      </Row>
      <Row label={t('splash.title')} hint={locked ?? t('splash.hint')}>
        <Toggle label={t('splash.title')} checked={supporter.active && s.splash} onChange={guard(set('splash'), (v) => !v)} />
      </Row>
      <Row label={t('fps.title')} hint={locked ?? t('fps.hint')}>
        <Toggle label={t('fps.title')} checked={supporter.active && s.fpsOverlay} onChange={guard(set('fpsOverlay'), (v) => !v)} />
      </Row>
      <Row label={t('autoSeason.title')} hint={locked ?? t('autoSeason.hint')}>
        <Toggle label={t('autoSeason.title')} checked={supporter.active && s.autoSeason} onChange={guard(set('autoSeason'), (v) => !v)} />
      </Row>
    </>
  )
}
