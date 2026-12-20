// 2.1 fine-tuning: nearly every element of the window — colours, background, text, buttons, the Play button, cards,
// fields, the menu, switches, dialogs, scrollbars and motion. One list of fields drives the editor, the cleaning of
// saved values and the CSS. Used by a made launcher's author (brand.style) and by anyone for their own window
// (settings.uiStyle). Only numbers, fixed choices and #rrggbb colours get in, so the CSS made here is always safe.

export type StyleGroup = 'colors' | 'background' | 'text' | 'buttons' | 'play' | 'cards' | 'inputs' | 'nav' | 'controls' | 'windows' | 'misc'

type Base = { key: string; group: StyleGroup; ru: string; en: string }
export type StyleField =
  | (Base & { type: 'color' })
  | (Base & { type: 'range'; min: number; max: number; step: number; unit: string; def: number })
  | (Base & { type: 'choice'; options: readonly (readonly [string, string, string])[] })

const c = (key: string, group: StyleGroup, ru: string, en: string): StyleField => ({ key, group, type: 'color', ru, en })
const r = (key: string, group: StyleGroup, ru: string, en: string, min: number, max: number, def: number, unit = 'px', step = 1): StyleField => ({ key, group, type: 'range', ru, en, min, max, step, unit, def })
const ch = (key: string, group: StyleGroup, ru: string, en: string, options: readonly (readonly [string, string, string])[]): StyleField => ({ key, group, type: 'choice', ru, en, options })

export const STYLE_GROUPS: readonly (readonly [StyleGroup, string, string])[] = [
  ['colors', 'Цвета', 'Colours'], ['background', 'Фон', 'Background'], ['text', 'Текст', 'Text'], ['buttons', 'Кнопки', 'Buttons'],
  ['play', 'Кнопка «Играть»', 'Play button'], ['cards', 'Карточки', 'Cards'], ['inputs', 'Поля ввода', 'Fields'], ['nav', 'Меню', 'Menu'],
  ['controls', 'Переключатели', 'Controls'], ['windows', 'Окна', 'Dialogs'], ['misc', 'Прокрутка и анимации', 'Scrolling & motion']
]

