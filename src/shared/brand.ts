import { normalizeStyle, type UiStyle } from './style.ts'
// "Your own launcher": a launcher made in the builder is AppleLauncher's own program with a brand.json next to it.
// Everything about the brand is checked here, in one place, both when the builder saves it and when a launcher starts.

export const BRAND_FEATURES = ['packs', 'mods', 'servers', 'hosting', 'friends', 'profile', 'forum', 'cosmetics'] as const
export type BrandFeature = (typeof BRAND_FEATURES)[number]
export const BRAND_AUTH = ['offline', 'microsoft', 'both'] as const
export type BrandAuth = (typeof BRAND_AUTH)[number]
export const BRAND_LOADERS = ['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'] as const
/** what the made launcher is written in: AppleLauncher's own Electron program, or a small one in Rust, Python or C++ (native/) */
export const BRAND_BASES = ['electron', 'rust', 'python', 'cpp'] as const
export type BrandBase = (typeof BRAND_BASES)[number]
/** what the small Rust / Python / C++ launchers can do */
export const NATIVE_FEATURES: readonly BrandFeature[] = ['packs', 'servers']
export const NATIVE_LOADERS: readonly string[] = ['vanilla', 'fabric', 'quilt']
export const isNative = (b: { base: BrandBase }) => b.base !== 'electron'

/* ---------- the look: the frame of the window, not just its colours ---------- */
export const LOOK_NAV = ['sidebar', 'rail', 'top', 'dock'] as const
export const LOOK_CORNERS = ['square', 'sharp', 'soft', 'round'] as const
export const LOOK_FONTS = ['system', 'rounded', 'serif', 'mono'] as const
export const LOOK_HOMES = ['full', 'focus'] as const
export const LOOK_DENSITY = ['compact', 'normal', 'large'] as const
/** the animation when the launcher opens: its own name and icon, never AppleLauncher's apple */
export const LOOK_INTROS = ['reveal', 'zoom', 'type', 'blocks', 'none'] as const
export interface Look {
  /** where the menu is: a sidebar, a narrow icon rail, tabs along the top or a floating dock at the bottom */
  nav: (typeof LOOK_NAV)[number]
  corners: (typeof LOOK_CORNERS)[number]
  font: (typeof LOOK_FONTS)[number]
  /** home: everything (packs, news, friends) or one big Play button */
  home: (typeof LOOK_HOMES)[number]
  density: (typeof LOOK_DENSITY)[number]
  intro: (typeof LOOK_INTROS)[number]
}
/** AppleLauncher's own look */
export const APPLE_LOOK: Look = { nav: 'sidebar', corners: 'soft', font: 'system', home: 'full', density: 'normal', intro: 'reveal' }

/** Ready styles: one click gives a launcher that does not look like AppleLauncher. */
export const LOOK_PRESETS = [
  { id: 'arena', look: { nav: 'top', corners: 'square', font: 'mono', home: 'focus', density: 'normal', intro: 'type' }, accent: '#ff375f', theme: 'dark' },
  { id: 'bubble', look: { nav: 'dock', corners: 'round', font: 'rounded', home: 'focus', density: 'large', intro: 'zoom' }, accent: '#bf5af2', theme: 'dark' },
  { id: 'studio', look: { nav: 'rail', corners: 'sharp', font: 'system', home: 'full', density: 'compact', intro: 'blocks' }, accent: '#30d158', theme: 'light' },
  { id: 'classic', look: APPLE_LOOK, accent: '#0a84ff', theme: 'dark' }
] as const satisfies readonly { id: string; look: Look; accent: string; theme: 'dark' | 'light' }[]

const pick = <T extends readonly string[]>(list: T, v: unknown, d: T[number]): T[number] => (list.includes(v as string) ? (v as T[number]) : d)
export function normalizeLook(raw: unknown): Look {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    nav: pick(LOOK_NAV, r.nav, APPLE_LOOK.nav),
    corners: pick(LOOK_CORNERS, r.corners, APPLE_LOOK.corners),
    font: pick(LOOK_FONTS, r.font, APPLE_LOOK.font),
    home: pick(LOOK_HOMES, r.home, APPLE_LOOK.home),
    density: pick(LOOK_DENSITY, r.density, APPLE_LOOK.density),
    intro: pick(LOOK_INTROS, r.intro, APPLE_LOOK.intro)
  }
}

/** A background picture: a JPEG or PNG data URL of reasonable size, or nothing. */
export const safeBackground = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length < 3_000_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : undefined

