/**
 * Launcher themes. One list drives everything: the picker in Settings, the CSS variables in the window,
 * and the native window (background, caption-button colour, Windows 11 acrylic/mica).
 *
 * 'system', 'dark' and 'light' carry no variables: styles.css already has those two palettes.
 * Every other theme sets the full variable set on <html>.
 */

export const THEME_GROUPS = ['base', 'glass', 'apps', 'seasons', 'minecraft', 'nature', 'code', 'supporter', 'monthly'] as const
export type ThemeGroup = (typeof THEME_GROUPS)[number]

export const THEME_IDS = [
  // base
  'system', 'dark', 'light', 'oled', 'contrast', 'paper',
  // glass (transparent)
  'glass-dark', 'glass-light', 'mica-dark', 'mica-light',
  // like the apps you know
  'spotify', 'discord', 'telegram', 'steam', 'twitch', 'github',
  // seasons
  'spring', 'summer', 'autumn', 'winter', 'winter-night',
  // minecraft
  'overworld', 'nether', 'end', 'deep-dark', 'cherry-grove',
  // nature
  'forest', 'ocean', 'sunset', 'lavender', 'mint',
  // code editors
  'nord', 'dracula', 'gruvbox', 'tokyo-night', 'catppuccin',
  // for supporters (unlocked by a supporter code)
  'aurora', 'gold', 'amethyst', 'crimson', 'sakura', 'newyear', 'halloween',
  // for supporters: their own colours, built by customSpec()
  'custom',
  // the supporters' theme of the month: one opens on the first day of each month, and stays
  'm-frost', 'm-valentine', 'm-thaw', 'm-bloom', 'm-meadow', 'm-solstice', 'm-lagoon', 'm-starfall', 'm-harvest', 'm-ember', 'm-fog', 'm-lights'
] as const
export type Theme = (typeof THEME_IDS)[number]

export const isThemeId = (v: unknown): v is Theme => typeof v === 'string' && (THEME_IDS as readonly string[]).includes(v)

export interface ThemeVars {
  bg: string
  surface: string
  card: string
  border: string
  text: string
  muted: string
  hover: string
  press: string
  glass: string
  shadow: string
  shadowPop: string
  /** Primary buttons, switches, progress, selection. Plain dark/light use the text colour. */
  accent: string
  /** Text on top of the accent. */
  accentFg: string
  /** Optional decoration under the content (a CSS background-image value, or 'none'). */
  image: string
}

export interface ThemeDef {
  id: Theme
  group: ThemeGroup
  /** Picks the native colour scheme (scrollbars, inputs, matchMedia) */
  dark: boolean
  /** Absent for system / dark / light */
  vars?: ThemeVars
  /** Windows 11 system backdrop that shows through the translucent layers */
  material?: 'acrylic' | 'mica'
  /** Opaque colour used instead of the material where it is not supported (Windows 10) */
  solid?: string
}

/* ---------- building the list from short specs ---------- */

export interface Spec {
  id: Theme
  group: ThemeGroup
  dark: boolean
  bg: string
  surface: string
  card: string
  border: string
  text: string
  muted: string
  accent: string
  accentFg: string
  image?: string
  /** Explicit popover colour; needed when `card` is not a #hex (translucent themes) */
  glass?: string
  material?: 'acrylic' | 'mica'
  solid?: string
}

const rgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const rgba = (h: string, a: number) => {
  const [r, g, b] = rgb(h)
  return `rgba(${r}, ${g}, ${b}, ${a})`
}
const glow = (at: string, color: string, a: number, size = '900px 520px') => `radial-gradient(${size} at ${at}, ${rgba(color, a)}, transparent 62%)`