export const STYLE_FIELDS: readonly StyleField[] = [
  c('bg', 'colors', 'Фон окна', 'Window background'),
  c('surface', 'colors', 'Фон меню', 'Menu background'),
  c('card', 'colors', 'Карточки и кнопки', 'Cards and buttons'),
  c('border', 'colors', 'Линии и рамки', 'Lines and borders'),
  c('text', 'colors', 'Текст', 'Text'),
  c('muted', 'colors', 'Второстепенный текст', 'Secondary text'),
  c('hover', 'colors', 'Подсветка при наведении', 'Hover highlight'),
  c('accent2', 'colors', 'Второй цвет для градиентов', 'Second gradient colour'),
  c('selection', 'colors', 'Выделение текста', 'Text selection'),

  ch('bgGradient', 'background', 'Градиент на фоне', 'Background gradient', [['off', 'Нет', 'Off'], ['linear', 'Линейный', 'Linear'], ['radial', 'Круглый', 'Radial'], ['mesh', 'Сияние', 'Glow']]),
  c('bg2', 'background', 'Второй цвет фона', 'Second background colour'),
  r('bgAngle', 'background', 'Угол градиента', 'Gradient angle', 0, 360, 135, '°', 5),
  r('bgDim', 'background', 'Затемнение картинки', 'Picture dimming', 0, 95, 62, '%'),
  r('bgBlur', 'background', 'Размытие картинки', 'Picture blur', 0, 30, 0),
  ch('pattern', 'background', 'Узор', 'Pattern', [['off', 'Нет', 'None'], ['dots', 'Точки', 'Dots'], ['grid', 'Сетка', 'Grid'], ['pixels', 'Пиксели', 'Pixels']]),

  ch('font', 'text', 'Шрифт', 'Font', [['auto', 'Как в дизайне', 'From the design'], ['segoe', 'Segoe UI', 'Segoe UI'], ['arial', 'Arial', 'Arial'], ['verdana', 'Verdana', 'Verdana'], ['tahoma', 'Tahoma', 'Tahoma'], ['trebuchet', 'Trebuchet', 'Trebuchet'], ['georgia', 'Georgia', 'Georgia'], ['times', 'Times', 'Times'], ['consolas', 'Consolas', 'Consolas'], ['courier', 'Courier', 'Courier'], ['impact', 'Impact', 'Impact'], ['comic', 'Comic Sans', 'Comic Sans']]),
  r('fontSize', 'text', 'Размер текста', 'Text size', 11, 17, 13),
  r('titleSize', 'text', 'Размер заголовков', 'Heading size', 18, 48, 28),
  r('titleWeight', 'text', 'Жирность заголовков', 'Heading weight', 300, 900, 600, '', 100),
  r('spacing', 'text', 'Межбуквенный интервал', 'Letter spacing', -5, 15, 0, '%'),
  ch('titleAlign', 'text', 'Заголовки страниц', 'Page headings', [['left', 'Слева', 'Left'], ['center', 'По центру', 'Centred']]),
  ch('caps', 'text', 'Надписи на кнопках и в меню', 'Button and menu labels', [['normal', 'Обычные', 'Normal'], ['upper', 'ЗАГЛАВНЫЕ', 'UPPERCASE']]),

  ch('btnStyle', 'buttons', 'Вид кнопок', 'Button style', [['auto', 'Обычные', 'Default'], ['outline', 'Контур', 'Outline'], ['soft', 'Мягкие', 'Soft'], ['gradient', 'Градиент', 'Gradient'], ['glass', 'Стекло', 'Glass']]),
  r('btnRadius', 'buttons', 'Скругление кнопок', 'Button corners', 0, 24, 10),
  r('btnHeight', 'buttons', 'Высота кнопок', 'Button height', 24, 48, 32),
  r('btnWeight', 'buttons', 'Жирность надписей', 'Label weight', 400, 800, 500, '', 100),
  ch('btnShadow', 'buttons', 'Тень кнопок', 'Button shadow', [['none', 'Нет', 'None'], ['soft', 'Мягкая', 'Soft'], ['glow', 'Свечение', 'Glow']]),

  ch('playStyle', 'play', 'Вид', 'Style', [['auto', 'Главный цвет', 'Main colour'], ['gradient', 'Градиент', 'Gradient'], ['outline', 'Контур', 'Outline'], ['glass', 'Стекло', 'Glass'], ['pixel', 'Пиксельная', 'Pixel']]),
  r('playRadius', 'play', 'Скругление', 'Corners', 0, 40, 14),
  r('playScale', 'play', 'Размер', 'Size', 80, 150, 100, '%', 5),
  ch('playGlow', 'play', 'Свечение', 'Glow', [['off', 'Нет', 'Off'], ['soft', 'Мягкое', 'Soft'], ['strong', 'Яркое', 'Strong'], ['pulse', 'Пульс', 'Pulse']]),

  ch('cardStyle', 'cards', 'Вид карточек', 'Card style', [['auto', 'Обычные', 'Default'], ['flat', 'Плоские', 'Flat'], ['outline', 'Только рамка', 'Outline only'], ['glass', 'Стекло', 'Glass'], ['raised', 'Приподнятые', 'Raised']]),
  r('cardRadius', 'cards', 'Скругление карточек', 'Card corners', 0, 36, 14),
  r('cardBorder', 'cards', 'Толщина рамки', 'Border width', 0, 4, 1),

  ch('inputStyle', 'inputs', 'Вид полей', 'Field style', [['auto', 'Рамка', 'Boxed'], ['filled', 'Заливка', 'Filled'], ['underline', 'Подчёркивание', 'Underline']]),
  r('inputRadius', 'inputs', 'Скругление полей', 'Field corners', 0, 24, 10),
  r('inputHeight', 'inputs', 'Высота полей', 'Field height', 26, 46, 32),

  r('navWidth', 'nav', 'Ширина бокового меню', 'Side menu width', 160, 320, 228),
  r('navItem', 'nav', 'Высота пунктов', 'Item height', 28, 56, 44),
  r('navIcon', 'nav', 'Размер иконок', 'Icon size', 14, 28, 18),
  ch('navActive', 'nav', 'Выбранный пункт', 'Selected item', [['auto', 'Подложка', 'Fill'], ['accent', 'Главный цвет', 'Main colour'], ['bar', 'Полоска сбоку', 'Side bar'], ['outline', 'Рамка', 'Outline'], ['text', 'Только цвет текста', 'Text colour only']]),
  ch('navBorder', 'nav', 'Линия у меню', 'Menu divider', [['on', 'Есть', 'On'], ['off', 'Нет', 'Off']]),

  ch('toggle', 'controls', 'Переключатели', 'Switches', [['round', 'Круглые', 'Round'], ['square', 'Квадратные', 'Square']]),
  r('segRadius', 'controls', 'Скругление вкладок-переключателей', 'Segmented control corners', 0, 20, 10),
  r('progress', 'controls', 'Толщина полосы загрузки', 'Progress bar height', 2, 12, 4),

  r('modalRadius', 'windows', 'Скругление окон', 'Dialog corners', 0, 40, 20),
  r('overlayDim', 'windows', 'Затемнение позади окна', 'Backdrop dimming', 0, 90, 40, '%'),
  r('overlayBlur', 'windows', 'Размытие позади окна', 'Backdrop blur', 0, 20, 0),

  ch('scrollbar', 'misc', 'Полосы прокрутки', 'Scrollbars', [['auto', 'Обычные', 'Default'], ['thin', 'Тонкие', 'Thin'], ['accent', 'Главного цвета', 'Main colour'], ['hidden', 'Скрыты', 'Hidden']]),
  ch('motion', 'misc', 'Анимации', 'Animations', [['auto', 'Обычные', 'Normal'], ['fast', 'Быстрые', 'Fast'], ['slow', 'Плавные', 'Slow'], ['off', 'Выключены', 'Off']])
]