export interface Brand {
  v: 1
  base: BrandBase
  /** folder name for the launcher's data: latin letters, digits and dashes */
  id: string
  name: string
  accent: string
  theme: 'dark' | 'light'
  features: BrandFeature[]
  auth: BrandAuth
  /** the launcher's own Azure app, needed for Microsoft sign-in */
  msClientId: string
  /** a server players join with one button */
  server?: { name: string; address: string }
  /** the profile created on first start */
  pack?: { minecraft: string; loader: (typeof BRAND_LOADERS)[number]; modrinth?: string }
  welcome: string
  /** design made by the player's AI: plain CSS, cleaned by safeCss */
  css: string
  look: Look
  /** picture behind the window */
  background?: string
  /** 2.1: buttons on home (Discord, Telegram, a site, donations); https links only */
  links?: BrandLink[]
  /** 2.1: several modes in one launcher, each with its own pack and server; the player picks one on home */
  modes?: BrandMode[]
  /** 2.1: mods (Modrinth) and a resource pack the server needs: put in before each start, they can't be removed by accident */
  required?: { mods: string[]; resourcepack?: string }
  /** 2.1: fine-tuning of nearly every element (see shared/style.ts); Electron only */
  style?: UiStyle
}

export const LINK_KINDS = ['discord', 'telegram', 'site', 'donate', 'youtube', 'vk'] as const
export interface BrandLink { kind: (typeof LINK_KINDS)[number]; label: string; url: string }
export type BrandPack = NonNullable<Brand['pack']>
export interface BrandMode { id: string; name: string; about: string; server?: string; pack?: BrandPack }
export const MAX_LINKS = 4
export const MAX_MODES = 6
export const MAX_REQUIRED = 30

/** Ready starts: a set of sections, a look and what to fill in; the author only writes the name. */
export const BRAND_TEMPLATES = [
  { id: 'server', preset: 'arena', patch: { features: ['packs', 'servers', 'friends', 'profile'], server: { name: '', address: '' }, pack: { minecraft: '1.21.1', loader: 'fabric' } } },
  { id: 'modpack', preset: 'studio', patch: { features: ['packs', 'mods', 'servers'], pack: { minecraft: '1.20.1', loader: 'fabric' } } },
  { id: 'friends', preset: 'bubble', patch: { features: ['packs', 'mods', 'servers', 'friends', 'hosting', 'profile', 'cosmetics'] } }
] as const satisfies readonly { id: string; preset: (typeof LOOK_PRESETS)[number]['id']; patch: Partial<Brand> }[]

export const BRAND_ACCENTS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2', '#64d2ff', '#ffd60a', '#ffffff'] as const

export const defaultBrand = (): Brand => ({
  v: 1, base: 'electron', id: '', name: '', accent: LOOK_PRESETS[0].accent, theme: 'dark', features: ['packs', 'mods', 'servers', 'friends'],
  auth: 'offline', msClientId: '', welcome: '', css: '', look: { ...LOOK_PRESETS[0].look }
})

