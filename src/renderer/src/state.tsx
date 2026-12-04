import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Api } from '../../preload/index'
import type { Server } from '../../shared/servers'
import type { Account, ChangelogEntry, Instance, JobState, LaunchState, Settings, ShareImportResult } from '../../shared/types'
import { makeT, type T } from './i18n'
import type { SupporterState } from '../../shared/supporter'

declare global {
  interface Window { api: Api }
}
export const api = window.api

/** One line about an imported shared pack: what was installed and what was not. */
export function shareSummary(t: T, r: ShareImportResult): string {
  const parts = [t('share.done', { name: r.instance.name, mods: r.mods })]
  if (r.substituted.length) parts.push(t('share.substituted', { n: r.substituted.length }))
  if (r.skipped.length) parts.push(t('share.failed', { n: r.skipped.length, names: r.skipped.slice(0, 3).join(', ') }))
  return parts.join(' ')
}

export type Page = 'home' | 'versions' | 'mods' | 'packs' | 'servers' | 'skins' | 'settings' | 'admin'
export interface Toast { id: number; text: string; kind: 'info' | 'error' }

interface Ctx {
  settings: Settings
  setSettings: (p: Partial<Settings>) => Promise<void>
  instances: Instance[]
  reloadInstances: () => Promise<void>
  selected?: Instance
  servers: Server[]
  reloadServers: () => Promise<void>
  accounts: Account[]
  reloadAccounts: () => Promise<void>
  account?: Account
  launch: LaunchState
  jobs: Record<string, JobState>
  page: Page
  go: (p: Page) => void
  toast: (text: string, kind?: Toast['kind']) => void
  toasts: Toast[]
  /** run an action and turn a failure into an error toast */
  attempt: <R>(fn: () => Promise<R>) => Promise<R | undefined>
  t: T
  /** a found update the player is being asked about, and the release notes shown after an update */
  update: { offer?: { version: string }; setOffer: (o?: { version: string }) => void; changelog: ChangelogEntry[]; closeChangelog: () => void }
  dialogs: { accounts: boolean; logs: boolean; setAccounts: (v: boolean) => void; setLogs: (v: boolean) => void; support?: 'perks' | 'cosmetics'; setSupport: (v?: 'perks' | 'cosmetics') => void }
  /** whether a valid supporter code is active (checked in the main process) */
  supporter: SupporterState & { reload: () => Promise<void> }
  /** the developer's admin panel: available only with a saved admin session (main/admin.ts) */
  admin: { available: boolean; signedIn: boolean; bot?: string; reload: () => Promise<void> }
  /** the window that asks which profile to join a server with (rendered once, opened from the Servers page and the home page) */
  join: { serverId?: string; open: (serverId: string) => void; close: () => void }
  /** home page edit mode: started from Settings, left with Save or Cancel */
  homeEdit: { active: boolean; set: (v: boolean) => void }
}