export type UiStyle = Record<string, string | number>

const COLOR = /^#[0-9a-f]{6}$/i
/** Keeps only known fields with allowed values; anything else is dropped. */
export function normalizeStyle(raw: unknown): UiStyle {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const out: UiStyle = {}
  for (const f of STYLE_FIELDS) {
    const v = src[f.key]
    if (v === undefined || v === null || v === '') continue
    if (f.type === 'color' && typeof v === 'string' && COLOR.test(v)) out[f.key] = v.toLowerCase()
    else if (f.type === 'range' && typeof v === 'number' && Number.isFinite(v)) out[f.key] = Math.min(f.max, Math.max(f.min, Math.round(v / f.step) * f.step))
    else if (f.type === 'choice' && typeof v === 'string' && f.options.some((o) => o[0] === v)) out[f.key] = v
  }
  return out
}

const FONTS: Record<string, string> = {
  segoe: '"Segoe UI Variable Display","Segoe UI",sans-serif', arial: 'Arial,Helvetica,sans-serif', verdana: 'Verdana,Geneva,sans-serif', tahoma: 'Tahoma,Geneva,sans-serif',
  trebuchet: '"Trebuchet MS",sans-serif', georgia: 'Georgia,serif', times: '"Times New Roman",Times,serif', consolas: 'Consolas,"Cascadia Mono",monospace',
  courier: '"Courier New",Courier,monospace', impact: 'Impact,"Arial Black",sans-serif', comic: '"Comic Sans MS","Comic Neue",cursive'
}

/**
 * The CSS for a style. `picture` says whether the window has a background picture (its dimming and blur apply then).
 * Selectors lean on the window's own hooks: data-ui attributes, .play-btn, .bg-card and the theme variables.
 */