/** Folder-safe id made from a name: "Мой Лаунчер" -> "moy-launcher". */
export function brandId(name: string): string {
  const map: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g' }
  const s = [...name.toLowerCase()].map((c) => map[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32)
  return s.length >= 3 ? s : `launcher-${s || 'my'}`.slice(0, 32)
}

/** File name for the launcher's program: the name without characters Windows forbids. */
export const exeName = (name: string) => (name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim().slice(0, 40) || 'Launcher')

// names that would pass the launcher off as Mojang's, Microsoft's or ours
const RESERVED = /minecraft|mojang|microsoft|apple\s*launcher/i
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Problems a player has to fix before building, in plain words (empty = ready). */
export function brandProblems(b: Brand): string[] {
  const out: string[] = []
  if (b.name.trim().length < 2) out.push('Придумайте название лаунчера (хотя бы 2 буквы)')
  else if (RESERVED.test(b.name)) out.push('В названии нельзя использовать Minecraft, Mojang, Microsoft или AppleLauncher: это чужие торговые марки')
  if (b.auth !== 'offline' && !GUID.test(b.msClientId.trim())) out.push('Для входа через Microsoft вставьте Client ID своего приложения Azure или выберите «Без входа Microsoft»')
  if (b.server && !b.server.address.trim()) out.push('Укажите адрес сервера или уберите сервер')
  if (isNative(b) && b.pack && !NATIVE_LOADERS.includes(b.pack.loader))
    out.push('Forge и NeoForge есть только в лаунчере на Electron. Выберите Fabric, Quilt или игру без модов')
  if (isNative(b) && b.pack?.modrinth) out.push('Модпаки Modrinth есть только в лаунчере на Electron. Уберите модпак или выберите Electron')
  for (const m of b.modes ?? []) {
    if (!m.name.trim()) out.push('Дайте название каждому режиму')
    else if (!m.server && !m.pack) out.push(`У режима «${m.name}» нет ни сервера, ни сборки`)
  }
  const packs = [b.pack, ...(b.modes ?? []).map((m) => m.pack)].filter(Boolean) as BrandPack[]
  if (b.required?.mods.length && !packs.some((p) => p.loader !== 'vanilla' || p.modrinth))
    out.push('Обязательным модам нужна сборка с Fabric, Forge, NeoForge или Quilt')
  return out
}

/**
 * CSS from an AI, made safe to load: nothing can be fetched from the internet, no scripts, no escaping the style tag.
 * Pictures can still be embedded as data: URLs.
 */
export function safeCss(css: string): string {
  let s = css.slice(0, 60_000)
  // an AI answer often comes wrapped in a ``` block
  const fenced = /```(?:css)?\s*([\s\S]*?)```/i.exec(s)
  if (fenced) s = fenced[1]
  s = s.replace(/\/\*[\s\S]*?\*\//g, '')
  // CSS escapes (u\72l, @\69mport) would hide the words checked below, so none are allowed; comments again in case removing one made one
  s = s.replace(/\\/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
  s = s.replace(/<\/?style[^>]*>/gi, '').replace(/</g, '')
  s = s.replace(/@import[^;]*;?/gi, '')
  s = s.replace(/url\(\s*(['"]?)(?!data:image\/)[^)]*\)/gi, 'none')
  // image-set("https://…") and src(…) load a picture without url()
  s = s.replace(/(-webkit-)?image-set\s*\(|\bsrc\s*\(/gi, 'none(')
  s = s.replace(/expression\s*\(|javascript:|behavior\s*:|-moz-binding/gi, '')
  return s.trim()
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\x00-\x1f]/g, ' ').trim().slice(0, max) : '')

/** Any JSON (a brand.json, a saved project) turned into a valid brand: unknown fields dropped, bad values replaced. */
export function normalizeBrand(raw: unknown): Brand {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = defaultBrand()
  const name = clean(r.name, 40)
  const base = pick(BRAND_BASES, r.base, 'electron')
  const all = Array.isArray(r.features) ? BRAND_FEATURES.filter((f) => (r.features as unknown[]).includes(f)) : d.features
  // the small launchers have only profiles and servers
  const features = base === 'electron' ? all : all.filter((f) => NATIVE_FEATURES.includes(f))
  const srv = r.server as Record<string, unknown> | undefined
  const pack = r.pack as Record<string, unknown> | undefined
  const mcv = clean(pack?.minecraft, 20)
  const modrinth = clean(pack?.modrinth, 80)
  return {
    v: 1,
    base,
    id: typeof r.id === 'string' && /^[a-z0-9-]{3,32}$/.test(r.id) ? r.id : brandId(name),
    name,
    accent: /^#[0-9a-f]{6}$/i.test(String(r.accent)) ? String(r.accent).toLowerCase() : d.accent,
    theme: r.theme === 'light' ? 'light' : 'dark',
    features,
    auth: BRAND_AUTH.includes(r.auth as BrandAuth) ? (r.auth as BrandAuth) : d.auth,
    // kept as typed (only key characters): brandProblems says when it is not a full key yet
    msClientId: typeof r.msClientId === 'string' ? r.msClientId.replace(/[^0-9a-fA-F-]/g, '').slice(0, 36).toLowerCase() : '',
    ...(srv && typeof srv === 'object' ? { server: { name: clean(srv.name, 40) || name || 'Сервер', address: clean(srv.address, 260) } } : {}),
    ...(pack && /^\d+\.\d+(\.\d+)?$/.test(mcv)
      ? { pack: { minecraft: mcv, loader: BRAND_LOADERS.find((l) => l === pack.loader) ?? 'vanilla', ...(modrinthId(modrinth) ? { modrinth: modrinthId(modrinth) } : {}) } }
      : {}),
    welcome: clean(r.welcome, 200),
    css: safeCss(typeof r.css === 'string' ? r.css : ''),
    look: normalizeLook(r.look),
    ...(safeBackground(r.background) ? { background: safeBackground(r.background) } : {}),
    ...normalizeExtras(r, base),
    ...(base === 'electron' && Object.keys(normalizeStyle(r.style)).length ? { style: normalizeStyle(r.style) } : {})
  }
}

const normPack = (raw: unknown): BrandPack | undefined => {
  const p = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : undefined
  const mcv = clean(p?.minecraft, 20)
  if (!p || !/^\d+\.\d+(\.\d+)?$/.test(mcv)) return undefined
  const mr = modrinthId(clean(p.modrinth, 80))
  return { minecraft: mcv, loader: BRAND_LOADERS.find((l) => l === p.loader) ?? 'vanilla', ...(mr ? { modrinth: mr } : {}) }
}
const ADDRESS = /^[a-z0-9.-]{3,80}(:\d{2,5})?$/
/** A Modrinth project from its link or slug: "https://modrinth.com/mod/sodium" -> "sodium". */
export function modrinthProject(input: string): string {
  const m = /modrinth\.com\/(?:mod|resourcepack|plugin|datapack|shader)\/([\w.-]{2,64})/i.exec(input) ?? /^([\w.-]{2,64})$/.exec(input.trim())
  return m ? m[1].toLowerCase() : ''
}

/** links, modes and required mods; the small launchers keep only the links (their page shows them) */
function normalizeExtras(r: Record<string, unknown>, base: BrandBase): Pick<Brand, 'links' | 'modes' | 'required'> {
  const out: Pick<Brand, 'links' | 'modes' | 'required'> = {}
  const links = (Array.isArray(r.links) ? r.links : []).slice(0, MAX_LINKS).flatMap((x): BrandLink[] => {
    const l = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const url = clean(l.url, 300)
    const label = clean(l.label, 30)
    return label && /^https:\/\/[^\s"'<>]+$/i.test(url) ? [{ kind: pick(LINK_KINDS, l.kind, 'site'), label, url }] : []
  })
  if (links.length) out.links = links
  if (base !== 'electron') return out
  const ids = new Set<string>()
  const modes = (Array.isArray(r.modes) ? r.modes : []).slice(0, MAX_MODES).flatMap((x, i): BrandMode[] => {
    const m = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    let id = typeof m.id === 'string' && /^[a-z0-9-]{1,16}$/.test(m.id) ? m.id : `m${i + 1}`
    while (ids.has(id)) id = `${id}-${i}`
    ids.add(id)
    const server = clean(m.server, 80).toLowerCase()
    const pack = normPack(m.pack)
    return [{ id, name: clean(m.name, 30), about: clean(m.about, 120), ...(ADDRESS.test(server) ? { server } : {}), ...(pack ? { pack } : {}) }]
  })
  if (modes.length) out.modes = modes
  const req = (r.required && typeof r.required === 'object' ? r.required : {}) as Record<string, unknown>
  const mods = [...new Set((Array.isArray(req.mods) ? req.mods : []).map((m) => modrinthProject(String(m ?? ''))).filter(Boolean))].slice(0, MAX_REQUIRED)
  const rp = modrinthProject(String(req.resourcepack ?? ''))
  if (mods.length || rp) out.required = { mods, ...(rp ? { resourcepack: rp } : {}) }
  return out
}

/** A Modrinth modpack from its link or id: "https://modrinth.com/modpack/fabulously-optimized" -> "fabulously-optimized". */
export function modrinthId(input: string): string {
  const m = /modrinth\.com\/modpack\/([\w.-]{2,64})/i.exec(input) ?? /^([\w.-]{2,64})$/.exec(input.trim())
  return m ? m[1] : ''
}

/** The prompt a player gives any AI (ChatGPT, Gemini, Claude, DeepSeek...) to get a design for their launcher. */
export function designPrompt(b: Pick<Brand, 'name' | 'accent' | 'theme'>, wish: string): string {
  return `Ты дизайнер. Сделай оформление (только CSS) для лаунчера Minecraft «${b.name || 'Мой лаунчер'}».
Что я хочу: ${wish.trim() || 'красиво, современно, удобно'}.

ПРАВИЛА (иначе дизайн не загрузится):
- Ответь ОДНИМ блоком \`\`\`css ... \`\`\` и ничего больше. Никакого HTML и JavaScript.
- Нельзя @import и ссылки на интернет в url(...). Картинки только как data:image/...;base64.
- Не прячь кнопки и не делай текст нечитаемым: контраст текста к фону не меньше 4.5:1.

ЧТО МОЖНО МЕНЯТЬ. Главное — CSS-переменные, пиши их в :root { ... }:
--bg (фон окна), --surface (фон боковой панели), --card (карточки), --border (рамки),
--text (текст), --muted (второстепенный текст), --hover, --press (наведение и нажатие),
--accent (главный цвет кнопок), --accent-fg (текст на главных кнопках),
--glass (полупрозрачные панели), --shadow, --shadow-pop (тени),
--bg-image (картинка или градиент на фоне окна, например linear-gradient(...)).

Классы, которые тоже можно стилизовать:
aside или nav (меню с разделами), main (содержимое страницы), button,
.glass (стеклянные панели и окна), h1, h2 (заголовки), input, textarea, select, body (фон).
Можно добавлять анимации (@keyframes, transition), скругления (border-radius), шрифты из системы (font-family).

Главный цвет сейчас: ${b.accent}. Тема: ${b.theme === 'light' ? 'светлая' : 'тёмная'}.`
}
