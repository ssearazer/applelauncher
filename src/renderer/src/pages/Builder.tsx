// The launcher builder: eight short steps, one decision each, and a "Build" button at the end.
// Made for someone who has never programmed: every choice has a sensible default and plain words.
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Boxes, Check, ChevronDown, Code, Globe, CircleUserRound, Copy, ExternalLink, FolderOpen, Hammer, ImagePlus, Layers, Link2, MessagesSquare, Play, Plus, Save, Server, ServerCog, Sparkles, Trash2, Upload, Users, Wand2, X } from 'lucide-react'
import { BRAND_TEMPLATES, LINK_KINDS, MAX_LINKS, MAX_MODES, MAX_REQUIRED, modrinthProject, type BrandLink, type BrandMode, BRAND_ACCENTS, BRAND_FEATURES, NATIVE_FEATURES, isNative, type BrandBase, LOOK_CORNERS, LOOK_FONTS, LOOK_HOMES, LOOK_INTROS, LOOK_NAV, LOOK_PRESETS, brandId, type Look, brandProblems, defaultBrand, designPrompt, modrinthId, normalizeBrand, safeCss, type Brand, type BrandFeature } from '../../../shared/brand'
import { applyLook, letterIcon, previewLook } from '../brand'
import { BrandIntroArt, introTimes } from '../components/Intro'
import { CatalogDialog, PublishCard } from '../components/LauncherHub'
import { api, useApp } from '../state'
import { Button, Input, PageHeader, Progress, Segmented, Toggle, cx } from '../ui'
import { StyleEditor } from '../components/StyleEditor'

const STEPS = ['name', 'base', 'features', 'login', 'server', 'extras', 'design', 'build'] as const
type Step = (typeof STEPS)[number]
const DRAFT = 'al-builder-draft'

const FEATURE_ICON: Record<BrandFeature, typeof Boxes> = {
  packs: Layers, mods: Boxes, servers: Server, hosting: ServerCog, friends: Users, profile: CircleUserRound, forum: MessagesSquare, cosmetics: Sparkles
}