export function styleCss(raw: UiStyle | undefined, picture = false): string {
  const s = normalizeStyle(raw)
  if (!Object.keys(s).length) return ''
  const n = (k: string) => s[k] as number | undefined
  const v = (k: string) => s[k] as string | undefined
  const out: string[] = []
  const add = (sel: string, body: string) => body && out.push(`${sel}{${body}}`)
  const imp = (prop: string, val: string | number | undefined, unit = '') => (val === undefined ? '' : `${prop}:${val}${unit} !important;`)
  const a2 = v('accent2') ?? 'color-mix(in srgb,var(--accent) 55%,#000)'

  // colours: the theme variables every element already uses
  const vars = ['bg', 'surface', 'card', 'border', 'text', 'muted'].map((k) => imp(`--${k}`, v(k))).join('')
  add(':root', vars + (v('hover') ? `--hover:color-mix(in srgb,${v('hover')} 14%,transparent) !important;--press:color-mix(in srgb,${v('hover')} 22%,transparent) !important;` : ''))
  if (v('selection')) add('::selection', `background:color-mix(in srgb,${v('selection')} 45%,transparent)`)

  // background: a gradient or pattern over the window colour; a picture's dimming and blur
  const bg = v('bg') ?? 'var(--bg)'
  const bg2 = v('bg2') ?? 'var(--accent)'
  const g = v('bgGradient')
  const layers: string[] = []
  if (v('pattern') === 'dots') layers.push('radial-gradient(color-mix(in srgb,var(--text) 9%,transparent) 1px,transparent 1.5px) 0 0/18px 18px')
  if (v('pattern') === 'grid') layers.push('linear-gradient(color-mix(in srgb,var(--text) 6%,transparent) 1px,transparent 1px) 0 0/28px 28px,linear-gradient(90deg,color-mix(in srgb,var(--text) 6%,transparent) 1px,transparent 1px) 0 0/28px 28px')
  if (v('pattern') === 'pixels') layers.push('conic-gradient(color-mix(in srgb,var(--text) 5%,transparent) 25%,transparent 0 50%,color-mix(in srgb,var(--text) 5%,transparent) 0 75%,transparent 0) 0 0/16px 16px')
  if (g === 'linear') layers.push(`linear-gradient(${n('bgAngle') ?? 135}deg,${bg},${bg2})`)
  if (g === 'radial') layers.push(`radial-gradient(circle at 50% 0%,${bg2},${bg} 70%)`)
  if (g === 'mesh') layers.push(`radial-gradient(at 15% 10%,color-mix(in srgb,${bg2} 45%,transparent),transparent 55%),radial-gradient(at 85% 90%,color-mix(in srgb,${a2} 40%,transparent),transparent 55%),${bg}`)
  if (layers.length && !picture) add('.app-shell', `background:${layers.join(',')} !important`)
  if (picture && (n('bgDim') !== undefined || n('bgBlur'))) {
    const dim = (n('bgDim') ?? 62) / 100
    add('.app-shell', `position:relative;isolation:isolate`)
    add('.app-shell::before', `content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:rgba(0,0,0,${dim});${n('bgBlur') ? `backdrop-filter:blur(${n('bgBlur')}px)` : ''}`)
  }

  // text
  const font = v('font')
  if (font && font !== 'auto') add(':root', `--font-sans:${FONTS[font]} !important`)
  if (n('fontSize') !== undefined) add('body', imp('font-size', n('fontSize'), 'px'))
  add('[data-ui=title]', imp('font-size', n('titleSize'), 'px') + imp('font-weight', n('titleWeight')))
  add('h1,h2,h3', imp('font-weight', n('titleWeight')))
  if (n('spacing') !== undefined) add('body', `letter-spacing:${(n('spacing')! / 100).toFixed(2)}em`)
  if (v('titleAlign') === 'center') add('[data-ui=header]', 'flex-direction:column !important;align-items:center !important;text-align:center')
  if (v('caps') === 'upper') add('[data-ui=btn],[data-ui=nav] button,.play-btn', 'text-transform:uppercase;letter-spacing:.06em')

  // buttons
  const btn = '[data-ui=btn]'
  add(btn, imp('border-radius', n('btnRadius'), 'px') + imp('font-weight', n('btnWeight')))
  if (n('btnHeight') !== undefined) add(`${btn}[data-size=md]`, `height:${n('btnHeight')}px !important;padding-inline:${Math.round(n('btnHeight')! * 0.45)}px !important`)
  if (n('btnHeight') !== undefined) add(`${btn}[data-size=sm]`, `height:${Math.round(n('btnHeight')! * 0.82)}px !important`)
  const bs = v('btnStyle')
  if (bs === 'outline') add(`${btn}[data-variant=primary]`, 'background:transparent !important;color:var(--accent) !important;box-shadow:inset 0 0 0 1.5px var(--accent)'), add(`${btn}[data-variant=secondary]`, 'background:transparent !important')
  if (bs === 'soft') add(`${btn}[data-variant=primary]`, 'background:color-mix(in srgb,var(--accent) 18%,transparent) !important;color:var(--accent) !important'), add(`${btn}[data-variant=secondary]`, 'border-color:transparent !important;background:var(--hover) !important')
  if (bs === 'gradient') add(`${btn}[data-variant=primary]`, `background:linear-gradient(135deg,var(--accent),${a2}) !important`)
  if (bs === 'glass') add(`${btn}[data-variant=primary],${btn}[data-variant=secondary]`, 'background:color-mix(in srgb,var(--card) 55%,transparent) !important;backdrop-filter:blur(14px);border:1px solid color-mix(in srgb,var(--text) 14%,transparent) !important;color:var(--text) !important')
  if (v('btnShadow') === 'soft') add(`${btn}[data-variant=primary],${btn}[data-variant=secondary]`, 'box-shadow:0 2px 10px rgba(0,0,0,.18)')
  if (v('btnShadow') === 'glow') add(`${btn}[data-variant=primary]`, 'box-shadow:0 0 18px color-mix(in srgb,var(--accent) 55%,transparent)')

  // the Play button
  const play = '.play-btn'
  add(play, imp('border-radius', n('playRadius'), 'px'))
  if (n('playScale') !== undefined && n('playScale') !== 100) add(play, `zoom:${n('playScale')! / 100}`)
  const ps = v('playStyle')
  if (ps === 'gradient') add(play, `background:linear-gradient(135deg,var(--accent),${a2}) !important;color:var(--accent-fg) !important`)
  if (ps === 'outline') add(play, 'background:transparent !important;color:var(--accent) !important;box-shadow:inset 0 0 0 2px var(--accent)')
  if (ps === 'glass') add(play, 'background:color-mix(in srgb,var(--card) 50%,transparent) !important;backdrop-filter:blur(16px);color:var(--text) !important;border:1px solid color-mix(in srgb,var(--text) 18%,transparent) !important')
  if (ps === 'pixel') add(play, 'border-radius:0 !important;box-shadow:inset -4px -4px 0 rgba(0,0,0,.35),inset 4px 4px 0 rgba(255,255,255,.25);font-family:Consolas,"Cascadia Mono",monospace !important')
  const glow = v('playGlow')
  if (glow === 'soft') add(play, 'filter:drop-shadow(0 0 10px color-mix(in srgb,var(--accent) 55%,transparent))')
  if (glow === 'strong') add(play, 'filter:drop-shadow(0 0 22px var(--accent))')
  if (glow === 'pulse') out.push('@keyframes al-pulse{0%,100%{filter:drop-shadow(0 0 4px color-mix(in srgb,var(--accent) 40%,transparent))}50%{filter:drop-shadow(0 0 20px var(--accent))}}', `${play}{animation:al-pulse 2.4s ease-in-out infinite}`)

  // cards: every surface painted with the card colour, except buttons and fields
  const card = '.bg-card:not(button):not(input):not(textarea):not(select)'
  add(card, imp('border-radius', n('cardRadius'), 'px') + imp('border-width', n('cardBorder'), 'px'))
  const cs = v('cardStyle')
  if (cs === 'flat') add(card, 'border-color:transparent !important;box-shadow:none !important')
  if (cs === 'outline') add(card, 'background:transparent !important')
  if (cs === 'glass') add(card, 'background:color-mix(in srgb,var(--card) 55%,transparent) !important;backdrop-filter:blur(18px)')
  if (cs === 'raised') add(card, 'box-shadow:0 6px 24px rgba(0,0,0,.22) !important;border-color:transparent !important')

  // fields
  const field = '[data-ui=input],[data-ui=select]>button,textarea'
  add(field, imp('border-radius', n('inputRadius'), 'px'))
  if (n('inputHeight') !== undefined) add('[data-ui=input],[data-ui=select]>button', imp('height', n('inputHeight'), 'px'))
  if (v('inputStyle') === 'filled') add(field, 'background:var(--hover) !important;border-color:transparent !important')
  if (v('inputStyle') === 'underline') add(field, 'background:transparent !important;border-width:0 0 1.5px 0 !important;border-radius:0 !important')

  // the menu (side, rail, top or dock)
  if (n('navWidth') !== undefined) add('[data-ui=sidebar][data-compact=false]', imp('width', n('navWidth'), 'px'))
  add('[data-ui=nav] button', imp('height', n('navItem'), 'px'))
  if (n('navIcon') !== undefined) add('[data-ui=nav] button svg', `width:${n('navIcon')}px !important;height:${n('navIcon')}px !important`)
  const na = v('navActive')
  const active = '[data-ui=nav] button[aria-current=page]'
  const pill = `${active}>.absolute.inset-0`
  if (na === 'accent') add(pill, 'background:var(--accent) !important'), add(active, 'color:var(--accent-fg) !important')
  if (na === 'bar') add(pill, 'background:transparent !important;box-shadow:inset 3px 0 0 var(--accent) !important;border-radius:0 !important'), add(active, 'color:var(--accent) !important')
  if (na === 'outline') add(pill, 'background:transparent !important;box-shadow:inset 0 0 0 1.5px var(--accent) !important')
  if (na === 'text') add(pill, 'background:transparent !important'), add(active, 'color:var(--accent) !important')
  if (v('navBorder') === 'off') add('[data-ui=sidebar]', 'border-color:transparent !important')

  // switches, segmented controls, progress bars
  if (v('toggle') === 'square') add('[role=switch],[role=switch]>span', 'border-radius:5px !important')
  if (n('segRadius') !== undefined) add('[data-ui=seg],[data-ui=seg] button,[data-ui=seg] button>span', `border-radius:${n('segRadius')}px !important`)
  add('[role=progressbar]', imp('height', n('progress'), 'px'))

  // dialogs
  add('[data-ui=modal]', imp('border-radius', n('modalRadius'), 'px'))
  if (n('overlayDim') !== undefined || n('overlayBlur')) add('[data-ui=overlay]', `background:rgba(0,0,0,${(n('overlayDim') ?? 40) / 100}) !important;${n('overlayBlur') ? `backdrop-filter:blur(${n('overlayBlur')}px)` : ''}`)

  // scrollbars and motion
  const sb = v('scrollbar')
  if (sb === 'thin') add('::-webkit-scrollbar', 'width:5px !important;height:5px !important')
  if (sb === 'accent') add('::-webkit-scrollbar-thumb', 'background:color-mix(in srgb,var(--accent) 70%,transparent) !important')
  if (sb === 'hidden') add('::-webkit-scrollbar', 'width:0 !important;height:0 !important')
  const m = v('motion')
  if (m === 'off') add('*,*::before,*::after', 'transition-duration:0s !important;animation-duration:0s !important')
  if (m === 'fast') add('*,*::before,*::after', 'transition-duration:90ms !important')
  if (m === 'slow') add('*,*::before,*::after', 'transition-duration:420ms !important')
  return out.join('\n')
}

