import { CosmeticsDialog, SupportDialog } from './components/SupportDialogs'
import { AnimatePresence, motion } from 'framer-motion'
import { useLayoutEffect } from 'react'
import { AiDock } from './components/AiDock'
import { Intro } from './components/Intro'
import { JoinServerDialog } from './components/JoinServerDialog'
import { QuickSearch } from './components/Library'
import { Seasons } from './components/Seasons'
import { ChangelogDialog, UpdateDialog } from './components/UpdateDialogs'
import { AccountsDialog, LogDialog, Sidebar, TitleBar, Toasts } from './components/Shell'
import { Admin } from './pages/Admin'
import { Home } from './pages/Home'
import { Mods } from './pages/Mods'
import { Packs } from './pages/Packs'
import { Servers } from './pages/Servers'
import { Settings } from './pages/Settings'
import { Skins } from './pages/Skins'
import { Versions } from './pages/Versions'
import { useApp } from './state'
import { applyThemeVars } from './theme'
import { SUPPORTER_THEMES } from '../../shared/themes'

const PAGES = { admin: Admin, home: Home, versions: Versions, mods: Mods, packs: Packs, servers: Servers, skins: Skins, settings: Settings }

export function App() {
  const { page, settings, supporter } = useApp()
  // a supporter theme falls back to dark once the code is gone or expired
  const theme = SUPPORTER_THEMES.has(settings.theme) && !supporter.active ? 'dark' : settings.theme
  const Page = PAGES[page]
  useLayoutEffect(() => applyThemeVars(theme, settings.transparency), [theme, settings.transparency])
  return (
    <div className="app-shell flex h-screen bg-bg text-fg" style={{ backgroundImage: 'var(--bg-image)' }}>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TitleBar />
        <main className="min-h-0 flex-1 overflow-y-auto px-10 pb-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={page} className="mx-auto h-full max-w-[1040px]" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
              <Page />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <AccountsDialog />
      <SupportDialog />
      <CosmeticsDialog />
      <LogDialog />
      <JoinServerDialog />
      <QuickSearch />
      <AiDock />
      <UpdateDialog />
      <ChangelogDialog />
      <Seasons />
      <Toasts />
      {settings.animations && <Intro sound />}
    </div>
  )
}
