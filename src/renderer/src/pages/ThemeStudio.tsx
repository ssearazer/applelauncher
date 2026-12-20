// «Мои темы»: a supporter designs AppleLauncher itself with the builder's Design tools. The window shows the theme while it is made.
import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronDown, Copy, ImagePlus, Loader2, Save, Sparkles, Wand2 } from 'lucide-react'
import { LOOK_CORNERS, LOOK_FONTS, LOOK_HOMES, LOOK_NAV, LOOK_PRESETS, BRAND_ACCENTS, designPrompt, safeCss } from '../../../shared/brand'
import { MAX_MY_THEMES, cleanMyTheme, newMyTheme, type MyTheme } from '../../../shared/mythemes'
import { applyLook, previewLook, setStudioMode } from '../brand'
import { StyleEditor } from '../components/StyleEditor'
import { api, useApp } from '../state'
import { Button, Input, PageHeader, Segmented, cx } from '../ui'
import { CORNER_TEXT, FONT_STACK, FONT_TEXT, Field, Mock, NAV_TEXT, PRESET_TEXT, Variant, sameLook } from './Builder'

/** which theme the studio opens: an id of a saved one, a ready draft (a pasted code), or a new one */
let opening: string | MyTheme | undefined
export function openThemeStudio(go: (p: 'themes') => void, what?: string | MyTheme): void {
  opening = what
  go('themes')
}