/** Ready fine-tunings to start from. */
export const STYLE_PRESETS: readonly { id: string; ru: string; en: string; style: UiStyle }[] = [
  { id: 'neon', ru: 'Неон', en: 'Neon', style: { bg: '#07060d', surface: '#0d0b18', card: '#141127', border: '#2a2350', bgGradient: 'mesh', bg2: '#7b2ff7', accent2: '#00d4ff', btnStyle: 'gradient', btnShadow: 'glow', playStyle: 'gradient', playGlow: 'pulse', cardStyle: 'glass', navActive: 'accent' } },
  { id: 'pixel', ru: 'Пиксель', en: 'Pixel', style: { font: 'consolas', btnRadius: 0, cardRadius: 0, inputRadius: 0, modalRadius: 0, segRadius: 0, playStyle: 'pixel', playRadius: 0, toggle: 'square', pattern: 'pixels', caps: 'upper', cardBorder: 2, navActive: 'bar' } },
  { id: 'paper', ru: 'Бумага', en: 'Paper', style: { bg: '#f6f1e7', surface: '#efe7d8', card: '#fbf7ef', border: '#d9cdb6', text: '#2b2418', muted: '#6f6350', font: 'georgia', btnStyle: 'outline', cardStyle: 'flat', inputStyle: 'underline', navActive: 'text', navBorder: 'off' } },
  { id: 'glass', ru: 'Стекло', en: 'Glass', style: { bgGradient: 'linear', bgAngle: 160, bg2: '#1e3a8a', cardStyle: 'glass', btnStyle: 'glass', playStyle: 'glass', inputStyle: 'filled', overlayBlur: 10, modalRadius: 28, cardRadius: 22, btnRadius: 14, navActive: 'outline' } },
  { id: 'bold', ru: 'Крупно', en: 'Bold', style: { fontSize: 15, titleSize: 40, titleWeight: 800, btnHeight: 40, btnWeight: 700, navItem: 52, navIcon: 22, playScale: 125, inputHeight: 40 } }
]