const AppCtx = createContext<Ctx>(null as never)
export const useApp = () => useContext(AppCtx)

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setLocal] = useState<Settings>()
  const [instances, setInstances] = useState<Instance[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const [servers, setServers] = useState<Server[]>([])
  const [joinId, setJoinId] = useState<string>()
  const [homeEditing, setHomeEditing] = useState(false)
  const [page, setPage] = useState<Page>('home')
  // leaving the home page while editing it throws the unsaved draft away
  const go = useCallback((p: Page) => {
    setPage(p)
    if (p !== 'home') setHomeEditing(false)
  }, [])
  const [launch, setLaunch] = useState<LaunchState>({ phase: 'idle' })
  const [jobs, setJobs] = useState<Record<string, JobState>>({})
  const [toasts, setToasts] = useState<Toast[]>([])
  const [accountsOpen, setAccountsOpen] = useState(false)
  const [logsOpen, setLogsOpen] = useState(false)
  const [support, setSupport] = useState<'perks' | 'cosmetics'>()
  const [offer, setOffer] = useState<{ version: string }>()
  const [changelog, setChangelog] = useState<ChangelogEntry[]>([])
  const [supporter, setSupporter] = useState<SupporterState>({ active: false, reason: 'none' })
  const [adminState, setAdminState] = useState<{ available: boolean; signedIn: boolean; bot?: string }>({ available: false, signedIn: false })
  const reloadAdmin = useCallback(async () => setAdminState(await api.admin.status()), [])
  const reloadSupporter = useCallback(async () => setSupporter(await api.supporter.status()), [])
  const seq = useRef(0)

  const toast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = ++seq.current
    setToasts((t) => [...t, { id, text, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500)
  }, [])
  const attempt = useCallback(
    async <R,>(fn: () => Promise<R>) => {
      try {
        return await fn()
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), 'error')
        return undefined
      }
    },
    [toast]
  )

  const reloadInstances = useCallback(async () => setInstances(await api.instances.list()), [])
  const reloadAccounts = useCallback(async () => setAccounts(await api.accounts.list()), [])
  const reloadServers = useCallback(async () => setServers(await api.servers.list()), [])

  useEffect(() => {
    void api.settings.get().then(setLocal)
    void reloadSupporter()
    void reloadAdmin()
    void reloadInstances()
    void reloadAccounts()
    void reloadServers()
    void api.launch.state().then(setLaunch)
    const offState = api.launch.onState((s) => {
      setLaunch(s)
      if (s.phase === 'idle' || s.phase === 'error') void reloadInstances()
      // joining a server remembers it as the last one; the list shows it once the game is up
      if (s.phase === 'running') {
        void reloadServers()
        // the main process has just written the launch to the history ("Recent")
        void api.settings.get().then(setLocal)
      }
    })
    const offJob = api.app.onJob((j) => setJobs((all) => ({ ...all, [j.id]: j })))
    // a new version found at startup: ask the player instead of installing anything by itself
    const offUpdate = api.app.onUpdate((u) => u.status === 'available' && setOffer({ version: u.version }))
    // first launch after an update: show what changed (a failed or empty answer simply shows nothing)
    api.app.changelog().then((e) => e.length && setChangelog(e), () => undefined)
    return () => {
      offState()
      offJob()
      offUpdate()
    }
  }, [reloadInstances, reloadAccounts, reloadServers, reloadSupporter, reloadAdmin, toast])

  const setSettings = useCallback(
    async (p: Partial<Settings>) => {
      const next = await attempt(() => api.settings.set(p))
      if (next) setLocal(next)
    },
    [attempt]
  )

  const t = useMemo(() => makeT(settings?.language ?? 'ru'), [settings?.language])

  // a pack opened by double-clicking an .applepack file: the launcher imported it, now say so
  useEffect(
    () =>
      api.share.onImported((r) => {
        if (!r.ok) return toast(r.error, 'error')
        void (async () => {
          await reloadInstances()
          await setSettings({ selectedInstance: r.result.instance.id })
          go('packs')
          toast(shareSummary(t, r.result))
        })()
      }),
    [t, toast, reloadInstances, setSettings]
  )

  if (!settings) return null
  const selected = instances.find((i) => i.id === settings.selectedInstance) ?? instances[0]
  const account = accounts.find((a) => a.id === settings.selectedAccount) ?? accounts[0]

  return (
    <AppCtx.Provider
      value={{
        settings, setSettings, instances, reloadInstances, selected, servers, reloadServers, accounts, reloadAccounts, account, launch, jobs,
        page, go, toast, toasts, attempt, t,
        update: { offer, setOffer, changelog, closeChangelog: () => setChangelog([]) },
        dialogs: { accounts: accountsOpen, logs: logsOpen, setAccounts: setAccountsOpen, setLogs: setLogsOpen, support, setSupport },
        admin: { ...adminState, reload: reloadAdmin },
        supporter: { ...supporter, reload: async () => { await reloadSupporter(); setLocal(await api.settings.get()) } },
        join: { serverId: joinId, open: setJoinId, close: () => setJoinId(undefined) },
        homeEdit: { active: homeEditing, set: setHomeEditing }
      }}
    >
      {children}
    </AppCtx.Provider>
  )
}

export const formatBytes = (n: number) => {
  if (n < 1024) return `${n} Б`
  const u = ['КБ', 'МБ', 'ГБ']
  let i = -1
  do {
    n /= 1024
    i++
  } while (n >= 1024 && i < u.length - 1)
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`
}

export { javaFor } from '../../shared/pure'