function make(s: Spec): ThemeDef {
  const d = s.dark
  return {
    id: s.id,
    group: s.group,
    dark: d,
    material: s.material,
    solid: s.solid,
    vars: {
      bg: s.bg,
      surface: s.surface,
      card: s.card,
      border: s.border,
      text: s.text,
      muted: s.muted,
      hover: rgba(s.text, d ? 0.06 : 0.05),
      press: rgba(s.text, d ? 0.1 : 0.085),
      glass: s.glass ?? rgba(s.card, 0.82),
      shadow: d ? '0 1px 2px rgba(0, 0, 0, 0.5)' : '0 1px 2px rgba(0, 0, 0, 0.04), 0 8px 24px rgba(0, 0, 0, 0.06)',
      shadowPop: d ? '0 2px 6px rgba(0, 0, 0, 0.4), 0 24px 60px rgba(0, 0, 0, 0.6)' : '0 2px 6px rgba(0, 0, 0, 0.06), 0 24px 60px rgba(0, 0, 0, 0.16)',
      accent: s.accent,
      accentFg: s.accentFg,
      image: s.image ?? 'none'
    }
  }
}

const SPECS: Spec[] = [
  /* ---- base ---- */
  { id: 'oled', group: 'base', dark: true, bg: '#000000', surface: '#000000', card: '#0a0a0a', border: '#1c1c1c', text: '#ffffff', muted: '#8e8e93', accent: '#ffffff', accentFg: '#000000' },
  { id: 'contrast', group: 'base', dark: true, bg: '#000000', surface: '#000000', card: '#0d0d0d', border: '#8c8c8c', text: '#ffffff', muted: '#d6d6d6', accent: '#ffe600', accentFg: '#000000' },
  { id: 'paper', group: 'base', dark: false, bg: '#f6f1e7', surface: '#eee7d8', card: '#fbf8f1', border: '#ddd3bd', text: '#2b2418', muted: '#6e6350', accent: '#7a4f2a', accentFg: '#ffffff' },

  /* ---- glass: layers are translucent so the Windows backdrop shows through ---- */
  { id: 'glass-dark', group: 'glass', dark: true, material: 'acrylic', solid: '#17171c', bg: 'rgba(14, 14, 18, 0.42)', surface: 'rgba(8, 8, 12, 0.40)', card: 'rgba(255, 255, 255, 0.07)', border: 'rgba(255, 255, 255, 0.14)', text: '#ffffff', muted: '#c9c9d2', accent: '#ffffff', accentFg: '#111111', glass: 'rgba(24, 24, 30, 0.82)' },
  { id: 'glass-light', group: 'glass', dark: false, material: 'acrylic', solid: '#eeeef2', bg: 'rgba(255, 255, 255, 0.45)', surface: 'rgba(255, 255, 255, 0.34)', card: 'rgba(255, 255, 255, 0.55)', border: 'rgba(0, 0, 0, 0.1)', text: '#111111', muted: '#4a4a52', accent: '#111111', accentFg: '#ffffff', glass: 'rgba(255, 255, 255, 0.82)' },
  { id: 'mica-dark', group: 'glass', dark: true, material: 'mica', solid: '#202024', bg: 'rgba(32, 32, 36, 0.5)', surface: 'rgba(24, 24, 28, 0.5)', card: 'rgba(255, 255, 255, 0.06)', border: 'rgba(255, 255, 255, 0.12)', text: '#ffffff', muted: '#c4c4cc', accent: '#ffffff', accentFg: '#111111', glass: 'rgba(36, 36, 42, 0.86)' },
  { id: 'mica-light', group: 'glass', dark: false, material: 'mica', solid: '#f1f1f5', bg: 'rgba(243, 243, 247, 0.5)', surface: 'rgba(235, 235, 241, 0.5)', card: 'rgba(255, 255, 255, 0.6)', border: 'rgba(0, 0, 0, 0.09)', text: '#111111', muted: '#4a4a52', accent: '#111111', accentFg: '#ffffff', glass: 'rgba(250, 250, 253, 0.86)' },

  /* ---- like the apps you know ---- */
  { id: 'spotify', group: 'apps', dark: true, bg: '#121212', surface: '#000000', card: '#181818', border: '#2a2a2a', text: '#ffffff', muted: '#b3b3b3', accent: '#1db954', accentFg: '#000000', image: glow('50% -20%', '#1db954', 0.16) },
  { id: 'discord', group: 'apps', dark: true, bg: '#313338', surface: '#2b2d31', card: '#383a40', border: '#42444b', text: '#f2f3f5', muted: '#b5bac1', accent: '#5865f2', accentFg: '#ffffff' },
  { id: 'telegram', group: 'apps', dark: true, bg: '#17212b', surface: '#0e1621', card: '#1e2c3a', border: '#2b3a4a', text: '#f5f5f5', muted: '#9bb0c3', accent: '#2aabee', accentFg: '#06141f' },
  { id: 'steam', group: 'apps', dark: true, bg: '#1b2838', surface: '#171a21', card: '#22364a', border: '#31465b', text: '#c7d5e0', muted: '#93a4b3', accent: '#66c0f4', accentFg: '#0a1824' },
  { id: 'twitch', group: 'apps', dark: true, bg: '#18181b', surface: '#0e0e10', card: '#1f1f23', border: '#303036', text: '#efeff1', muted: '#adadb8', accent: '#9147ff', accentFg: '#ffffff' },
  { id: 'github', group: 'apps', dark: true, bg: '#0d1117', surface: '#010409', card: '#161b22', border: '#30363d', text: '#e6edf3', muted: '#8b949e', accent: '#238636', accentFg: '#ffffff' },

  /* ---- seasons ---- */
  { id: 'spring', group: 'seasons', dark: false, bg: '#f8fbf4', surface: '#eef6e8', card: '#ffffff', border: '#dbe8d3', text: '#1f2d1c', muted: '#586b53', accent: '#c2366f', accentFg: '#ffffff', image: `${glow('92% -8%', '#f4a8c8', 0.38)}, ${glow('0% 108%', '#9fd98f', 0.3)}` },
  { id: 'summer', group: 'seasons', dark: false, bg: '#fff9ec', surface: '#fff0cf', card: '#fffdf7', border: '#f1dca8', text: '#3a2a07', muted: '#76602b', accent: '#c96a00', accentFg: '#1f1200', image: `${glow('100% -10%', '#ffc83d', 0.45, '700px 480px')}, ${glow('0% 110%', '#4cc3e8', 0.2)}` },
  { id: 'autumn', group: 'seasons', dark: true, bg: '#1f1611', surface: '#17100c', card: '#2a1d15', border: '#44301f', text: '#f5e6d3', muted: '#bba58b', accent: '#e8791f', accentFg: '#1a0e05', image: `${glow('90% -10%', '#e8791f', 0.2)}, ${glow('0% 110%', '#b3411a', 0.16)}` },
  { id: 'winter', group: 'seasons', dark: false, bg: '#f3f8fc', surface: '#e7f0f8', card: '#ffffff', border: '#d2e1ee', text: '#12263a', muted: '#4b667e', accent: '#2a6fb0', accentFg: '#ffffff', image: `${glow('90% -10%', '#bfe0ff', 0.7)}, ${glow('0% 110%', '#dfeefb', 0.8)}` },
  { id: 'winter-night', group: 'seasons', dark: true, bg: '#0e1a28', surface: '#0a131e', card: '#162637', border: '#243a52', text: '#e6f1fb', muted: '#9bb4cc', accent: '#8cc8ff', accentFg: '#071524', image: glow('85% -15%', '#8cc8ff', 0.16) },

  /* ---- minecraft ---- */
  { id: 'overworld', group: 'minecraft', dark: true, bg: '#1d1a14', surface: '#15130e', card: '#2a251b', border: '#40372a', text: '#efe8d8', muted: '#b3aa92', accent: '#6abf45', accentFg: '#0e1a08' },
  { id: 'nether', group: 'minecraft', dark: true, bg: '#200c0c', surface: '#170808', card: '#301212', border: '#4b1d1d', text: '#f6dcd2', muted: '#c9988a', accent: '#ff5a36', accentFg: '#1a0502', image: glow('50% 120%', '#ff5a36', 0.18, '1000px 500px') },
  { id: 'end', group: 'minecraft', dark: true, bg: '#0e0a17', surface: '#08050f', card: '#17102a', border: '#2b2047', text: '#eae6f7', muted: '#aaa2ca', accent: '#b57cff', accentFg: '#12081f' },
  { id: 'deep-dark', group: 'minecraft', dark: true, bg: '#0a1214', surface: '#060c0d', card: '#101c1f', border: '#1c3337', text: '#d9f3f0', muted: '#85b5af', accent: '#2ee6d0', accentFg: '#03201c' },
  { id: 'cherry-grove', group: 'minecraft', dark: false, bg: '#fff4f8', surface: '#fde7ef', card: '#ffffff', border: '#f4cfdc', text: '#3a1a26', muted: '#7f4f62', accent: '#c2366f', accentFg: '#ffffff', image: glow('90% -10%', '#ffb7d0', 0.5) },

  /* ---- nature ---- */
  { id: 'forest', group: 'nature', dark: true, bg: '#101713', surface: '#0b110e', card: '#17221b', border: '#26382d', text: '#e4f2e8', muted: '#97b3a0', accent: '#34d399', accentFg: '#04201a' },
  { id: 'ocean', group: 'nature', dark: true, bg: '#0a1a2a', surface: '#07131f', card: '#102639', border: '#1d3b56', text: '#e3f0fb', muted: '#93b2cc', accent: '#38bdf8', accentFg: '#041a2b', image: glow('50% 125%', '#38bdf8', 0.16, '1100px 520px') },
  { id: 'sunset', group: 'nature', dark: true, bg: '#1a1020', surface: '#130a18', card: '#26172d', border: '#3d2547', text: '#f8e8ee', muted: '#c4a1b5', accent: '#ff7a59', accentFg: '#220b05', image: `${glow('50% 125%', '#ff7a59', 0.22, '1100px 520px')}, ${glow('100% -10%', '#8b5cf6', 0.18)}` },
  { id: 'lavender', group: 'nature', dark: false, bg: '#f8f5ff', surface: '#efe9fc', card: '#ffffff', border: '#e0d6f5', text: '#241838', muted: '#645580', accent: '#7c3aed', accentFg: '#ffffff', image: glow('90% -10%', '#c9b3f5', 0.45) },
  { id: 'mint', group: 'nature', dark: false, bg: '#f0faf6', surface: '#e2f4ec', card: '#ffffff', border: '#cde8dc', text: '#10261f', muted: '#4b6a5e', accent: '#0f766e', accentFg: '#ffffff' },

  /* ---- code editors ---- */
  { id: 'nord', group: 'code', dark: true, bg: '#2e3440', surface: '#272c36', card: '#3b4252', border: '#4c566a', text: '#eceff4', muted: '#b4bed0', accent: '#88c0d0', accentFg: '#1f242d' },
  { id: 'dracula', group: 'code', dark: true, bg: '#282a36', surface: '#21222c', card: '#343746', border: '#44475a', text: '#f8f8f2', muted: '#aab0d0', accent: '#bd93f9', accentFg: '#1a1b26' },
  { id: 'gruvbox', group: 'code', dark: true, bg: '#282828', surface: '#1d2021', card: '#32302f', border: '#504945', text: '#ebdbb2', muted: '#b2a58f', accent: '#fabd2f', accentFg: '#1d2021' },
  { id: 'tokyo-night', group: 'code', dark: true, bg: '#1a1b26', surface: '#16161e', card: '#24283b', border: '#3b4261', text: '#c0caf5', muted: '#8f98c4', accent: '#7aa2f7', accentFg: '#10111a' },
  { id: 'catppuccin', group: 'code', dark: true, bg: '#1e1e2e', surface: '#181825', card: '#313244', border: '#45475a', text: '#cdd6f4', muted: '#a1a8c6', accent: '#cba6f7', accentFg: '#1e1e2e' },

  /* ---- for supporters ---- */
  { id: 'aurora', group: 'supporter', dark: true, bg: '#07131a', surface: '#050e13', card: '#0d1f28', border: '#1a3542', text: '#e6f6f3', muted: '#8fb8b0', accent: '#5eead4', accentFg: '#04201c', image: `${glow('15% -10%', '#5eead4', 0.16, '1000px 520px')}, ${glow('90% 0%', '#818cf8', 0.14)}` },
  { id: 'gold', group: 'supporter', dark: true, bg: '#15120a', surface: '#0f0c06', card: '#201b10', border: '#3a3120', text: '#f5ecd6', muted: '#bfae86', accent: '#e8b84a', accentFg: '#1a1204', image: glow('85% -15%', '#e8b84a', 0.14) },
  { id: 'amethyst', group: 'supporter', dark: true, bg: '#140f1f', surface: '#0e0a17', card: '#1e1630', border: '#33274d', text: '#efe9ff', muted: '#b1a4d6', accent: '#c084fc', accentFg: '#1a0b2e', image: glow('80% -10%', '#c084fc', 0.16) },
  { id: 'crimson', group: 'supporter', dark: true, bg: '#160a0c', surface: '#0f0608', card: '#221014', border: '#3d1c22', text: '#f7e6e8', muted: '#c49aa1', accent: '#f43f5e', accentFg: '#22040a', image: glow('50% 120%', '#f43f5e', 0.14, '1100px 520px') },
  { id: 'sakura', group: 'supporter', dark: false, bg: '#fff6f8', surface: '#fdecf1', card: '#ffffff', border: '#f3d2dd', text: '#3b1d28', muted: '#8a5d6c', accent: '#c42d65', accentFg: '#ffffff', image: glow('90% -10%', '#ffb7d0', 0.45) },
  { id: 'newyear', group: 'supporter', dark: true, bg: '#0c1712', surface: '#08110d', card: '#13241c', border: '#24402f', text: '#f2f7ef', muted: '#a6bfae', accent: '#e8b84a', accentFg: '#1a1204', image: `${glow('85% -15%', '#e8b84a', 0.16)}, ${glow('5% 110%', '#d83a3a', 0.16)}` },
  { id: 'halloween', group: 'supporter', dark: true, bg: '#120d16', surface: '#0c0810', card: '#1d1522', border: '#35263d', text: '#f6ecf8', muted: '#b9a6c0', accent: '#ff8a1f', accentFg: '#1f0d00', image: `${glow('90% -10%', '#ff8a1f', 0.18)}, ${glow('0% 110%', '#8b3fd6', 0.16)}` },
  /* ---- the theme of the month (supporters) ---- */
  { id: 'm-frost', group: 'monthly', dark: true, bg: '#0b1420', surface: '#070e17', card: '#122033', border: '#21364f', text: '#eaf4ff', muted: '#9cb4cf', accent: '#a5d8ff', accentFg: '#06131f', image: `${glow('80% -15%', '#a5d8ff', 0.2)}, ${glow('0% 110%', '#e0f2ff', 0.08)}` },
  { id: 'm-valentine', group: 'monthly', dark: true, bg: '#1a0b12', surface: '#12070c', card: '#26111b', border: '#43202f', text: '#fde8f0', muted: '#cf9fb3', accent: '#ff4d8d', accentFg: '#25030f', image: glow('85% -10%', '#ff4d8d', 0.2) },
  { id: 'm-thaw', group: 'monthly', dark: false, bg: '#f2f7f6', surface: '#e5efed', card: '#ffffff', border: '#cfe0dc', text: '#14302a', muted: '#4f6e66', accent: '#1f6f5e', accentFg: '#ffffff', image: glow('90% -10%', '#9fe3cf', 0.45) },
  { id: 'm-bloom', group: 'monthly', dark: false, bg: '#fff8fb', surface: '#fbeef5', card: '#ffffff', border: '#f0d6e4', text: '#3a1830', muted: '#86577a', accent: '#b5339a', accentFg: '#ffffff', image: `${glow('92% -8%', '#f7a8de', 0.4)}, ${glow('0% 108%', '#b8e6a8', 0.35)}` },
  { id: 'm-meadow', group: 'monthly', dark: false, bg: '#f7fbef', surface: '#ecf5dc', card: '#ffffff', border: '#d6e8bb', text: '#22300f', muted: '#5d7140', accent: '#3d6f14', accentFg: '#ffffff', image: glow('50% 120%', '#c6ec8f', 0.45, '1100px 520px') },
  { id: 'm-solstice', group: 'monthly', dark: false, bg: '#fffaf0', surface: '#fff1d6', card: '#ffffff', border: '#f5dfae', text: '#3a2604', muted: '#7d6331', accent: '#a35200', accentFg: '#ffffff', image: glow('100% -10%', '#ffd166', 0.55, '760px 500px') },
  { id: 'm-lagoon', group: 'monthly', dark: true, bg: '#05181c', surface: '#031114', card: '#0a2529', border: '#15404a', text: '#e3fbfb', muted: '#8cc4c6', accent: '#22d3ee', accentFg: '#02191d', image: glow('50% 125%', '#22d3ee', 0.2, '1100px 520px') },
  { id: 'm-starfall', group: 'monthly', dark: true, bg: '#0a0a1c', surface: '#060613', card: '#121330', border: '#25274f', text: '#eceaff', muted: '#a5a3d6', accent: '#fcd34d', accentFg: '#1c1402', image: `${glow('15% -10%', '#6366f1', 0.2, '1000px 520px')}, ${glow('90% 5%', '#fcd34d', 0.1)}` },
  { id: 'm-harvest', group: 'monthly', dark: true, bg: '#1c150a', surface: '#140f06', card: '#271e10', border: '#42331c', text: '#f7ecd7', muted: '#c2ad86', accent: '#e9a23b', accentFg: '#1f1303', image: glow('85% -15%', '#e9a23b', 0.18) },
  { id: 'm-ember', group: 'monthly', dark: true, bg: '#170c08', surface: '#100704', card: '#24120c', border: '#43231a', text: '#fbe9e0', muted: '#cf9f8d', accent: '#ff6b35', accentFg: '#220a02', image: `${glow('50% 120%', '#ff6b35', 0.22, '1100px 520px')}, ${glow('90% -10%', '#b91c1c', 0.12)}` },
  { id: 'm-fog', group: 'monthly', dark: true, bg: '#15171a', surface: '#0f1113', card: '#1d2024', border: '#30353b', text: '#e8ebee', muted: '#a3aab3', accent: '#94a3b8', accentFg: '#0f1113', image: glow('50% -20%', '#cbd5e1', 0.1, '1200px 520px') },
  { id: 'm-lights', group: 'monthly', dark: true, bg: '#0b1410', surface: '#070d0a', card: '#122019', border: '#22392c', text: '#f1f8f3', muted: '#a3bfae', accent: '#f87171', accentFg: '#220606', image: `${glow('10% -10%', '#f87171', 0.16)}, ${glow('90% -10%', '#fbbf24', 0.14)}, ${glow('50% 120%', '#34d399', 0.12)}` }
]

