import { Builder } from './pages/Builder'
import { ThemeStudio } from './pages/ThemeStudio'
import { pageOn, useLook } from './brand'
import { Dock, DockTitle, TopNav } from './components/Layouts'
import { Cosmetics, SupportDialog } from './components/SupportDialogs'
import { cx } from './ui'
import { useEffect, useLayoutEffect } from 'react'
import { AiDock } from './components/AiDock'
import { Intro } from './components/Intro'
import { WhatsNew20 } from './components/WhatsNew20'
import { JoinServerDialog } from './components/JoinServerDialog'
import { InviteOpenDialog } from './components/Invites'
import { BrandNotice, useBrandUpdates } from './components/LauncherHub'
import { PreflightDialog } from './components/PackTools'
import { RemoteInviteDialog } from './components/RemotePlay'
import { QuickSearch } from './components/Library'
import { Seasons } from './components/Seasons'
import { ChangelogDialog, UpdateDialog } from './components/UpdateDialogs'
import { AccountsDialog, LogDialog, SectionTabs, Sidebar, TitleBar, Toasts } from './components/Shell'
import { Home } from './pages/Home'
import { Mods } from './pages/Mods'
import { Packs } from './pages/Packs'
import { Servers } from './pages/Servers'
import { Hosting } from './pages/Hosting'
import { Settings } from './pages/Settings'
import { Skins } from './pages/Skins'
import { Friends } from './pages/Friends'
import { api, useApp } from './state'
import { applyThemeVars } from './theme'
import { applyUserStyle, setOwnTheme, useStudioMode } from './brand'
import { SUPPORTER_THEMES, setCustomTheme, themeDef, themeOpen } from '../../shared/themes'
import { calendarTheme } from '../../shared/season-auto'
import { LaunchSplash } from './components/LaunchSplash'
import { Profile } from './pages/Profile'
import { Forum } from './pages/Forum'
import { setSoundTheme } from './sounds'

// game versions and screenshots live on the packs page as tabs; their old page names open those tabs
const PackVersions = () => <Packs initial="versions" />
const PackShots = () => <Packs initial="shots" />
const PAGES = { builder: Builder, home: Home, versions: PackVersions, mods: Mods, packs: Packs, servers: Servers, hosting: Hosting, friends: Friends, skins: Skins, screenshots: PackShots, settings: Settings, cosmetics: Cosmetics, profile: Profile, forum: Forum, themes: ThemeStudio }

export function App() {
  const { page, settings, supporter, setSettings } = useApp()
  useEffect(() => setSoundTheme(supporter.active ? settings.sounds : 'off'), [supporter.active, settings.sounds])
  // «тема по календарю»: checked at start and when switched on; a theme picked by hand stays until the next start
  useEffect(() => {
    if (!supporter.active || !settings.autoSeason) return
    // «как в системе» has no colours of its own: ask Windows whether it is dark
    const dark = settings.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : themeDef(settings.theme).dark
    const want = calendarTheme(new Date(), dark)
    if (want.theme !== settings.theme || want.season !== settings.season) void setSettings(want)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supporter.active, settings.autoSeason])
  // a supporter theme falls back to dark once the code is gone or expired
  // a supporter's own theme (Мои темы) wears its own dark or light base; the studio shows an unsaved one
  const mine = supporter.active && !api.brand ? settings.myThemes.find((x) => x.id === settings.myTheme) : undefined
  useLayoutEffect(() => setOwnTheme(mine), [mine])
  const studio = useStudioMode()
  const theme = studio ?? mine?.theme ?? ((SUPPORTER_THEMES.has(settings.theme) && !supporter.active) || !themeOpen(settings.theme) ? 'dark' : settings.theme)
  // a section switched off in a made launcher is never shown, whatever asked for it
  const look = useLook()
  useBrandUpdates()
  const Page = PAGES[pageOn(page) ? page : 'home']
  useLayoutEffect(() => {
    setCustomTheme(settings.customTheme)
    applyThemeVars(theme, settings.transparency)
  }, [theme, settings.transparency, settings.customTheme])
  useEffect(() => applyUserStyle(settings.uiStyle), [settings.uiStyle])
  // the thin line Windows 11 draws round the window takes the colour of the window's top edge, so it is not seen
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const probe = document.createElement('div')
      probe.style.background = look.nav === 'top' ? 'var(--surface)' : 'var(--bg)'
      document.body.appendChild(probe)
      const c = getComputedStyle(probe).backgroundColor
      probe.remove()
      const alpha = /^rgba\([^)]*,\s*([0-9.]+)\)$/.exec(c)?.[1]
      if (alpha === undefined || Number(alpha) > 0.15) void api.app.windowEdge(c).catch(() => undefined)
    })
    return () => cancelAnimationFrame(id)
  }, [theme, settings.transparency, settings.customTheme, look.nav])
  return (
    <div className={cx('app-shell flex h-screen bg-bg text-fg', (look.nav === 'top' || look.nav === 'dock') && 'flex-col')} style={{ backgroundImage: 'var(--bg-image)' }}>
      {/* the frame: a sidebar (AppleLauncher), a narrow icon rail, tabs along the top or a dock at the bottom */}
      {(look.nav === 'sidebar' || look.nav === 'rail') && <Sidebar rail={look.nav === 'rail'} />}
      {look.nav === 'top' && <TopNav />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {look.nav === 'dock' ? <DockTitle /> : look.nav !== 'top' && <TitleBar />}
        {/* the page runs on under the title strip and fades out there: no band with a hard edge across the window */}
        <main className={cx('min-h-0 flex-1 overflow-y-auto px-10', look.nav === 'dock' ? 'pb-4' : 'pb-8', look.nav === 'top' ? 'pt-6' : 'under-title -mt-11 pt-11')}>
          {/* a CSS fade-in, keyed by page: with AnimatePresence mode="wait" a quick run of clicks could leave the old page's exit
              unfinished and the new page never mounted (a blank screen until it caught up) */}
          <div key={page} className={cx('mx-auto h-full max-w-[1800px]', settings.animations && 'page-in')}>
            <SectionTabs />
            <Page />
          </div>
        </main>
      </div>
      {look.nav === 'dock' && <Dock />}
      <AccountsDialog />
      <SupportDialog />
      <LogDialog />
      <JoinServerDialog />
      {!api.brand && <InviteOpenDialog />}
      <PreflightDialog />
      <RemoteInviteDialog />
      <QuickSearch />
      <AiDock />
      <UpdateDialog />
      <ChangelogDialog />
      <Seasons />
      <LaunchSplash />
      <Toasts />
      {api.brand && <BrandNotice />}
      {settings.animations && <Intro sound />}
      <WhatsNew20 />
    </div>
  )
}