export function Builder() {
  const { settings, attempt, toast, jobs } = useApp()
  const en = settings.language === 'en'
  const L = (ru: string, eng: string) => (en ? eng : ru)

  // the draft survives closing the launcher: nobody should lose half an hour of choices
  const [brand, setBrand] = useState<Brand>(() => {
    try {
      return normalizeBrand(JSON.parse(localStorage.getItem(DRAFT) ?? 'null')?.brand ?? defaultBrand())
    } catch {
      return defaultBrand()
    }
  })
  const [icon, setIcon] = useState<string | undefined>(() => {
    try {
      return JSON.parse(localStorage.getItem(DRAFT) ?? 'null')?.icon
    } catch {
      return undefined
    }
  })
  const [step, setStep] = useState<Step>('name')
  const [can, setCan] = useState<{ ok: boolean; reason?: string }>()
  const [result, setResult] = useState<{ dir: string; exe: string; zip: string; source?: string }>()
  const [out, setOut] = useState<{ path: string; custom: boolean }>()
  useEffect(() => void api.builder.outDir().then(setOut, () => undefined), [])
  const [canUninstall, setCanUninstall] = useState(false)
  useEffect(() => void api.builder.canUninstall().then(setCanUninstall, () => undefined), [])
  const [building, setBuilding] = useState(false)
  const [catalog, setCatalog] = useState(false)
  // design through an AI
  const [fine, setFine] = useState(false)
  const [designMode, setDesignMode] = useState<'simple' | 'ai'>(brand.css ? 'ai' : 'simple')
  const [wish, setWish] = useState('')
  const [answer, setAnswer] = useState(brand.css)
  // the window itself shows the launcher being made: menu, corners, font, colour, picture
  const [live, setLive] = useState(true)
  // the start animation being watched (a key, so pressing again replays it)
  const [watching, setWatching] = useState(0)

  useEffect(() => void api.builder.can().then(setCan, () => undefined), [])
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT, JSON.stringify({ brand, icon }))
    } catch {
      // a big background picture may not fit: the draft then keeps everything but the picture
      localStorage.setItem(DRAFT, JSON.stringify({ brand: { ...brand, background: undefined }, icon }))
    }
  }, [brand, icon])
  // the window turns into the launcher from the Design step on, not while it is still being named
  const showing = live && (step === 'design' || step === 'build')
  useEffect(() => {
    if (!showing) {
      previewLook(undefined)
      applyLook()
      return
    }
    previewLook(brand.look)
    applyLook({ accent: brand.accent, css: designMode === 'ai' ? brand.css : '', background: brand.background, theme: brand.theme, style: isNative(brand) ? undefined : brand.style })
  }, [showing, brand.look, brand.accent, brand.css, brand.background, brand.theme, brand.style, brand.base, designMode])
  // AppleLauncher gets its own look back when the builder closes
  useEffect(() => () => {
    previewLook(undefined)
    applyLook()
  }, [])

  const set = (patch: Partial<Brand>) => {
    setResult(undefined)
    // plain merge while typing (spaces stay where they are); everything is checked again when building
    setBrand((b) => ({ ...b, ...patch, ...(patch.name !== undefined ? { id: brandId(patch.name) } : {}) }))
  }
  /** another base: what it cannot do is switched off right away, so the next steps only show what works */
  const setBase = (base: BrandBase) => {
    const native = base !== 'electron'
    const pack = brand.pack
    set({
      base,
      ...(native ? { features: brand.features.filter((f) => NATIVE_FEATURES.includes(f)) } : {}),
      ...(native && pack ? { pack: { minecraft: pack.minecraft, loader: pack.loader === 'forge' || pack.loader === 'neoforge' ? 'vanilla' : pack.loader } } : {})
    })
  }
  const [template, setTemplate] = useState<string>()
  const applyTemplate = (id: (typeof BRAND_TEMPLATES)[number]['id']) => {
    const t = BRAND_TEMPLATES.find((x) => x.id === id)!
    const p = LOOK_PRESETS.find((x) => x.id === t.preset)!
    const patch = JSON.parse(JSON.stringify(t.patch)) as Partial<Brand>
    if (patch.server) patch.server = { name: brand.name || L('Сервер', 'Server'), address: brand.server?.address ?? '' }
    set({ base: 'electron', ...patch, look: { ...p.look }, accent: p.accent, theme: p.theme as Brand['theme'] })
    setTemplate(id)
  }
  /** a launcher opened from the site (own or co-authored): its settings become the draft */
  const openSource = (p: { brand: Brand; icon?: string }) => {
    setBrand(p.brand)
    setIcon(p.icon)
    setAnswer(p.brand.css)
    setDesignMode(p.brand.css ? 'ai' : 'simple')
    setResult(undefined)
    setStep('name')
  }
  const problems = useMemo(() => brandProblems(brand), [brand])
  // no picture chosen: the launcher still gets an icon of its own, never AppleLauncher's
  const shownIcon = useMemo(() => icon ?? letterIcon(brand.name || '?', brand.accent), [icon, brand.name, brand.accent])
  const index = STEPS.indexOf(step)
  const job = jobs.builder

  const build = async () => {
    setBuilding(true)
    const r = await attempt(() => api.builder.build(brand, shownIcon))
    setBuilding(false)
    if (r) setResult(r)
  }

  const copyPrompt = async () => {
    if (!(await attempt(async () => (await navigator.clipboard.writeText(designPrompt(brand, wish)), true)))) return
    toast(L('Промпт скопирован. Вставь его в любой ИИ', 'Prompt copied. Paste it into any AI'))
  }
  const tryDesign = () => {
    const css = safeCss(answer)
    if (!css) return toast(L('Вставь сюда ответ ИИ: блок с CSS', 'Paste the AI answer here: the CSS block'))
    set({ css })
    setLive(true)
    toast(L('Дизайн надет на это окно. Загляни в другие разделы', 'The design is on this window now. Look around'))
  }


  const titles: Record<Step, string> = {
    name: L('Название', 'Name'), base: L('Основа', 'Base'), features: L('Функции', 'Features'), login: L('Вход', 'Sign-in'),
    server: L('Сервер и сборка', 'Server & pack'), extras: L('Главная и режимы', 'Home & modes'), design: L('Дизайн', 'Design'), build: L('Собрать', 'Build')
  }

  return (
    <div>
      <PageHeader title={L('Конструктор лаунчера', 'Launcher builder')} subtitle={L('Свой лаунчер за 5 минут. Без программирования', 'Your own launcher in 5 minutes. No coding')}>
        <Button size="sm" variant="ghost" onClick={() => setCatalog(true)}><Globe size={14} /> {L('Лаунчеры игроков', 'Player launchers')}</Button>
        <Button size="sm" variant="ghost" onClick={async () => { const p = await attempt(() => api.builder.load()); if (p) { setBrand(p.brand); setIcon(p.icon); setAnswer(p.brand.css); setDesignMode(p.brand.css ? 'ai' : 'simple'); toast(L('Проект открыт', 'Project opened')) } }}>
          <Upload size={14} /> {L('Открыть проект', 'Open project')}
        </Button>
        <Button size="sm" variant="ghost" onClick={async () => { if (await attempt(() => api.builder.save(brand, icon))) toast(L('Проект сохранён', 'Project saved')) }}>
          <Save size={14} /> {L('Сохранить', 'Save')}
        </Button>
      </PageHeader>

      <div className="flex gap-8">
        {/* steps */}
        <nav aria-label={L('Шаги', 'Steps')} className="flex w-[190px] shrink-0 flex-col gap-1">
          {STEPS.map((s, i) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s)}
              aria-current={s === step ? 'step' : undefined}
              className={cx('flex items-center gap-3 rounded-[10px] px-3 py-2 text-left text-[13px] transition-colors', s === step ? 'bg-hover font-medium text-fg' : 'text-muted hover:bg-hover hover:text-fg')}
            >
              <span className={cx('grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold', i < index ? 'bg-accent text-accent-fg' : s === step ? 'border-2 border-accent text-fg' : 'border border-line')}>
                {i < index ? <Check size={13} /> : i + 1}
              </span>
              {titles[s]}
            </button>
          ))}
        </nav>

        {/* the step */}
        <section className="min-w-0 flex-1">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }} className="flex max-w-[620px] flex-col gap-5">
              <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{titles[step]}</h2>

              {step === 'name' && (
                <>
                  <Field label={L('С чего начать?', 'Where to start?')} hint={L('Шаблон сразу выберет функции и дизайн. Всё можно поменять дальше.', 'A template picks features and a look. You can change everything later.')}>
                    <div className="grid grid-cols-3 gap-2">
                      {BRAND_TEMPLATES.map((t) => (
                        <Choice key={t.id} active={template === t.id} onClick={() => applyTemplate(t.id)} title={L(...TEMPLATE_TEXT[t.id].slice(0, 2) as [string, string])}
                          text={L(...TEMPLATE_TEXT[t.id].slice(2) as [string, string])} badge={template === t.id ? L('Выбрано', 'Selected') : L('Шаблон', 'Template')} />
                      ))}
                    </div>
                  </Field>
                  <Field label={L('Как назовёшь лаунчер?', 'What is your launcher called?')} hint={L('Это имя будет на ярлыке, в заголовке окна и в боковой панели', 'Shown on the shortcut, the window title and the sidebar')}>
                    <Input value={brand.name} onChange={(e) => set({ name: e.target.value })} maxLength={40} placeholder={L('Например: SkyCraft', 'For example: SkyCraft')} autoFocus />
                  </Field>
                  <Field label={L('Иконка', 'Icon')} hint={icon ? L('Квадратная картинка PNG или JPG. Лучше 256×256 и больше', 'A square PNG or JPG, 256×256 or larger') : L('Пока это буква названия на главном цвете. Можно выбрать свою картинку: квадратную, PNG или JPG', 'For now, the first letter on your main colour. You can choose your own square PNG or JPG')}>
                    <div className="flex items-center gap-4">
                      <div className="grid size-16 place-items-center overflow-hidden rounded-[14px] border border-line bg-card">
                        <img src={shownIcon} alt="" className="size-full object-cover" />
                      </div>
                      <Button onClick={async () => { const i = await attempt(() => api.builder.pickIcon()); if (i) { setIcon(i); setResult(undefined) } }}>{L('Выбрать картинку', 'Choose picture')}</Button>
                      {icon && <Button variant="ghost" onClick={() => setIcon(undefined)}>{L('Убрать', 'Remove')}</Button>}
                    </div>
                  </Field>
                  <Field label={L('Приветствие на главной (необязательно)', 'Welcome text on Home (optional)')}>
                    <Input value={brand.welcome} onChange={(e) => set({ welcome: e.target.value })} maxLength={200} placeholder={L('Добро пожаловать на наш сервер!', 'Welcome to our server!')} />
                  </Field>
                </>
              )}

              {step === 'base' && (
                <>
                  <p className="text-[13px] text-muted">{L('Основа — то, на чём работает лаунчер внутри. Ничего устанавливать не нужно: всё уже есть в AppleLauncher.', 'The base is what runs the launcher inside. Nothing to install: AppleLauncher already has it.')}</p>
                  <div className="grid grid-cols-2 gap-3">
                    {BASES.map((x) => (
                      <Choice key={x.id} active={brand.base === x.id} onClick={() => setBase(x.id)} title={x.title}
                        text={L(x.ru, x.en)} badge={brand.base === x.id ? L('Выбрано', 'Selected') : x.size} />
                    ))}
                  </div>
                  {isNative(brand) && (
                    <p className="rounded-[12px] border border-line p-3 text-[12px] text-muted">
                      {L('Лаунчер на ' + BASES.find((x) => x.id === brand.base)!.title + ' умеет: вход по нику и через Microsoft, сборки (без модов, Fabric, Quilt), серверы и весь дизайн. Друзья, форум, каталог модов и хостинг есть только в Electron. Рядом с программой будет папка source — исходный код, его можно менять.',
                        'A ' + BASES.find((x) => x.id === brand.base)!.title + ' launcher has: nickname and Microsoft sign-in, profiles (vanilla, Fabric, Quilt), servers and the whole design. Friends, forum, mod catalog and hosting are Electron-only. Next to the program is a source folder with the code you can change.')}
                    </p>
                  )}
                </>
              )}

              {step === 'features' && (
                <>
                  <p className="text-[13px] text-muted">{L('Включи то, что нужно твоим игрокам. Главная и настройки есть всегда.', 'Turn on what your players need. Home and Settings are always there.')}</p>
                  <div className="grid grid-cols-2 gap-3">
                    {BRAND_FEATURES.filter((f) => !isNative(brand) || NATIVE_FEATURES.includes(f)).map((f) => {
                      const Icon = FEATURE_ICON[f]
                      const on = brand.features.includes(f)
                      return (
                        <button key={f} type="button" aria-pressed={on} onClick={() => set({ features: on ? brand.features.filter((x) => x !== f) : [...brand.features, f] })}
                          className={cx('flex items-start gap-3 rounded-[14px] border p-3.5 text-left transition-colors', on ? 'border-accent/60 bg-hover' : 'border-line hover:bg-hover')}>
                          <Icon size={18} className={on ? 'text-fg' : 'text-muted'} />
                          <span className="flex-1">
                            <span className="block text-[13px] font-medium">{FEATURE_TEXT[f][en ? 1 : 0]}</span>
                            <span className="block text-[12px] text-muted">{FEATURE_TEXT[f][en ? 3 : 2]}</span>
                          </span>
                          <span className={cx('grid size-5 place-items-center rounded-full border', on ? 'border-accent bg-accent text-accent-fg' : 'border-line')}>{on && <Check size={12} />}</span>
                        </button>
                      )
                    })}
                  </div>
                </>
              )}

              {step === 'login' && (
                <>
                  <div className="flex flex-col gap-2">
                    <Radio on={brand.auth === 'offline'} onClick={() => set({ auth: 'offline' })} title={L('Без Microsoft — проще всего', 'No Microsoft — simplest')} text={L('Игроки вводят только ник. Работает сразу, но на лицензионные серверы так не зайти', 'Players just type a nickname. Works right away, but not on licensed servers')} />
                    <Radio on={brand.auth === 'both'} onClick={() => set({ auth: 'both' })} title={L('Оба способа — игрок выбирает', 'Both — players choose')} text={L('Можно войти по нику или своим аккаунтом Microsoft', 'Nickname or a Microsoft account')} />
                    <Radio on={brand.auth === 'microsoft'} onClick={() => set({ auth: 'microsoft' })} title={L('Только Microsoft (лицензия)', 'Microsoft only (licensed)')} text={L('Только купленный Minecraft. Для лицензионных серверов', 'Only bought Minecraft. For licensed servers')} />
                  </div>
                  {brand.auth !== 'offline' && (
                    <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-card p-4">
                      <div className="text-[13px] font-medium">{L('Для входа через Microsoft нужен свой ключ (Client ID)', 'Microsoft sign-in needs your own key (Client ID)')}</div>
                      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13px] text-muted">
                        <li>{L('Открой портал Azure и войди своим аккаунтом Microsoft (бесплатно)', 'Open the Azure portal and sign in with your Microsoft account (free)')}</li>
                        <li>{L('«Регистрация приложений» → «Новая регистрация». Имя — как у лаунчера. Тип: «Личные учётные записи Microsoft»', '"App registrations" → "New registration". Name it like your launcher. Type: "Personal Microsoft accounts"')}</li>
                        <li>{L('«Проверка подлинности» → «Мобильные и классические приложения» → включи «Разрешить общедоступные клиентские потоки»', '"Authentication" → "Mobile and desktop" → turn on "Allow public client flows"')}</li>
                        <li>{L('Скопируй «Идентификатор приложения (клиента)» и вставь ниже', 'Copy the "Application (client) ID" and paste it below')}</li>
                        <li>{L('Отправь заявку Mojang на доступ к Minecraft. Одобрение может занять несколько дней', 'Send Mojang the Minecraft access form. Approval can take a few days')}</li>
                      </ol>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => attempt(() => api.app.openExternal('https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade'))}><ExternalLink size={13} /> {L('Портал Azure', 'Azure portal')}</Button>
                        <Button size="sm" onClick={() => attempt(() => api.app.openExternal('https://aka.ms/mce-reviewappid'))}><ExternalLink size={13} /> {L('Заявка Mojang', 'Mojang form')}</Button>
                      </div>
                      <Input value={brand.msClientId} onChange={(e) => set({ msClientId: e.target.value.trim() })} placeholder="00000000-0000-0000-0000-000000000000" aria-label="Client ID" />
                      <p className="text-[12px] text-muted">{L('Пока заявку не одобрили, можно собрать лаунчер «Без Microsoft», а потом пересобрать с ключом. Игроки ничего не потеряют.', 'Until approved, build it "No Microsoft" and rebuild with the key later. Players lose nothing.')}</p>
                    </div>
                  )}
                </>
              )}

              {step === 'server' && <ServerStep brand={brand} set={set} L={L} />}
              {step === 'extras' && <ExtrasStep brand={brand} set={set} L={L} />}

              {step === 'design' && (
                <>
                  <div className="flex items-center justify-between gap-4 rounded-[14px] border border-line px-4 py-3">
                    <span className="text-[13px] font-medium">{L('Показывать на этом окне', 'Show on this window')}
                      <span className="block text-[12px] font-normal text-muted">{L('Окно сразу перестраивается, как будет выглядеть твой лаунчер', 'This window rebuilds itself to look like your launcher')}</span>
                    </span>
                    <Toggle label={L('Показывать на этом окне', 'Show on this window')} checked={live} onChange={setLive} />
                  </div>
                  <Field label={L('Готовый стиль', 'Ready style')} hint={L('Нажми на любой — потом можно поменять каждую деталь ниже', 'Pick one, then change any detail below')}>
                    <div className="grid grid-cols-2 gap-3">
                      {LOOK_PRESETS.map((p) => {
                        const on = sameLook(brand.look, p.look) && brand.accent === p.accent
                        return (
                          <button key={p.id} type="button" aria-pressed={on} onClick={() => set({ look: { ...p.look }, accent: p.accent, theme: p.theme })}
                            className={cx('flex flex-col gap-2 rounded-[14px] border p-2.5 text-left transition-colors', on ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>
                            <Mock look={p.look} accent={p.accent} light={p.theme === 'light'} />
                            <span className="px-1 text-[13px] font-medium">{PRESET_TEXT[p.id][en ? 1 : 0]}</span>
                            <span className="-mt-1.5 px-1 text-[12px] text-muted">{PRESET_TEXT[p.id][en ? 3 : 2]}</span>
                          </button>
                        )
                      })}
                    </div>
                  </Field>
                  <Field label={L('Где меню', 'Menu position')}>
                    <div className="grid grid-cols-4 gap-2">
                      {LOOK_NAV.map((n) => (
                        <Variant key={n} on={brand.look.nav === n} onClick={() => set({ look: { ...brand.look, nav: n } })} label={NAV_TEXT[n][en ? 1 : 0]}>
                          <Mock look={{ ...brand.look, nav: n }} accent={brand.accent} light={brand.theme === 'light'} />
                        </Variant>
                      ))}
                    </div>
                  </Field>
                  <Field label={L('Главный экран', 'Home screen')}>
                    <div className="grid grid-cols-2 gap-2">
                      {LOOK_HOMES.map((h) => (
                        <Variant key={h} on={brand.look.home === h} onClick={() => set({ look: { ...brand.look, home: h } })} label={h === 'focus' ? L('Одна большая кнопка «Играть»', 'One big Play button') : L('Всё сразу: сборки, новости, друзья', 'Everything: packs, news, friends')}>
                          <Mock look={{ ...brand.look, home: h }} accent={brand.accent} light={brand.theme === 'light'} />
                        </Variant>
                      ))}
                    </div>
                  </Field>
                  <Field label={L('Анимация при запуске', 'Start animation')} hint={L('С названием и иконкой твоего лаунчера', 'With your launcher\'s name and icon')}>
                    <div className="grid grid-cols-5 gap-2">
                      {LOOK_INTROS.map((k) => (
                        <Variant key={k} on={brand.look.intro === k} onClick={() => { set({ look: { ...brand.look, intro: k } }); if (k !== 'none') setWatching((w) => w + 1) }} label={INTRO_TEXT[k][en ? 1 : 0]}>
                          <span className="grid h-[52px] place-items-center text-[22px]">{INTRO_TEXT[k][2]}</span>
                        </Variant>
                      ))}
                    </div>
                    {brand.look.intro !== 'none' && (
                      <Button size="sm" className="self-start" onClick={() => setWatching((w) => w + 1)}><Play size={13} /> {L('Посмотреть', 'Watch')}</Button>
                    )}
                  </Field>
                  <Field label={L('Скругления', 'Corners')}>
                    <div className="grid grid-cols-4 gap-2">
                      {LOOK_CORNERS.map((c) => (
                        <Variant key={c} on={brand.look.corners === c} onClick={() => set({ look: { ...brand.look, corners: c } })} label={CORNER_TEXT[c][en ? 1 : 0]}>
                          <span className="grid h-[52px] place-items-center"><span className="block h-8 w-14 border-2" style={{ borderColor: brand.accent, borderRadius: { square: 0, sharp: 4, soft: 10, round: 18 }[c] }} /></span>
                        </Variant>
                      ))}
                    </div>
                  </Field>
                  <Field label={L('Шрифт', 'Font')}>
                    <div className="grid grid-cols-4 gap-2">
                      {LOOK_FONTS.map((f) => (
                        <Variant key={f} on={brand.look.font === f} onClick={() => set({ look: { ...brand.look, font: f } })} label={FONT_TEXT[f][en ? 1 : 0]}>
                          <span className="grid h-[52px] place-items-center text-[26px] font-semibold" style={{ fontFamily: FONT_STACK[f] }}>Аа</span>
                        </Variant>
                      ))}
                    </div>
                  </Field>
                  <Field label={L('Размер интерфейса', 'Interface size')}>
                    <Segmented label={L('Размер интерфейса', 'Interface size')} value={brand.look.density} onChange={(v) => set({ look: { ...brand.look, density: v } })} options={[{ value: 'compact', label: L('Компактный', 'Compact') }, { value: 'normal', label: L('Обычный', 'Normal') }, { value: 'large', label: L('Крупный', 'Large') }]} />
                  </Field>
                  <Field label={L('Главный цвет', 'Main colour')}>
                    <div className="flex flex-wrap items-center gap-2">
                      {BRAND_ACCENTS.map((c) => (
                        <button key={c} type="button" aria-label={c} aria-pressed={brand.accent === c} onClick={() => set({ accent: c })}
                          className={cx('size-8 rounded-full border-2 transition-transform active:scale-90', brand.accent === c ? 'border-fg' : 'border-transparent')} style={{ background: c }} />
                      ))}
                      <label className="relative size-8 cursor-pointer overflow-hidden rounded-full border border-line" title={L('Свой цвет', 'Custom colour')}>
                        <input type="color" value={brand.accent} onChange={(e) => set({ accent: e.target.value })} className="absolute -inset-2 size-12 cursor-pointer opacity-0" />
                        <span className="grid size-full place-items-center text-[14px] text-muted">+</span>
                      </label>
                    </div>
                  </Field>
                  <Field label={L('Тема', 'Theme')}>
                    <Segmented label={L('Тема', 'Theme')} value={brand.theme} onChange={(v) => set({ theme: v })} options={[{ value: 'dark', label: L('Тёмная', 'Dark') }, { value: 'light', label: L('Светлая', 'Light') }]} />
                  </Field>
                  <Field label={L('Фоновая картинка (необязательно)', 'Background picture (optional)')} hint={L('Например, скриншот твоего сервера. Её немного затемнит, чтобы текст читался', 'For example a screenshot of your server. It is dimmed so text stays readable')}>
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-24 overflow-hidden rounded-[10px] border border-line bg-card">{brand.background && <img src={brand.background} alt="" className="size-full object-cover" />}</div>
                      <Button onClick={async () => { const b = await attempt(() => api.builder.pickBackground()); if (b) set({ background: b }) }}><ImagePlus size={14} /> {L('Выбрать картинку', 'Choose picture')}</Button>
                      {brand.background && <Button variant="ghost" onClick={() => set({ background: undefined })}>{L('Убрать', 'Remove')}</Button>}
                    </div>
                  </Field>
                  {!isNative(brand) && (
                    <div className="rounded-[14px] border border-line">
                      <button type="button" onClick={() => setFine((o) => !o)} aria-expanded={fine} className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left">
                        <span className="text-[13px] font-medium">{L('Детальная настройка', 'Fine-tuning')}{brand.style && <span className="ml-2 rounded-full bg-accent px-1.5 py-px text-[10.5px] text-accent-fg">{Object.keys(brand.style).length}</span>}
                          <span className="block text-[12px] font-normal text-muted">{L('Цвета, фон, шрифты, кнопки, «Играть», карточки, поля, меню, окна, анимации — почти каждый элемент', 'Colours, background, fonts, buttons, Play, cards, fields, menu, dialogs, motion: nearly every element')}</span>
                        </span>
                        <ChevronDown size={16} className={cx('shrink-0 text-muted transition-transform', fine && 'rotate-180')} />
                      </button>
                      {fine && <div className="border-t border-line p-3"><StyleEditor value={brand.style ?? {}} en={en} onChange={(st) => set({ style: Object.keys(st).length ? st : undefined })} /></div>}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-4 rounded-[14px] border border-line px-4 py-3">
                    <span className="text-[13px] font-medium">{L('Свой дизайн через ИИ', 'Your own design with AI')}
                      <span className="block text-[12px] font-normal text-muted">{L('Для тех, кто хочет совсем своё: ИИ напишет оформление по твоему описанию', 'For a fully custom look: an AI writes it from your description')}</span>
                    </span>
                    <Toggle label={L('Свой дизайн через ИИ', 'Your own design with AI')} checked={designMode === 'ai'} onChange={(on) => { setDesignMode(on ? 'ai' : 'simple'); if (!on) set({ css: '' }) }} />
                  </div>
                  {designMode === 'ai' && (
                    <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-card p-4">
                      <Field label={L('1. Опиши, какой дизайн хочешь', '1. Describe the design you want')}>
                        <textarea value={wish} onChange={(e) => setWish(e.target.value)} maxLength={500} rows={2} placeholder={L('Например: в стиле Незера, красно-оранжевый, с мягким свечением кнопок', 'For example: Nether style, red and orange, glowing buttons')} className="w-full resize-none rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] outline-none focus:border-accent" />
                      </Field>
                      <div>
                        <div className="mb-1.5 text-[13px] font-medium">{L('2. Скопируй промпт и вставь в любой ИИ', '2. Copy the prompt into any AI')}</div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button size="sm" variant="primary" onClick={() => void copyPrompt()}><Copy size={13} /> {L('Скопировать промпт', 'Copy prompt')}</Button>
                          <span className="text-[12px] text-muted">ChatGPT, Gemini, Claude, DeepSeek…</span>
                        </div>
                      </div>
                      <Field label={L('3. Вставь сюда ответ ИИ', '3. Paste the AI answer here')} hint={L('Можно целиком, с текстом вокруг: лишнее уберётся само. Код, который может навредить, не загрузится', 'The whole answer is fine: extra text is dropped. Anything unsafe will not load')}>
                        <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={6} spellCheck={false} placeholder="```css ... ```" className="selectable w-full resize-y rounded-[10px] border border-line bg-surface px-3 py-2 font-mono text-[12px] outline-none focus:border-accent" />
                      </Field>
                      <div className="flex gap-2">
                        <Button onClick={tryDesign}><Wand2 size={14} /> {L('Примерить', 'Try it on')}</Button>
                        {brand.css && <Button variant="ghost" onClick={() => { set({ css: '' }); setAnswer('') }}>{L('Снять', 'Take off')}</Button>}
                      </div>
                    </div>
                  )}
                </>
              )}

              {step === 'build' && (
                <>
                  <div className="flex items-center gap-4 rounded-[16px] border border-line bg-card p-4">
                    <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[13px]" style={{ background: brand.accent }}>
                      <img src={shownIcon} alt="" className="size-full object-cover" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[16px] font-semibold">{brand.name || L('Без названия', 'Untitled')}</div>
                      <div className="text-[12px] text-muted">
                        {BASES.find((x) => x.id === brand.base)?.title} · {brand.features.length} {L('функций', 'features')} · {brand.auth === 'offline' ? L('вход по нику', 'nickname sign-in') : brand.auth === 'both' ? L('ник или Microsoft', 'nickname or Microsoft') : 'Microsoft'}
                        {brand.server ? ` · ${brand.server.address}` : ''}
                        {brand.pack ? ` · Minecraft ${brand.pack.minecraft}` : ''}
                      </div>
                    </div>
                  </div>
                  {problems.length > 0 && (
                    <ul className="flex flex-col gap-1.5 rounded-[14px] border border-[#ff9f0a]/50 p-3.5 text-[13px]" role="alert">
                      {problems.map((p) => <li key={p}>⚠️ {p}</li>)}
                    </ul>
                  )}
                  {can && !can.ok && <p className="text-[13px] text-muted">{can.reason}</p>}
                  {!result && out && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-line px-4 py-3">
                      <FolderOpen size={16} className="shrink-0 text-muted" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium">{L('Куда собрать', 'Build into')} <span className="font-normal text-muted">· {out.custom ? L('твоя папка', 'your folder') : L('папка по умолчанию', 'default folder')}</span></div>
                        <div className="selectable truncate font-mono text-[11.5px] text-muted" title={out.path}>{out.path}</div>
                        <div className="text-[11.5px] text-muted">{L('Сюда лягут папка лаунчера и zip-архив для друзей', 'The launcher folder and the zip for friends go here')}</div>
                      </div>
                      <Button size="sm" disabled={building} onClick={async () => { const r = await attempt(() => api.builder.pickOut()); if (r) setOut(r) }}>{L('Изменить', 'Change')}</Button>
                      {out.custom && <Button size="sm" variant="ghost" disabled={building} onClick={async () => { const r = await attempt(() => api.builder.resetOut()); if (r) setOut(r) }}>{L('По умолчанию', 'Default')}</Button>}
                    </div>
                  )}
                  {!result && (
                    <Button variant="primary" className="h-11 text-[14px]" disabled={building || problems.length > 0 || !can?.ok} onClick={() => void build()}>
                      <Hammer size={16} /> {building ? L('Собираю…', 'Building…') : L('Собрать лаунчер', 'Build launcher')}
                    </Button>
                  )}
                  {building && job && (
                    <div className="flex flex-col gap-1.5">
                      <Progress value={job.progress} />
                      <span className="text-[12px] text-muted">{job.title}</span>
                    </div>
                  )}
                  {result && (
                    <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col gap-3 rounded-[16px] border border-accent/50 p-4">
                      <div className="text-[15px] font-semibold">🎉 {L('Готово! Лаунчер собран', 'Done! Your launcher is built')}</div>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="primary" onClick={() => attempt(() => api.builder.run(result.exe))}><Play size={14} /> {L('Запустить', 'Run')}</Button>
                        <Button onClick={() => attempt(() => api.builder.show(result.exe))}><FolderOpen size={14} /> {L('Показать папку', 'Show folder')}</Button>
                        <Button onClick={() => attempt(() => api.builder.show(result.zip))}><FolderOpen size={14} /> {L('Показать zip', 'Show zip')}</Button>
                        {result.source ? (
                          <Button onClick={() => attempt(() => api.builder.openFolder(result.source!))}><Code size={14} /> {L('Открыть исходный код', 'Open source code')}</Button>
                        ) : (
                          <Button onClick={() => attempt(() => api.app.openExternal('https://github.com/ssearazer/applelauncher'))} title={L('Electron-лаунчер — это AppleLauncher с твоими настройками; его код открыт на GitHub', 'An Electron launcher is AppleLauncher with your settings; its code is open on GitHub')}><Code size={14} /> {L('Открыть исходный код', 'Open source code')}</Button>
                        )}
                      </div>
                      <p className="selectable truncate text-[11.5px] text-muted" title={result.dir}>{L('Папка: ', 'Folder: ')}<span className="font-mono">{result.dir}</span></p>
                      {!result.source && (
                        <p className="text-[12px] text-muted">
                          {L('Твои настройки лаунчера лежат в ', 'Your launcher settings are in ')}
                          <button type="button" className="font-mono text-fg underline-offset-2 hover:underline" onClick={() => attempt(() => api.builder.show(result.dir + '\\resources\\brand.json'))}>resources\brand.json</button>
                          {L(' — их можно править и без конструктора.', ' and can be edited without the builder too.')}
                        </p>
                      )}
                      <p className="text-[12px] text-muted">
                        {L('Чтобы отправить другу, отправь ему zip-файл. Он распаковывает его и запускает ', 'To share it, send the zip. Your friend unpacks it and runs ')}
                        <b className="text-fg">{result.exe.split('\\').pop()}</b>.
                        {L(' Поменял что-то? Просто собери ещё раз.', ' Changed something? Just build again.')}
                      </p>
                      <Button variant="ghost" size="sm" className="self-start" onClick={() => setResult(undefined)}>{L('Собрать заново', 'Build again')}</Button>
                      {canUninstall && (
                        <div className="flex flex-wrap items-center gap-3 rounded-[12px] bg-hover px-3 py-2.5">
                          <p className="min-w-[220px] flex-1 text-[12px] text-muted">
                            {L('Ставил AppleLauncher только ради своего лаунчера? Его можно удалить: твой лаунчер — отдельная программа и продолжит работать.', 'Installed AppleLauncher only to make your own launcher? You can remove it: your launcher is a separate program and keeps working.')}
                          </p>
                          <Button size="sm" onClick={() => attempt(() => api.builder.uninstall())}><Trash2 size={13} /> {L('Удалить AppleLauncher…', 'Remove AppleLauncher…')}</Button>
                        </div>
                      )}
                    </motion.div>
                  )}
                  <PublishCard brand={brand} icon={shownIcon} zip={result?.zip} onOpen={openSource} />
                </>
              )}

              {/* back / next: one primary action per step */}
              {step !== 'build' && (
                <div className="mt-2 flex gap-2">
                  {index > 0 && <Button onClick={() => setStep(STEPS[index - 1])}>{L('Назад', 'Back')}</Button>}
                  <Button variant="primary" disabled={step === 'name' && brand.name.trim().length < 2} onClick={() => setStep(STEPS[index + 1])}>{L('Дальше', 'Next')}</Button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>
      <CatalogDialog open={catalog} onClose={() => setCatalog(false)} />
      {watching > 0 && brand.look.intro !== 'none' && (
        <IntroPreview key={watching} kind={brand.look.intro} name={brand.name || L('Мой лаунчер', 'My launcher')} icon={shownIcon} onDone={() => setWatching(0)} />
      )}
    </div>
  )
}

/** Plays a start animation over the window, as the made launcher will when it opens. A click closes it. */
function IntroPreview({ kind, name, icon, onDone }: { kind: Look['intro']; name: string; icon?: string; onDone: () => void }) {
  useEffect(() => {
    const end = setTimeout(onDone, introTimes(kind, name).end * 1000 + 300)
    return () => clearTimeout(end)
  }, [kind, name, onDone])
  return (
    <motion.div className="fixed inset-0 z-[100] flex items-center justify-center bg-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={onDone} role="presentation">
      <BrandIntroArt kind={kind} name={name} icon={icon} />
    </motion.div>
  )
}

const INTRO_TEXT: Record<Look['intro'], [string, string, string]> = {
  reveal: ['Плавная', 'Smooth', '✨'], zoom: ['Взрыв', 'Burst', '💥'], type: ['Печать', 'Typing', '⌨️'], blocks: ['Блоки', 'Blocks', '🧱'], none: ['Без анимации', 'None', '⏭️']
}

const FEATURE_TEXT: Record<BrandFeature, [string, string, string, string]> = {
  packs: ['Сборки и версии', 'Packs & versions', 'Свои профили игры с любой версией', 'Game profiles with any version'],
  mods: ['Моды', 'Mods', 'Каталог модов Modrinth и CurseForge', 'Modrinth and CurseForge catalog'],
  servers: ['Серверы', 'Servers', 'Список серверов с онлайном', 'Server list with player counts'],
  hosting: ['Свой сервер', 'Hosting', 'Запустить сервер на своём компьютере', 'Run a server on your computer'],
  friends: ['Друзья и чаты', 'Friends & chats', 'Друзья, сообщения, «зайти к другу»', 'Friends, messages, join a friend'],
  profile: ['Профиль', 'Profile', 'Свой профиль и чужие профили', 'Your profile and other players'],
  forum: ['Форум', 'Forum', 'Форум сообщества AppleLauncher', 'AppleLauncher community forum'],
  cosmetics: ['Косметика', 'Cosmetics', 'Плащи, рамки, цвет ника', 'Capes, frames, nickname colour']
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[13px] font-medium">{label}</div>
      {children}
      {hint && <div className="text-[12px] text-muted">{hint}</div>}
    </div>
  )
}

const BASES: { id: BrandBase; title: string; size: string; ru: string; en: string }[] = [
  { id: 'electron', title: 'Electron', size: '~100 МБ', ru: 'Все функции AppleLauncher: друзья, форум, моды, хостинг', en: 'Every AppleLauncher feature: friends, forum, mods, hosting' },
  { id: 'rust', title: 'Rust', size: '~3 МБ', ru: 'Лёгкий и быстрый. Сборки, серверы и твой дизайн', en: 'Light and fast. Profiles, servers and your design' },
  { id: 'python', title: 'Python', size: '~25 МБ', ru: 'Код на Python внутри — легко поменять, если учишь Python', en: 'Python code inside: easy to change if you are learning Python' },
  { id: 'cpp', title: 'C++', size: '~2 МБ', ru: 'Самый маленький. Код на C++ внутри', en: 'The smallest. C++ code inside' }
]

function Choice({ title, text, badge, active, disabled, onClick }: { title: string; text: string; badge: string; active?: boolean; disabled?: boolean; onClick?: () => void }) {
  return (
    <button type="button" aria-pressed={active} disabled={disabled} onClick={onClick} className={cx('flex flex-col gap-1 rounded-[14px] border p-3.5 text-left transition-colors', active ? 'border-accent/60 bg-hover' : 'border-line hover:bg-hover', disabled && 'opacity-55')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-semibold">{title}</span>
        <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-medium', active ? 'bg-accent text-accent-fg' : 'border border-line text-muted')}>{badge}</span>
      </div>
      <span className="text-[12px] text-muted">{text}</span>
    </button>
  )
}

function Radio({ on, onClick, title, text }: { on: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={cx('flex items-start gap-3 rounded-[14px] border p-3.5 text-left transition-colors', on ? 'border-accent/60 bg-hover' : 'border-line hover:bg-hover')}>
      <span className={cx('mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border-2', on ? 'border-accent' : 'border-line')}>{on && <span className="size-2 rounded-full bg-accent" />}</span>
      <span>
        <span className="block text-[13px] font-medium">{title}</span>
        <span className="block text-[12px] text-muted">{text}</span>
      </span>
    </button>
  )
}

function ServerStep({ brand, set, L }: { brand: Brand; set: (p: Partial<Brand>) => void; L: (ru: string, en: string) => string }) {
  const [versions, setVersions] = useState<string[]>([])
  useEffect(() => void api.versions.minecraft().then((l) => setVersions(l.filter((v) => v.type === 'release').map((v) => v.id)), () => undefined), [])
  const pack = brand.pack
  const [link, setLink] = useState(pack?.modrinth ? `https://modrinth.com/modpack/${pack.modrinth}` : '')
  return (
    <>
      <p className="text-[13px] text-muted">{L('Делаешь лаунчер для своего сервера? Тогда игроки нажмут одну кнопку — и сразу окажутся на нём, с нужной версией и модами. Если сервера нет, просто нажми «Дальше».', 'Making a launcher for your server? Then players press one button and land on it, with the right version and mods. No server? Just press Next.')}</p>
      <div className="flex flex-col gap-3 rounded-[14px] border border-line p-4">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium">{L('Свой сервер', 'Your server')}</span>
          <Toggle label={L('Свой сервер', 'Your server')} checked={!!brand.server} onChange={(on) => set({ server: on ? { name: brand.name || L('Сервер', 'Server'), address: '' } : undefined })} />
        </div>
        {brand.server && (
          <Input value={brand.server.address} onChange={(e) => set({ server: { name: brand.server!.name, address: e.target.value.trim() } })} placeholder="play.myserver.net" aria-label={L('Адрес сервера', 'Server address')} />
        )}
      </div>
      <div className="flex flex-col gap-3 rounded-[14px] border border-line p-4">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium">{L('Готовый профиль игры', 'Ready game profile')}</span>
          <Toggle label={L('Готовый профиль игры', 'Ready game profile')} checked={!!pack} onChange={(on) => set({ pack: on ? { minecraft: versions[0] ?? '1.21.1', loader: 'vanilla' } : undefined })} />
        </div>
        {pack && (
          <>
            <div className="flex gap-2">
              <select value={pack.minecraft} onChange={(e) => set({ pack: { ...pack, minecraft: e.target.value } })} aria-label={L('Версия Minecraft', 'Minecraft version')} className="h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]">
                {(versions.length ? versions : [pack.minecraft]).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
              <Segmented label={L('Загрузчик', 'Loader')} value={pack.loader} onChange={(v) => set({ pack: { ...pack, loader: v } })} options={(isNative(brand) ? (['vanilla', 'fabric', 'quilt'] as const) : (['vanilla', 'fabric', 'forge', 'neoforge'] as const)).map((l) => ({ value: l, label: l === 'vanilla' ? L('Без модов', 'Vanilla') : l[0].toUpperCase() + l.slice(1) }))} />
            </div>
            {!isNative(brand) && (
              <>
                <Input value={link} onChange={(e) => { setLink(e.target.value); set({ pack: { ...pack, modrinth: modrinthId(e.target.value) || undefined } }) }} placeholder={L('Ссылка на сборку с Modrinth (необязательно)', 'Modrinth modpack link (optional)')} aria-label="Modrinth" />
                <p className="text-[12px] text-muted">{L('Со ссылкой на сборку Modrinth лаунчер сам скачает её при первом запуске (версия возьмётся из сборки).', 'With a Modrinth modpack link the launcher downloads it on first start (the version comes from the pack).')}</p>
              </>
            )}
          </>
        )}
      </div>
    </>
  )
}

const TEMPLATE_TEXT: Record<(typeof BRAND_TEMPLATES)[number]['id'], [string, string, string, string]> = {
  server: ['Для сервера', 'For a server', 'Одна кнопка — и игрок на сервере', 'One button and the player is on the server'],
  modpack: ['Для сборки', 'For a modpack', 'Моды, версии и быстрый старт', 'Mods, versions and a quick start'],
  friends: ['Для друзей', 'For friends', 'Всё сразу: друзья, хостинг, косметика', 'Everything: friends, hosting, cosmetics']
}
const LINK_TEXT: Record<BrandLink['kind'], string> = { discord: 'Discord', telegram: 'Telegram', site: 'Сайт', donate: 'Донат', youtube: 'YouTube', vk: 'VK' }
const select = 'h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]'

/** Buttons on Home, several game modes, and mods every player must have. */
function ExtrasStep({ brand, set, L }: { brand: Brand; set: (p: Partial<Brand>) => void; L: (ru: string, en: string) => string }) {
  const links = brand.links ?? []
  const modes = brand.modes ?? []
  const req = brand.required ?? { mods: [] }
  const native = isNative(brand)
  const [mod, setMod] = useState('')
  const setLink = (i: number, p: Partial<BrandLink>) => set({ links: links.map((l, j) => (j === i ? { ...l, ...p } : l)) })
  const setMode = (i: number, p: Partial<BrandMode>) => set({ modes: modes.map((m, j) => (j === i ? { ...m, ...p } : m)) })
  const addMod = () => {
    const id = modrinthProject(mod)
    if (id && !req.mods.includes(id)) set({ required: { ...req, mods: [...req.mods, id].slice(0, MAX_REQUIRED) } })
    setMod('')
  }
  return (
    <>
      <div className="flex flex-col gap-3 rounded-[14px] border border-line p-4">
        <div className="flex items-center gap-2 text-[13px] font-medium"><Link2 size={14} /> {L('Кнопки на главной', 'Buttons on Home')}</div>
        <p className="-mt-1 text-[12px] text-muted">{L('Discord, Telegram, сайт или донат — игроки откроют их одним нажатием. Видны и на странице лаунчера на сайте.', 'Discord, Telegram, a site or donations: one click for players. Also shown on the launcher page on the site.')}</p>
        {links.map((l, i) => (
          <div key={i} className="flex gap-2">
            <select value={l.kind} onChange={(e) => setLink(i, { kind: e.target.value as BrandLink['kind'], label: l.label || LINK_TEXT[e.target.value as BrandLink['kind']] })} aria-label={L('Тип', 'Kind')} className={select}>
              {LINK_KINDS.map((k) => <option key={k} value={k}>{LINK_TEXT[k]}</option>)}
            </select>
            <Input value={l.label} onChange={(e) => setLink(i, { label: e.target.value.slice(0, 30) })} placeholder={L('Подпись', 'Label')} aria-label={L('Подпись', 'Label')} className="w-[140px]" />
            <Input value={l.url} onChange={(e) => setLink(i, { url: e.target.value.trim() })} placeholder="https://…" aria-label={L('Ссылка', 'Link')} className="flex-1" />
            <Button size="sm" variant="ghost" aria-label={L('Убрать', 'Remove')} onClick={() => set({ links: links.filter((_, j) => j !== i) })}><X size={14} /></Button>
          </div>
        ))}
        {links.some((l) => l.url && !/^https:\/\/\S+$/i.test(l.url)) && <p className="text-[12px] text-[#ff9f0a]">{L('Ссылка должна начинаться с https://', 'A link must start with https://')}</p>}
        {links.length < MAX_LINKS && (
          <Button size="sm" className="self-start" onClick={() => set({ links: [...links, { kind: 'discord', label: 'Discord', url: '' }] })}><Plus size={13} /> {L('Добавить кнопку', 'Add a button')}</Button>
        )}
      </div>

      {native ? (
        <p className="rounded-[12px] border border-line p-3 text-[12px] text-muted">{L('Режимы и обязательные моды есть только в лаунчере на Electron.', 'Modes and required mods are Electron-only.')}</p>
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-[14px] border border-line p-4">
            <div className="flex items-center gap-2 text-[13px] font-medium"><Layers size={14} /> {L('Режимы игры', 'Game modes')}</div>
            <p className="-mt-1 text-[12px] text-muted">{L('Несколько серверов или сборок в одном лаунчере: «Выживание», «Мини-игры», «Креатив». Игрок выбирает плитку на главной — и играет.', 'Several servers or packs in one launcher: Survival, Minigames, Creative. The player picks a tile on Home and plays.')}</p>
            {modes.map((m, i) => (
              <div key={m.id} className="flex flex-col gap-2 rounded-[12px] bg-hover p-3">
                <div className="flex gap-2">
                  <Input value={m.name} onChange={(e) => setMode(i, { name: e.target.value.slice(0, 30) })} placeholder={L('Название, например «Выживание»', 'Name, e.g. Survival')} aria-label={L('Название режима', 'Mode name')} className="flex-1" />
                  <Button size="sm" variant="ghost" aria-label={L('Убрать режим', 'Remove mode')} onClick={() => set({ modes: modes.filter((_, j) => j !== i) })}><Trash2 size={14} /></Button>
                </div>
                <Input value={m.about} onChange={(e) => setMode(i, { about: e.target.value.slice(0, 120) })} placeholder={L('Пара слов (необязательно)', 'A few words (optional)')} aria-label={L('Описание', 'About')} />
                <Input value={m.server ?? ''} onChange={(e) => setMode(i, { server: e.target.value.trim().toLowerCase() || undefined })} placeholder={L('Адрес сервера: mini.myserver.net', 'Server address: mini.myserver.net')} aria-label={L('Адрес сервера', 'Server address')} />
                <div className="flex flex-wrap items-center gap-2">
                  <Toggle label={L('Своя сборка', 'Own pack')} checked={!!m.pack} onChange={(on) => setMode(i, { pack: on ? { minecraft: brand.pack?.minecraft ?? '1.21.1', loader: brand.pack?.loader ?? 'vanilla' } : undefined })} />
                  <span className="text-[12px] text-muted">{m.pack ? '' : L('без своей сборки играет в основной', 'without its own pack it uses the main one')}</span>
                  {m.pack && (
                    <>
                      <Input value={m.pack.minecraft} onChange={(e) => setMode(i, { pack: { ...m.pack!, minecraft: e.target.value.trim().slice(0, 20) } })} aria-label={L('Версия Minecraft', 'Minecraft version')} className="w-[90px]" />
                      <Segmented label={L('Загрузчик', 'Loader')} value={m.pack.loader} onChange={(v) => setMode(i, { pack: { ...m.pack!, loader: v } })} options={(['vanilla', 'fabric', 'forge', 'neoforge'] as const).map((l) => ({ value: l, label: l === 'vanilla' ? L('Без модов', 'Vanilla') : l[0].toUpperCase() + l.slice(1) }))} />
                      <Input value={m.pack.modrinth ?? ''} onChange={(e) => setMode(i, { pack: { ...m.pack!, modrinth: modrinthId(e.target.value) || undefined } })} placeholder={L('Модпак Modrinth (необязательно)', 'Modrinth modpack (optional)')} aria-label="Modrinth" className="flex-1" />
                    </>
                  )}
                </div>
              </div>
            ))}
            {modes.length < MAX_MODES && (
              <Button size="sm" className="self-start" onClick={() => set({ modes: [...modes, { id: `m${Date.now().toString(36).slice(-6)}`, name: '', about: '' }] })}><Plus size={13} /> {L('Добавить режим', 'Add a mode')}</Button>
            )}
          </div>

          <div className="flex flex-col gap-3 rounded-[14px] border border-line p-4">
            <div className="flex items-center gap-2 text-[13px] font-medium"><Boxes size={14} /> {L('Обязательные моды и ресурспак', 'Required mods & resource pack')}</div>
            <p className="-mt-1 text-[12px] text-muted">{L('Лаунчер сам поставит их перед игрой и не даст удалить. Ссылки или названия с Modrinth.', 'The launcher installs them before playing and will not let players remove them. Modrinth links or slugs.')}</p>
            <div className="flex gap-2">
              <Input value={mod} onChange={(e) => setMod(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addMod() }} placeholder="https://modrinth.com/mod/voicechat" aria-label={L('Мод с Modrinth', 'Modrinth mod')} className="flex-1" />
              <Button disabled={!modrinthProject(mod) || req.mods.length >= MAX_REQUIRED} onClick={addMod}><Plus size={14} /> {L('Добавить', 'Add')}</Button>
            </div>
            {req.mods.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {req.mods.map((m) => (
                  <span key={m} className="flex items-center gap-1 rounded-full border border-line py-0.5 pr-1 pl-2.5 text-[12px]">
                    {m}
                    <button type="button" aria-label={L(`Убрать ${m}`, `Remove ${m}`)} className="grid size-5 place-items-center rounded-full hover:bg-hover" onClick={() => set({ required: { ...req, mods: req.mods.filter((x) => x !== m) } })}><X size={11} /></button>
                  </span>
                ))}
              </div>
            )}
            <Input value={req.resourcepack ?? ''} onChange={(e) => set({ required: { ...req, resourcepack: e.target.value.trim() || undefined } })} placeholder={L('Ресурспак сервера (необязательно): https://modrinth.com/resourcepack/…', 'Server resource pack (optional): https://modrinth.com/resourcepack/…')} aria-label={L('Ресурспак', 'Resource pack')} />
          </div>
        </>
      )}
    </>
  )
}

export const sameLook = (a: Look, b: Look) => a.nav === b.nav && a.corners === b.corners && a.font === b.font && a.home === b.home && a.density === b.density

export const PRESET_TEXT: Record<(typeof LOOK_PRESETS)[number]['id'], [string, string, string, string]> = {
  arena: ['Арена', 'Arena', 'Меню сверху, острые углы, одна кнопка «Играть»', 'Top menu, square corners, one Play button'],
  bubble: ['Пузырь', 'Bubble', 'Док снизу, круглые кнопки, крупно', 'Bottom dock, round buttons, large'],
  studio: ['Студия', 'Studio', 'Узкая панель иконок, светлый, компактный', 'Icon rail, light, compact'],
  classic: ['Классика', 'Classic', 'Как AppleLauncher', 'Like AppleLauncher']
}
export const NAV_TEXT: Record<Look['nav'], [string, string]> = { sidebar: ['Слева', 'Left'], rail: ['Иконки слева', 'Icon rail'], top: ['Сверху', 'Top'], dock: ['Док снизу', 'Bottom dock'] }
export const CORNER_TEXT: Record<Look['corners'], [string, string]> = { square: ['Прямые', 'Square'], sharp: ['Чуть-чуть', 'Slight'], soft: ['Мягкие', 'Soft'], round: ['Круглые', 'Round'] }
export const FONT_TEXT: Record<Look['font'], [string, string]> = { system: ['Обычный', 'Regular'], rounded: ['Округлый', 'Rounded'], serif: ['С засечками', 'Serif'], mono: ['Моноширинный', 'Mono'] }
export const FONT_STACK: Record<Look['font'], string> = {
  system: 'system-ui, "Segoe UI", sans-serif', rounded: 'ui-rounded, "Nunito Variable", "Segoe UI", sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: '"Cascadia Mono", Consolas, monospace'
}

/** One choice drawn as a small picture with its name under it. */
export function Variant({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cx('flex flex-col gap-1.5 rounded-[12px] border p-2 text-left transition-colors', on ? 'border-accent bg-hover' : 'border-line hover:bg-hover')}>
      {children}
      <span className="px-0.5 text-[12px] leading-tight">{label}</span>
    </button>
  )
}

/** A tiny drawing of a launcher window with a given look: where the menu is and what the home screen holds. */
export function Mock({ look, accent, light }: { look: Look; accent: string; light?: boolean }) {
  const r = { square: 0, sharp: 2, soft: 4, round: 8 }[look.corners]
  const c = light ? { bg: '#f5f5f7', panel: '#e8e8ed', card: '#ffffff', line: '#d2d2d7' } : { bg: '#0b0b0b', panel: '#161616', card: '#1e1e1e', line: '#2a2a2a' }
  const bar = (w: string) => <span style={{ display: 'block', height: 3, width: w, borderRadius: 2, background: c.line }} />
  const side = look.nav === 'sidebar' || look.nav === 'rail'
  return (
    <div style={{ position: 'relative', height: 64, overflow: 'hidden', borderRadius: r + 3, background: c.bg, border: `1px solid ${c.line}`, display: 'flex', flexDirection: side ? 'row' : 'column' }}>
      {side && (
        <div style={{ width: look.nav === 'rail' ? 12 : 30, background: c.panel, display: 'flex', flexDirection: 'column', gap: 4, padding: 4, alignItems: look.nav === 'rail' ? 'center' : 'stretch' }}>
          {[0, 1, 2, 3].map((i) => (look.nav === 'rail' ? <span key={i} style={{ width: 4, height: 4, borderRadius: 2, background: i === 0 ? accent : c.line }} /> : <span key={i} style={{ display: 'block', height: 3, borderRadius: 2, background: i === 0 ? accent : c.line }} />))}
        </div>
      )}
      {look.nav === 'top' && (
        <div style={{ height: 11, background: c.panel, display: 'flex', gap: 3, alignItems: 'center', padding: '0 5px' }}>
          {[0, 1, 2, 3].map((i) => <span key={i} style={{ width: 10, height: 3, borderRadius: 2, background: i === 0 ? accent : c.line }} />)}
        </div>
      )}
      <div style={{ flex: 1, padding: 5, display: 'flex', flexDirection: 'column', gap: 3, alignItems: look.home === 'focus' ? 'center' : 'stretch', justifyContent: look.home === 'focus' ? 'center' : 'flex-start' }}>
        {look.home === 'focus' ? (
          <>
            <span style={{ width: 12, height: 12, borderRadius: Math.min(r + 2, 6), background: c.card, border: `1px solid ${c.line}` }} />
            <span style={{ width: 30, height: 6, borderRadius: r, background: accent }} />
          </>
        ) : (
          <>
            <span style={{ height: 16, borderRadius: r, background: c.card, border: `1px solid ${c.line}`, display: 'flex', alignItems: 'flex-end', padding: 2 }}><span style={{ width: 14, height: 4, borderRadius: r, background: accent }} /></span>
            <span style={{ display: 'flex', gap: 3 }}>{[0, 1, 2].map((i) => <span key={i} style={{ flex: 1, height: 9, borderRadius: r, background: c.card, border: `1px solid ${c.line}` }} />)}</span>
            {bar('60%')}
          </>
        )}
      </div>
      {look.nav === 'dock' && (
        <div style={{ position: 'absolute', bottom: 3, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 3, padding: '2px 4px', borderRadius: r + 2, background: c.panel, border: `1px solid ${c.line}` }}>
          {[0, 1, 2, 3].map((i) => <span key={i} style={{ width: 4, height: 4, borderRadius: 2, background: i === 0 ? accent : c.line }} />)}
        </div>
      )}
    </div>
  )
}
