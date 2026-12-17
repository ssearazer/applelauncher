import { BookOpen, Blocks, Boxes, Camera, Clock, FileDown, FolderOpen, Gamepad2, Layers, Newspaper, Pencil, Plus, ScrollText, Server, ShieldCheck, Shirt, Sparkles, Zap, type LucideIcon } from 'lucide-react'
import type { HomeSectionId, QuickActionId } from '../../../shared/home-layout'

/** Pictures of the home page sections and of the buttons a player can put into "Quick actions". */
export const SECTION_ICON: Record<HomeSectionId, LucideIcon> = {
  hero: Gamepad2,
  quick: Zap,
  packs: Layers,
  servers: Server,
  news: Newspaper,
  stats: Clock,
  screenshots: Camera
}

export const ACTION_ICON: Record<QuickActionId, LucideIcon> = {
  folder: FolderOpen,
  screenshots: Camera,
  mods: Blocks,
  ai: Sparkles,
  logs: ScrollText,
  verify: ShieldCheck,
  export: FileDown,
  edit: Pencil,
  new: Plus,
  servers: Server,
  packs: Layers,
  versions: Boxes,
  skins: Shirt,
  docs: BookOpen
}

/** The launcher documentation on applelauncher.site, in the interface language. */
export const docsUrl = (lang: 'ru' | 'en') => (lang === 'en' ? 'https://applelauncher.site/docs-en.html' : 'https://applelauncher.site/docs.html')