export function ThemeStudio() {
  const { settings, setSettings, go, supporter, toast, attempt } = useApp()
  const en = settings.language === 'en'
  const L = (ru: string, eng: string) => (en ? eng : ru)
  const [t, setT] = useState<MyTheme>(() => {
    const o = opening
    opening = undefined
    if (typeof o === 'object') return o
    const saved = settings.myThemes.find((x) => x.id === o)
    return saved ? { ...saved } : newMyTheme(L(`Тема ${settings.myThemes.length + 1}`, `Theme ${settings.myThemes.length + 1}`))
  })
  const [fine, setFine] = useState(!!t.style)
  const [wish, setWish] = useState('')
  const [busy, setBusy] = useState(false)
  const [manual, setManual] = useState(false)
  const [answer, setAnswer] = useState('')
  const set = (p: Partial<MyTheme>) => setT((x) => ({ ...x, ...p }))
  const isNew = !settings.myThemes.some((x) => x.id === t.id)
  const full = isNew && settings.myThemes.length >= MAX_MY_THEMES

  // the window wears the theme while it is being made; leaving the page puts the theme in use back
  useEffect(() => {
    previewLook(t.look)
    applyLook({ accent: t.accent, background: t.background, theme: t.theme, style: t.style, css: t.css })
    setStudioMode(t.theme)
  }, [t])
  useEffect(() => () => {
    setStudioMode(undefined)
    previewLook(undefined)
    applyLook()
  }, [])

  // a supporter perk: without a code the page only says what it gives
  if (!supporter.active) {
    return (
      <div className="pb-6">
        <PageHeader title={L('Мои темы', 'My themes')} subtitle={L('Свои темы для AppleLauncher доступны поддержавшим', 'Your own AppleLauncher themes are for supporters')} />
        <Button variant="primary" onClick={() => go('cosmetics')}>{L('Что даёт поддержка', 'What support gives')}</Button>
      </div>
    )
  }

  /** the launcher's own AI writes the design from the words; the window wears it at once */
  const aiDesign = async () => {
    setBusy(true)
    const raw = await attempt(() => api.ai.design(wish, t.name, t.accent, t.theme))
    setBusy(false)
    const css = raw ? safeCss(raw) : ''
    if (!raw) return
    if (!css) return toast(L('ИИ прислал то, что нельзя загрузить. Попробуйте ещё раз', 'The AI sent something that cannot load. Try again'))
    set({ css })
    toast(L('Готово: дизайн уже на окне. Не понравилось — нажмите ещё раз или «Снять»', 'Done: the design is on the window. Not right? Try again or take it off'))
  }
  const copyPrompt = async () => {
    if (await attempt(async () => (await navigator.clipboard.writeText(designPrompt(t, wish)), true))) toast(L('Промпт скопирован. Вставьте его в любой ИИ', 'Prompt copied. Paste it into any AI'))
  }
  const tryAnswer = () => {
    const css = safeCss(answer)
    if (!css) return toast(L('Вставьте сюда ответ ИИ: блок с CSS', 'Paste the AI answer here: the CSS block'))
    set({ css })
    toast(L('Дизайн надет на окно', 'The design is on the window'))
  }

  const save = async () => {
    const clean = cleanMyTheme(t)
    if (!clean) return
    const list = isNew ? [...settings.myThemes, clean] : settings.myThemes.map((x) => (x.id === clean.id ? clean : x))
    await setSettings({ myThemes: list, myTheme: clean.id })
    toast(L('Тема сохранена и включена', 'Theme saved and turned on'))
    go('cosmetics')
  }

  return (
    <div className="mx-auto max-w-[860px] pb-10">
      <PageHeader title={isNew ? L('Новая тема', 'New theme') : L('Изменить тему', 'Edit theme')} subtitle={L('Сделайте AppleLauncher своим: всё, что есть в дизайне конструктора. Окно сразу показывает результат', 'Make AppleLauncher your own with the builder\'s design tools. The window shows the result right away')}>
        <Button variant="ghost" onClick={() => go('cosmetics')}><ArrowLeft size={14} /> {L('Назад', 'Back')}</Button>
        <Button variant="primary" disabled={full} onClick={() => void save()}><Save size={14} /> {L('Сохранить и включить', 'Save and turn on')}</Button>
      </PageHeader>
      {full && <p role="status" className="mb-4 rounded-[12px] border border-line bg-hover px-3 py-2 text-[12.5px] text-muted">{L(`Можно хранить до ${MAX_MY_THEMES} тем: удалите одну, чтобы сохранить новую`, `Up to ${MAX_MY_THEMES} themes: delete one to save a new one`)}</p>}
      <div className="flex flex-col gap-6">
        <Field label={L('Название', 'Name')}>
          <Input value={t.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} aria-label={L('Название', 'Name')} />
        </Field>
        <Field label={L('Готовый стиль', 'Ready style')} hint={L('Нажмите на любой, потом поменяйте любую деталь ниже', 'Pick one, then change any detail below')}>
          <div className="grid grid-cols-2 gap-3 min-[1100px]:grid-cols-4">
            {LOOK_PRESETS.map((p) => {
              const on = sameLook(t.look, p.look) && t.accent === p.accent
              return (
                <button key={p.id} type="button" aria-pressed={on} onClick={() => set({ look: { ...t.look, ...p.look, intro: t.look.intro }, accent: p.accent, theme: p.theme })}
                  className={cx('flex flex-col gap-2 rounded-[14px] border p-2.5 text-left transition-colors', on ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>
                  <Mock look={p.look} accent={p.accent} light={p.theme === 'light'} />
                  <span className="px-1 text-[13px] font-medium">{PRESET_TEXT[p.id][en ? 1 : 0]}</span>
                </button>
              )
            })}
          </div>
        </Field>
        <Field label={L('Где меню', 'Menu position')}>
          <div className="grid grid-cols-4 gap-2">
            {LOOK_NAV.map((n) => (
              <Variant key={n} on={t.look.nav === n} onClick={() => set({ look: { ...t.look, nav: n } })} label={NAV_TEXT[n][en ? 1 : 0]}>
                <Mock look={{ ...t.look, nav: n }} accent={t.accent} light={t.theme === 'light'} />
              </Variant>
            ))}
          </div>
        </Field>
        <Field label={L('Главный экран', 'Home screen')}>
          <div className="grid grid-cols-2 gap-2">
            {LOOK_HOMES.map((h) => (
              <Variant key={h} on={t.look.home === h} onClick={() => set({ look: { ...t.look, home: h } })} label={h === 'focus' ? L('Одна большая кнопка «Играть»', 'One big Play button') : L('Всё сразу: сборки, новости, друзья', 'Everything: packs, news, friends')}>
                <Mock look={{ ...t.look, home: h }} accent={t.accent} light={t.theme === 'light'} />
              </Variant>
            ))}
          </div>
        </Field>
        <Field label={L('Скругления', 'Corners')}>
          <div className="grid grid-cols-4 gap-2">
            {LOOK_CORNERS.map((c) => (
              <Variant key={c} on={t.look.corners === c} onClick={() => set({ look: { ...t.look, corners: c } })} label={CORNER_TEXT[c][en ? 1 : 0]}>
                <span className="grid h-[52px] place-items-center"><span className="block h-8 w-14 border-2" style={{ borderColor: t.accent, borderRadius: { square: 0, sharp: 4, soft: 10, round: 18 }[c] }} /></span>
              </Variant>
            ))}
          </div>
        </Field>
        <Field label={L('Шрифт', 'Font')}>
          <div className="grid grid-cols-4 gap-2">
            {LOOK_FONTS.map((f) => (
              <Variant key={f} on={t.look.font === f} onClick={() => set({ look: { ...t.look, font: f } })} label={FONT_TEXT[f][en ? 1 : 0]}>
                <span className="grid h-[52px] place-items-center text-[26px] font-semibold" style={{ fontFamily: FONT_STACK[f] }}>Аа</span>
              </Variant>
            ))}
          </div>
        </Field>
        <Field label={L('Размер интерфейса', 'Interface size')}>
          <Segmented label={L('Размер интерфейса', 'Interface size')} value={t.look.density} onChange={(v) => set({ look: { ...t.look, density: v } })} options={[{ value: 'compact', label: L('Компактный', 'Compact') }, { value: 'normal', label: L('Обычный', 'Normal') }, { value: 'large', label: L('Крупный', 'Large') }]} />
        </Field>
        <Field label={L('Главный цвет', 'Main colour')}>
          <div className="flex flex-wrap items-center gap-2">
            {BRAND_ACCENTS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={t.accent === c} onClick={() => set({ accent: c })}
                className={cx('size-8 rounded-full border-2 transition-transform active:scale-90', t.accent === c ? 'border-fg' : 'border-transparent')} style={{ background: c }} />
            ))}
            <label className="relative size-8 cursor-pointer overflow-hidden rounded-full border border-line" title={L('Свой цвет', 'Custom colour')}>
              <input type="color" value={t.accent} onChange={(e) => set({ accent: e.target.value })} className="absolute -inset-2 size-12 cursor-pointer opacity-0" />
              <span className="grid size-full place-items-center text-[14px] text-muted">+</span>
            </label>
          </div>
        </Field>
        <Field label={L('Тема', 'Theme')}>
          <Segmented label={L('Тема', 'Theme')} value={t.theme} onChange={(v) => set({ theme: v })} options={[{ value: 'dark', label: L('Тёмная', 'Dark') }, { value: 'light', label: L('Светлая', 'Light') }]} />
        </Field>
        <Field label={L('Фоновая картинка (необязательно)', 'Background picture (optional)')} hint={L('Её немного затемнит, чтобы текст читался', 'It is dimmed so text stays readable')}>
          <div className="flex items-center gap-3">
            <div className="h-14 w-24 overflow-hidden rounded-[10px] border border-line bg-card">{t.background && <img src={t.background} alt="" className="size-full object-cover" />}</div>
            <Button onClick={async () => { const b = await api.builder.pickBackground().catch(() => undefined); if (b) set({ background: b }) }}><ImagePlus size={14} /> {L('Выбрать картинку', 'Choose picture')}</Button>
            {t.background && <Button variant="ghost" onClick={() => set({ background: undefined })}>{L('Убрать', 'Remove')}</Button>}
          </div>
        </Field>
        <div className="rounded-[14px] border border-line">
          <button type="button" onClick={() => setFine((o) => !o)} aria-expanded={fine} className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left">
            <span className="text-[13px] font-medium">{L('Детальная настройка', 'Fine-tuning')}{t.style && <span className="ml-2 rounded-full bg-accent px-1.5 py-px text-[10.5px] text-accent-fg">{Object.keys(t.style).length}</span>}
              <span className="block text-[12px] font-normal text-muted">{L('Цвета, фон, шрифты, кнопки, «Играть», карточки, поля, меню, окна, анимации', 'Colours, background, fonts, buttons, Play, cards, fields, menu, dialogs, motion')}</span>
            </span>
            <ChevronDown size={16} className={cx('shrink-0 text-muted transition-transform', fine && 'rotate-180')} />
          </button>
          {fine && <div className="border-t border-line p-3"><StyleEditor value={t.style ?? {}} en={en} onChange={(st) => set({ style: Object.keys(st).length ? st : undefined })} /></div>}
        </div>
        <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-card p-4">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-accent text-accent-fg"><Sparkles size={17} aria-hidden /></span>
            <div className="min-w-0">
              <div className="text-[13.5px] font-semibold">{L('Создать с ИИ', 'Create with AI')}{t.css && <span className="ml-2 rounded-full bg-hover px-2 py-px text-[11px] font-medium text-muted">{L('надет', 'on')}</span>}</div>
              <p className="text-[12px] text-muted">{L('Опишите словами, какой хотите AppleLauncher. ИИ нарисует оформление поверх настроек выше, окно сразу его покажет', 'Describe the AppleLauncher you want. The AI draws a design on top of the settings above and the window shows it right away')}</p>
            </div>
          </div>
          <textarea value={wish} onChange={(e) => setWish(e.target.value)} maxLength={500} rows={3} aria-label={L('Какой дизайн хотите', 'The design you want')}
            placeholder={L('Например: как Энд, тёмно-фиолетовый с звёздами, светящаяся кнопка «Играть», стеклянные карточки', 'For example: End style, dark purple with stars, a glowing Play button, glass cards')}
            className="w-full resize-none rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] outline-none focus:border-accent" />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={busy || wish.trim().length < 3} onClick={() => void aiDesign()}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} {busy ? L('ИИ рисует…', 'The AI is drawing…') : t.css ? L('Сделать заново', 'Make another') : L('Сделать с ИИ', 'Make with AI')}
            </Button>
            {t.css && !busy && <Button variant="ghost" onClick={() => set({ css: undefined })}>{L('Снять', 'Take off')}</Button>}
            <button type="button" onClick={() => setManual((o) => !o)} aria-expanded={manual} className="ml-auto text-[12px] text-muted hover:text-fg">{L('Через свой ИИ (ChatGPT и др.)', 'With your own AI (ChatGPT etc.)')}</button>
          </div>
          {manual && (
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => void copyPrompt()}><Copy size={13} /> {L('Скопировать промпт', 'Copy prompt')}</Button>
                <span className="text-[12px] text-muted">{L('Вставьте его в ChatGPT, Gemini, Claude, DeepSeek…, а ответ сюда:', 'Paste it into ChatGPT, Gemini, Claude, DeepSeek…, and the answer here:')}</span>
              </div>
              <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={5} spellCheck={false} placeholder="```css ... ```" aria-label={L('Ответ ИИ', 'AI answer')}
                className="selectable w-full resize-y rounded-[10px] border border-line bg-surface px-3 py-2 font-mono text-[12px] outline-none focus:border-accent" />
              <Button size="sm" className="self-start" onClick={tryAnswer}><Wand2 size={13} /> {L('Примерить', 'Try it on')}</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
