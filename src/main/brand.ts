// Imported before everything else: a launcher made in the builder keeps its data in its own folders from the first line on.
import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { normalizeBrand, type Brand } from '../shared/brand'

function load(): Brand | undefined {
  // APPLELAUNCHER_BRAND lets a developer try a brand.json without building
  const file = (!app.isPackaged && process.env.APPLELAUNCHER_BRAND) || (app.isPackaged ? join(process.resourcesPath, 'brand.json') : '')
  if (!file) return undefined
  try {
    const b = normalizeBrand(JSON.parse(readFileSync(file, 'utf8')))
    return b.name ? published(b) : undefined
  } catch {
    return undefined
  }
}

/**
 * 2.1: settings the author published after the build (launcher-hub saves them on a start, they apply on the next).
 * Never another launcher's settings and never another program: the id and base stay what was built.
 */
function published(built: Brand): Brand {
  try {
    const saved = JSON.parse(readFileSync(join(app.getPath('appData'), built.id, 'brand-update.json'), 'utf8')) as { brand?: unknown }
    const b = saved.brand ? normalizeBrand(saved.brand) : undefined
    return b && b.id === built.id && b.base === built.base && b.name ? b : built
  } catch {
    return built
  }
}

export const brand = load()

if (brand) {
  app.setName(brand.name)
  app.setPath('userData', join(app.getPath('appData'), brand.id))
  if (process.platform === 'win32') app.setAppUserModelId(`site.applelauncher.brand.${brand.id}`)
}

/** The game folder of a made launcher, apart from AppleLauncher's own. */
export const brandGameDir = (): string | undefined => (brand ? join(app.getPath('appData'), `.${brand.id}`) : undefined)