type RGB = [number, number, number]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/* ---------- the supporter's own theme: three choices, the rest is derived ---------- */

export interface CustomTheme {
  dark: boolean
  /** #rrggbb */
  bg: string
  /** #rrggbb: buttons, switches, selection and the glow */
  accent: string
  /** a soft glow of the accent colour behind the content */
  glow: boolean
}
export const DEFAULT_CUSTOM: CustomTheme = { dark: true, bg: '#101418', accent: '#5ac8fa', glow: true }
const HEX = /^#[0-9a-f]{6}$/i
/** Repairs a value from settings.json or the window: unknown fields go, bad colours fall back to the defaults. */
export function cleanCustom(v: unknown): CustomTheme {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<CustomTheme>
  const dark = typeof o.dark === 'boolean' ? o.dark : DEFAULT_CUSTOM.dark
  return {
    dark,
    bg: typeof o.bg === 'string' && HEX.test(o.bg) ? o.bg.toLowerCase() : dark ? DEFAULT_CUSTOM.bg : '#f4f6f8',
    accent: typeof o.accent === 'string' && HEX.test(o.accent) ? o.accent.toLowerCase() : DEFAULT_CUSTOM.accent,
    glow: typeof o.glow === 'boolean' ? o.glow : DEFAULT_CUSTOM.glow
  }
}
const hex = (c: RGB) => '#' + c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('')
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b)
  return hex([lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)])
}
/** Relative luminance, 0 (black) .. 1 (white) */
const lum = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** A short code to share a custom theme: ALT1-D101418-5AC8FA-1 (base, background, accent, glow). */
export function themeCode(c: CustomTheme): string {
  return `ALT1-${c.dark ? 'D' : 'L'}${c.bg.slice(1)}-${c.accent.slice(1)}-${c.glow ? 1 : 0}`.toUpperCase()
}
/** Reads a code from themeCode; spaces and letter case do not matter. Anything else gives undefined. */
export function parseThemeCode(v: string): CustomTheme | undefined {
  const m = /^ALT1-([DL])([0-9A-F]{6})-([0-9A-F]{6})-([01])$/.exec(v.replace(/\s+/g, '').toUpperCase())
  if (!m) return undefined
  return { dark: m[1] === 'D', bg: `#${m[2].toLowerCase()}`, accent: `#${m[3].toLowerCase()}`, glow: m[4] === '1' }
}
/** True when the accent nearly melts into the background of the theme (contrast under 1.8:1): buttons would be hard to see. */
export function accentTooFaint(c: CustomTheme): boolean {
  const a = lum(c.accent), b = lum(customSpec(c).bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 1.8
}
/** Text stays readable whatever the background: a background of the wrong lightness for the base is pulled towards it. */
export function customSpec(c: CustomTheme): Spec {
  const d = c.dark
  const bg = d ? (lum(c.bg) > 0.12 ? mix(c.bg, '#000000', 0.6) : c.bg) : lum(c.bg) < 0.6 ? mix(c.bg, '#ffffff', 0.75) : c.bg
  const text = d ? '#f5f5f7' : '#111114'
  return {
    id: 'custom',
    group: 'supporter',
    dark: d,
    bg,
    surface: mix(bg, d ? '#000000' : '#ffffff', 0.3),
    card: mix(bg, text, d ? 0.06 : 0.04),
    border: mix(bg, text, d ? 0.14 : 0.12),
    text,
    muted: mix(text, bg, d ? 0.42 : 0.4),
    accent: c.accent,
    accentFg: lum(c.accent) > 0.4 ? '#111114' : '#ffffff',
    image: c.glow ? `${glow('85% -10%', c.accent, d ? 0.2 : 0.14)}, ${glow('-10% 110%', c.accent, d ? 0.1 : 0.08, '700px 420px')}` : 'none'
  }
}

export const THEMES: ThemeDef[] = [
  { id: 'system', group: 'base', dark: false },
  { id: 'dark', group: 'base', dark: true },
  { id: 'light', group: 'base', dark: false },
  ...SPECS.map(make),
  make(customSpec(DEFAULT_CUSTOM))
]

const BY_ID = new Map(THEMES.map((t) => [t.id, t]))
/** Rebuilds the 'custom' theme from the settings; the main process and the window both call it when the colours change. */
export function setCustomTheme(c: unknown): void {
  const def = make(customSpec(cleanCustom(c)))
  BY_ID.set('custom', def)
  THEMES[THEMES.findIndex((t) => t.id === 'custom')] = def
}
/** Themes that need a supporter code. */
export const SUPPORTER_THEMES: ReadonlySet<string> = new Set(THEMES.filter((t) => t.group === 'supporter' || t.group === 'monthly').map((t) => t.id))
/** The themes of the month, January first. */
export const MONTHLY_THEMES = THEMES.filter((t) => t.group === 'monthly').map((t) => t.id)
/** The month (0-11) a theme of the month opens in, or -1 for other themes. */
export const themeMonth = (id: string): number => MONTHLY_THEMES.indexOf(id as Theme)
/** A theme of the month opens on the first day of its month and stays open for the rest of the year; others are always open. */
export const themeOpen = (id: string, now = new Date()): boolean => themeMonth(id) <= now.getMonth()
export const themeDef = (id: string): ThemeDef => BY_ID.get(id as Theme) ?? BY_ID.get('dark')!

/* ---------- adjustable transparency of the glass themes ---------- */

export const BACKDROPS = ['auto', 'acrylic', 'mica', 'tabbed'] as const
export type Backdrop = (typeof BACKDROPS)[number]

export const DEFAULT_TRANSPARENCY = 0.7
const TINT: Partial<Record<Theme, { bg: RGB; surface: RGB; card: RGB; cardA: [number, number] }>> = {
  // cardA: card opacity at transparency 0 and at 1
  'glass-dark': { bg: [14, 14, 18], surface: [8, 8, 12], card: [255, 255, 255], cardA: [0.07, 0.07] },
  'glass-light': { bg: [255, 255, 255], surface: [255, 255, 255], card: [255, 255, 255], cardA: [0.85, 0.35] },
  'mica-dark': { bg: [32, 32, 36], surface: [24, 24, 28], card: [255, 255, 255], cardA: [0.06, 0.06] },
  'mica-light': { bg: [243, 243, 247], surface: [235, 235, 241], card: [255, 255, 255], cardA: [0.85, 0.4] }
}
const col = (c: RGB, a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.round(a * 1000) / 1000})`

/** Variables of a theme with the layers' opacity set by the slider: 0 = nearly solid, 1 = as clear as it can be. Other themes ignore it. */
export function themeVars(id: string, transparency: number): ThemeVars | undefined {
  const d = themeDef(id)
  const k = TINT[d.id]
  if (!d.vars || !k) return d.vars
  const t = Math.min(1, Math.max(0, Number.isFinite(transparency) ? transparency : DEFAULT_TRANSPARENCY))
  return { ...d.vars, bg: col(k.bg, lerp(0.96, 0.1, t)), surface: col(k.surface, lerp(0.96, 0.08, t)), card: col(k.card, lerp(k.cardA[0], k.cardA[1], t)) }
}

/** The seasonal effect (falling snow, leaves…) that goes with a seasonal theme. */
export const THEME_SEASON: Partial<Record<Theme, 'winter' | 'autumn' | 'spring' | 'summer'>> = {
  spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter', 'winter-night': 'winter', newyear: 'winter', halloween: 'autumn'
}

/** What the native window needs: Electron's colour scheme, a solid colour for the title bar symbols and the window fill. */
export function nativePalette(id: string, systemDark: boolean, materialSupported: boolean, backdrop: Backdrop = 'auto'): { source: 'system' | 'dark' | 'light'; bg: string; fg: string; material: 'none' | 'acrylic' | 'mica' | 'tabbed' } {
  const t = themeDef(id)
  if (t.id === 'system') return { source: 'system', ...(systemDark ? { bg: '#0b0b0b', fg: '#ffffff' } : { bg: '#ffffff', fg: '#111111' }), material: 'none' }
  if (t.id === 'dark') return { source: 'dark', bg: '#0b0b0b', fg: '#ffffff', material: 'none' }
  if (t.id === 'light') return { source: 'light', bg: '#ffffff', fg: '#111111', material: 'none' }
  const v = t.vars!
  const fg = v.text
  if (t.material && materialSupported) return { source: t.dark ? 'dark' : 'light', bg: '#00000000', fg, material: backdrop === 'auto' ? t.material : backdrop }
  // no backdrop available: paint the window with a solid colour so the translucent layers still look right
  return { source: t.dark ? 'dark' : 'light', bg: t.solid ?? v.bg, fg, material: 'none' }
}
