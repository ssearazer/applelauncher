import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Api } from '../../preload/index'
import type { Server } from '../../shared/servers'
import type { Account, ChangelogEntry, Instance, JobState, LaunchState, PackIssue, Settings, ShareImportResult } from '../../shared/types'
import { makeT, type T } from './i18n'
import { cue } from './sounds'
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

export type Page = 'home' | 'versions' | 'mods' | 'packs' | 'servers' | 'hosting' | 'friends' | 'skins' | 'screenshots' | 'settings' | 'cosmetics' | 'profile' | 'forum' | 'builder' | 'themes'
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
  dialogs: { accounts: boolean; logs: boolean; setAccounts: (v: boolean) => void; setLogs: (v: boolean) => void; support?: 'perks'; setSupport: (v?: 'perks') => void }
  /** whether a valid supporter code is active (checked in the main process) */
  supporter: SupporterState & { reload: () => Promise<void> }
  /** the window that asks which profile to join a server with (rendered once, opened from the Servers page and the home page) */
  join: { serverId?: string; open: (serverId: string) => void; close: () => void }
  /** home page edit mode: started from Settings, left with Save or Cancel */
  homeEdit: { active: boolean; set: (v: boolean) => void }
  /** the quick check of a modded pack before it starts: true to go on; problems are shown and the player decides */
  preflight: (inst: Instance) => Promise<boolean>
  preflightAsk?: { inst: Instance; issues: PackIssue[]; answer: (go: boolean) => void }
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
  const [support, setSupport] = useState<'perks'>()
  const [offer, setOffer] = useState<{ version: string }>()
  const [changelog, setChangelog] = useState<ChangelogEntry[]>([])
  const [supporter, setSupporter] = useState<SupporterState>({ active: false, reason: 'none' })
  const reloadSupporter = useCallback(async () => setSupporter(await api.supporter.status()), [])
  const seq = useRef(0)

  const toast = useCallback(function show(text: string, kind: Toast['kind'] = 'info') {
    // while the launch animation plays alone (transparent theme) the page is hidden: hold the message until it ends
    if (document.documentElement.dataset.intro) return void setTimeout(() => show(text, kind), 250)
    const id = ++seq.current
    setToasts((t) => [...t, { id, text, kind }])
    if (kind === 'error') cue('error')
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
  // a made launcher's first start adds its server and profile in the background
  useEffect(() => api.builder.onReady(() => void Promise.all([reloadInstances(), reloadServers()])), [reloadInstances, reloadServers])

  useEffect(() => {
    void api.settings.get().then(setLocal)
    void reloadSupporter()
    void reloadInstances()
    void reloadAccounts()
    void reloadServers()
    void api.launch.state().then(setLaunch)
    let prev: LaunchState['phase'] = 'idle'
    const offState = api.launch.onState((s) => {
      setLaunch(s)
      if ((prev === 'idle' || prev === 'error') && s.phase !== 'idle' && s.phase !== 'error' && s.phase !== 'running') cue('start')
      if (s.phase === 'running' && prev !== 'running') cue('ready')
      if (s.phase === 'error' && prev !== 'error') cue('error')
      prev = s.phase
      if (s.phase === 'idle' || s.phase === 'error') void reloadInstances()
      // joining a server remembers it as the last one; the list shows it once the game is up
      if (s.phase === 'running') {
        void reloadServers()
        // the main process has just written the launch to the history ("Recent")
        void api.settings.get().then(setLocal)
      }
    })
    const offJob = api.app.onJob((j) => {
      if (j.done && !j.error) cue('done')
      setJobs((all) => ({ ...all, [j.id]: j }))
    })
    // a new version found at startup: ask the player instead of installing anything by itself
    const offUpdate = api.app.onUpdate((u) => u.status === 'available' && setOffer({ version: u.version }))
    // first launch after an update: show what changed (a failed or empty answer simply shows nothing)
    api.app.changelog().then((e) => e.length && setChangelog(e), () => undefined)
    api.app.startPage().then((p) => p && go(p), () => undefined)
    return () => {
      offState()
      offJob()
      offUpdate()
    }
  }, [reloadInstances, reloadAccounts, reloadServers, reloadSupporter, toast, go])
  // AppleLauncher already open when the installer finishes with "Make my own launcher"
  useEffect(() => api.app.onOpenPage((p) => go(p)), [go])

  const setSettings = useCallback(
    async (p: Partial<Settings>) => {
      const next = await attempt(() => api.settings.set(p))
      if (next) setLocal(next)
    },
    [attempt]
  )

  const t = useMemo(() => makeT(settings?.language ?? 'ru'), [settings?.language])

  const [preflightAsk, setPreflightAsk] = useState<Ctx['preflightAsk']>()
  // a pack the player chose to start anyway is not checked again until the launcher restarts
  const preflightSkip = useRef(new Set<string>())
  const preflight = useCallback(async (inst: Instance) => {
    if (inst.loader === 'vanilla' || preflightSkip.current.has(inst.id)) return true
    // the check never holds up the game for long: a slow network means no check this time
    const issues = await Promise.race([api.mods.check(inst.id).catch(() => [] as PackIssue[]), new Promise<PackIssue[]>((r) => setTimeout(() => r([]), 6000))])
    if (!issues.length) return true
    return new Promise<boolean>((resolve) =>
      setPreflightAsk({ inst, issues, answer: (go) => { setPreflightAsk(undefined); if (go) preflightSkip.current.add(inst.id); resolve(go) } })
    )
  }, [])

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
        supporter: { ...supporter, reload: async () => { await reloadSupporter(); setLocal(await api.settings.get()) } },
        join: { serverId: joinId, open: setJoinId, close: () => setJoinId(undefined) },
        homeEdit: { active: homeEditing, set: setHomeEditing },
        preflight, preflightAsk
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
