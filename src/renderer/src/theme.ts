import { themeDef, themeVars, type ThemeVars } from '../../shared/themes'

const CSS: Record<keyof ThemeVars, string> = {
  bg: '--bg', surface: '--surface', card: '--card', border: '--border', text: '--text', muted: '--muted',
  hover: '--hover', press: '--press', glass: '--glass', shadow: '--shadow', shadowPop: '--shadow-pop',
  accent: '--accent', accentFg: '--accent-fg', image: '--bg-image'
}

/** Puts a theme on <html>. dark/light/system carry no variables: removing ours hands control back to styles.css. */
export function applyThemeVars(id: string, transparency: number): void {
  const root = document.documentElement
  const t = themeDef(id)
  for (const prop of Object.values(CSS)) root.style.removeProperty(prop)
  root.style.removeProperty('color-scheme')
  root.dataset.theme = t.id
  if (t.material) root.dataset.glass = '1'
  else delete root.dataset.glass
  const vars = themeVars(id, transparency)
  if (!vars) return
  for (const [k, prop] of Object.entries(CSS)) root.style.setProperty(prop, vars[k as keyof ThemeVars])
  // on glass themes the page must not paint a dark/light canvas of its own (it would hide the window's backdrop); scrollbars are custom, so nothing depends on it
  root.style.setProperty('color-scheme', t.material ? 'normal' : t.dark ? 'dark' : 'light')
}
