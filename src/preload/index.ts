import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type {
  CloudInfo,
  CloudRestore,
  CloudRestoreResult,
  ChatEntry,
  ChatMessage,
  ChatPage,
  FriendsView,
  SiteProfile,
  ForumAuthor,
  ForumSection,
  ForumTopic,
  ForumTopicView,
  OwnProfile,
  PublicUser,
  BoostPlan, ContentFile, ContentKind, GameSession, MarketItem, PackIssue, WardrobeSkin,
  Account, AiBuildResult, ChangelogEntry, AiFixResult, AiPlan, AiStep, InstalledVersion, Instance, JobState, LaunchState, Loader, McVersion, ModFile, ModrinthHit, ModSource, ModDetails, ModVersion, ModUpdate, ModUpdateResult, Snapshot, CrashDiagnosis, PackIcon, SearchFilters, CatalogCategory, Settings, UpdateInfo, ShareExport, ShareImportResult, ScreenshotItem, SiteAccount, PromoBanner, Poll, GalleryItem, WorldInfo, WorldBackup, LinkImport,
  CloudWorld
} from '../shared/types'
import type { Server, ServerStatus } from '../shared/servers'
import type { CoreBuild, CoreId, CreateInput, HostAddon, HostBackup, HostInfo, HostLog, HostStatus, HostSample, HostSchedule, HostedServer, PlayerLists, RuleId, RulesState, ServerWorld, WorldType } from '../shared/hosting'
import type { SupporterState } from '../shared/supporter'
import type { Brand } from '../shared/brand'
import type { HubLauncher, HubPage, BrandCheck, HubManage } from '../main/launcher-hub'
type Managed = HubLauncher & { manage: HubManage }
import type { InviteInfo, MyInvite } from '../main/invites'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }
async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const r = (await ipcRenderer.invoke(channel, ...args)) as Result<T>
  if (!r.ok) throw new Error(r.error)
  return r.value
}
function on<T>(channel: string, cb: (v: T) => void): () => void {
  const fn = (_e: IpcRendererEvent, v: T) => cb(v)
  ipcRenderer.on(channel, fn)
  return () => ipcRenderer.removeListener(channel, fn)
}

// a launcher made in the builder: its brand, read once before the page starts (null in AppleLauncher itself)
const brand = ipcRenderer.sendSync('brand:get') as (Brand & { icon?: string }) | null

const api = {
  brand,
  builder: {
    can: () => call<{ ok: boolean; reason?: string }>('builder:can'),
    pickIcon: () => call<string | undefined>('builder:pickIcon'),
    pickBackground: () => call<string | undefined>('builder:pickBackground'),
    build: (b: Brand, icon?: string) => call<{ dir: string; exe: string; zip: string; source?: string }>('builder:build', b, icon),
    outDir: () => call<{ path: string; custom: boolean }>('builder:outDir'),
    pickOut: () => call<{ path: string; custom: boolean }>('builder:pickOut'),
    resetOut: () => call<{ path: string; custom: boolean }>('builder:resetOut'),
    openFolder: (path: string) => call<void>('builder:openFolder', path),
    show: (path: string) => call<void>('builder:show', path),
    run: (exe: string) => call<void>('builder:run', exe),
    canUninstall: () => call<boolean>('builder:canUninstall'),
    uninstall: () => call<boolean>('builder:uninstall'),
    save: (b: Brand, icon?: string) => call<boolean>('builder:save', b, icon),
    load: () => call<{ brand: Brand; icon?: string } | undefined>('builder:load'),
    play: (mode?: string) => call<void>('brand:play', mode),
    /** the made launcher's server (or the chosen mode's): online, players */
    status: (mode?: string) => call<ServerStatus | undefined>('brand:status', mode),
    onReady: (cb: () => void) => on('brand:ready', cb)
  },
  // 2.1: made launchers on applelauncher.site
  hub: {
    mine: () => call<{ items: HubLauncher[] }>('hub:mine'),
    remove: (slug: string) => call<{ ok: true }>('hub:remove', slug),
    catalog: (q: { q?: string; sort?: 'popular' | 'new'; page?: number }) => call<HubPage>('hub:catalog', q),
    open: (slug: string) => call<void>('hub:open', slug),
    publish: (input: { brand: Brand; icon?: string; about: string; listed: boolean; zip?: string; beta?: boolean }) => call<HubLauncher>('hub:publish', input),
    news: (slug: string, text: string, bot: boolean) => call<Managed>('hub:news', slug, text, bot),
    newsRemove: (slug: string, id: number) => call<Managed>('hub:newsRemove', slug, id),
    notice: (slug: string, text: string, bot: boolean) => call<Managed>('hub:notice', slug, text, bot),
    rollback: (slug: string, rev: number) => call<Managed>('hub:rollback', slug, rev),
    promote: (slug: string) => call<Managed>('hub:promote', slug),
    team: (slug: string, nick: string, remove: boolean) => call<Managed>('hub:team', slug, nick, remove),
    bot: (slug: string, token: string) => call<Managed>('hub:bot', slug, token),
    botRemove: (slug: string) => call<Managed>('hub:botRemove', slug),
    source: (slug: string) => call<{ brand: Brand; icon?: string; about: string; listed: boolean }>('hub:source', slug),
    noticeSeen: (id: number) => call<void>('hub:noticeSeen', id),
    setBeta: (code: string) => call<void>('hub:setBeta', code),
    /** inside a made launcher: did the author publish something new */
    check: () => call<BrandCheck | undefined>('hub:check')
  },
  // 2.1: server invite links
  invites: {
    info: (code: string) => call<InviteInfo>('invites:info', code),
    mine: () => call<{ items: MyInvite[] }>('invites:mine'),
    remove: (code: string) => call<{ ok: true }>('invites:remove', code),
    create: (input: { name: string; address: string; pack?: number; minecraft?: string; about?: string }) => call<{ code: string; link: string }>('invites:create', input),
    join: (code: string) => call<{ instanceId: string }>('invites:join', code),
    startCode: () => call<string | undefined>('app:startInvite'),
    onOpen: (cb: (code: string) => void) => on('invite:open', cb)
  },
  settings: {
    get: () => call<Settings>('settings:get'),
    set: (patch: Partial<Settings>) => call<Settings>('settings:set', patch)
  },
  instances: {
    list: () => call<Instance[]>('instances:list'),
    create: (i: { name: string; minecraft: string; loader: Loader; loaderVersion?: string; icon?: PackIcon }) => call<Instance>('instances:create', i),
    iconFromFile: () => call<string | undefined>('instances:iconFromFile'),
    iconFromMod: (id: string, skip?: string) => call<{ image: string; title: string }>('instances:iconFromMod', id, ...(skip ? [skip] : [])),
    update: (id: string, patch: Partial<Pick<Instance, 'name' | 'memory' | 'javaPath' | 'jvmArgs' | 'icon' | 'iconImage' | 'iconSource'>>) => call<Instance>('instances:update', id, patch),
    recommendMemory: (id: string) => call<{ ram: number; mods: number; memory: number }>('instances:recommendMemory', id),
    remove: (id: string, deleteFiles: boolean) => call<void>('instances:remove', id, deleteFiles),
    open: (id: string) => call<string>('instances:open', id),
    size: (id: string) => call<number>('instances:size', id),
    shortcut: (id: string) => call<string>('instances:shortcut', id),
    importPack: (kind: 'archive' | 'prism' | 'tlauncher') => call<Instance | undefined>('instances:import', kind),
    importLink: (url: string) => call<LinkImport>('instances:importLink', url),
    installPack: (projectId: string) => call<Instance>('instances:installPack', projectId),
    exportPack: (id: string) => call<boolean>('instances:export', id)
  },
  share: {
    copy: (text: string) => call<boolean>('share:copy', text),
    code: (id: string) => call<ShareExport>('share:code', id),
    saveFile: (id: string) => call<boolean>('share:saveFile', id),
    importCode: (text: string) => call<ShareImportResult>('share:importCode', text),
    importFile: () => call<ShareImportResult | undefined>('share:importFile'),
    // a pack opened by double-clicking an .applepack file
    onImported: (cb: (r: { ok: true; result: ShareImportResult } | { ok: false; error: string }) => void) => on('share:imported', cb)
  },
  versions: {
    minecraft: () => call<McVersion[]>('versions:minecraft'),
    loaders: (loader: Loader, mc: string) => call<string[]>('versions:loaders', loader, mc),
    installed: () => call<InstalledVersion[]>('versions:installed'),
    remove: (id: string) => call<void>('versions:remove', id)
  },
  launch: {
    // with a server id the game joins that server as soon as it starts
    start: (id: string, serverId?: string) => call<void>('launch:start', id, ...(serverId ? [serverId] : [])),
    // cancelling must never show an error: if the game already stopped there is nothing left to cancel
    cancel: () => call<void>('launch:cancel').catch(() => undefined),
    close: () => call<void>('launch:close'),
    verify: (id: string) => call<void>('launch:verify', id),
    state: () => call<LaunchState>('launch:state'),
    logs: () => call<string[]>('launch:logs'),
    onState: (cb: (s: LaunchState) => void) => on('launch:state', cb),
    onLog: (cb: (line: string) => void) => on('log', cb)
  },
  server: {
    rules: (id: string) => call<RulesState>('server:rules', id),
    setRule: (id: string, rule: RuleId, value: boolean | number) => call<void>('server:setRule', id, rule, value),
    time: (id: string, t: 'morning' | 'day' | 'evening' | 'night') => call<void>('server:time', id, t),
    weather: (id: string, w: 'clear' | 'rain' | 'thunder') => call<void>('server:weather', id, w),
    lists: (id: string) => call<PlayerLists>('server:lists', id),
    listAdd: (id: string, kind: 'ops' | 'whitelist' | 'bans', name: string) => call<PlayerLists>('server:listAdd', id, kind, name),
    listRemove: (id: string, kind: 'ops' | 'whitelist' | 'bans', name: string) => call<PlayerLists>('server:listRemove', id, kind, name),
    whitelist: (id: string, on: boolean) => call<PlayerLists>('server:whitelist', id, on),
    schedule: (id: string, sc: HostSchedule) => call<HostedServer>('server:schedule', id, sc),
    worlds: (id: string) => call<ServerWorld[]>('server:worlds', id),
    useWorld: (id: string, name: string) => call<void>('server:useWorld', id, name),
    newWorld: (id: string, p: { name: string; seed: string; type: WorldType }) => call<void>('server:newWorld', id, p),
    removeWorld: (id: string, name: string) => call<void>('server:removeWorld', id, name),
    exportWorld: (id: string, name: string) => call<boolean>('server:exportWorld', id, name),
    importWorld: (id: string, path?: string) => call<string | undefined>('server:importWorld', id, path),
    singleWorlds: () => call<{ instance: string; instanceName: string; world: string; modified: number }[]>('server:singleWorlds'),
    importSingle: (id: string, instance: string, world: string) => call<string>('server:importSingle', id, instance, world),
    load: (id: string) => call<HostSample[]>('server:load', id),
    playtime: (id: string) => call<Record<string, number>>('server:playtime', id),
    remember: (e: { key: string; chat: number; title: string; at: number }) => call<void>('server:remember', e),
    forget: (key: string) => call<void>('server:forget', key),
    event: (id: string, chats: number[], title: string, at: number, autostart: boolean) => call<{ invite: boolean }>('server:event', id, chats, title, at, autostart),
    pathOf: (f: File) => webUtils.getPathForFile(f)
  },
  hosting: {
    list: () => call<HostedServer[]>('hosting:list'),
    statuses: () => call<HostStatus[]>('hosting:statuses'),
    info: () => call<HostInfo>('hosting:info'),
    versions: (core: CoreId) => call<string[]>('hosting:versions', core),
    builds: (core: CoreId, mc: string) => call<CoreBuild[]>('hosting:builds', core, mc),
    create: (input: CreateInput & { eula: true }) => call<HostedServer>('hosting:create', input),
    start: (id: string) => call<void>('hosting:start', id),
    stop: (id: string) => call<void>('hosting:stop', id),
    restart: (id: string) => call<void>('hosting:restart', id),
    command: (id: string, text: string) => call<void>('hosting:command', id, text),
    log: (id: string) => call<string[]>('hosting:log', id),
    update: (id: string, patch: { name?: string; memory?: number; port?: number }) => call<HostedServer>('hosting:update', id, patch),
    properties: (id: string) => call<Record<string, string>>('hosting:properties', id),
    setProperties: (id: string, patch: Record<string, string>) => call<Record<string, string>>('hosting:setProperties', id, patch),
    remove: (id: string) => call<void>('hosting:remove', id),
    open: (id: string) => call<string>('hosting:open', id),
    searchAddons: (id: string, kind: 'mods' | 'plugins', query: string, offset: number, category?: string) =>
      call<{ hits: { id: string; slug: string; title: string; description: string; icon?: string; downloads: number; author: string }[]; total: number }>('hosting:searchAddons', id, kind, query, offset, category),
    installAddon: (id: string, kind: 'mods' | 'plugins', project: string) => call<string[]>('hosting:installAddon', id, kind, project),
    addons: (id: string) => call<(HostAddon & { project?: string })[]>('hosting:addons', id),
    toggleAddon: (id: string, kind: 'mods' | 'plugins', file: string) => call<void>('hosting:toggleAddon', id, kind, file),
    removeAddon: (id: string, kind: 'mods' | 'plugins', file: string) => call<void>('hosting:removeAddon', id, kind, file),
    backups: (id: string) => call<HostBackup[]>('hosting:backups', id),
    backup: (id: string) => call<HostBackup>('hosting:backup', id),
    restore: (id: string, backup: string) => call<void>('hosting:restore', id, backup),
    removeBackup: (id: string, backup: string) => call<void>('hosting:removeBackup', id, backup),
    playitStatus: () => call<{ linked: boolean; running: boolean }>('hosting:playitStatus'),
    /** opens playit.gg in the browser and resolves once the player approved it there */
    playitLink: () => call<boolean>('hosting:playitLink'),
    playitCancel: () => call<void>('hosting:playitCancel'),
    playitUnlink: () => call<void>('hosting:playitUnlink'),
    setPlayit: (id: string, on: boolean) => call<HostedServer>('hosting:setPlayit', id, on),
    /** builds the client pack for this server, starts the server if needed and joins it */
    play: (id: string) => call<{ instanceId: string; skipped: string[] }>('hosting:play', id),
    send: (id: string, chat: number) => call<ChatMessage>('hosting:send', id, chat),
    reach: (address: string) => call<ServerStatus>('hosting:reach', address),
    onLog: (cb: (l: HostLog) => void) => on('hosting:log', cb),
    onStatus: (cb: (s: HostStatus) => void) => on('hosting:status', cb)
  },
  servers: {
    list: () => call<Server[]>('servers:list'),
    add: (s: { name: string; address: string }) => call<Server>('servers:add', s),
    update: (id: string, patch: { name?: string; address?: string }) => call<Server>('servers:update', id, patch),
    remove: (id: string) => call<void>('servers:remove', id),
    status: (id: string) => call<ServerStatus>('servers:status', id)
  },
  screenshots: {
    list: (count: number) => call<ScreenshotItem[]>('screenshots:list', count),
    open: (instanceId: string, file: string) => call<string>('screenshots:open', instanceId, file),
    folder: (instanceId: string) => call<string>('screenshots:folder', instanceId)
  },
  /** opening a single-player world to friends (the e4mc mod) */
  world: {
    status: () => call<{ running: null } | { running: string; name: string; vanilla: boolean; ready: boolean }>('world:status'),
    prepare: (instanceId: string) => call<boolean>('world:prepare', instanceId)
  },
  worlds: {
    list: (instanceId: string) => call<WorldInfo[]>('worlds:list', instanceId),
    backup: (instanceId: string, world: string) => call<WorldBackup>('worlds:backup', instanceId, world),
    restore: (instanceId: string, world: string, backup: string) => call<void>('worlds:restore', instanceId, world, backup),
    remove: (instanceId: string, world: string, backup: string) => call<void>('worlds:remove', instanceId, world, backup),
    cloudList: () => call<{ worlds: CloudWorld[]; slots: number }>('worlds:cloudList'),
    cloudUpload: (instanceId: string, world: string) => call<CloudWorld>('worlds:cloudUpload', instanceId, world),
    cloudRestore: (instanceId: string, id: string, world: string) => call<void>('worlds:cloudRestore', instanceId, id, world),
    cloudRemove: (id: string) => call<void>('worlds:cloudRemove', id)
  },
  gallery: {
    list: () => call<GalleryItem[]>('gallery:list'),
    thumb: (instanceId: string, file: string) => call<string>('gallery:thumb', instanceId, file),
    full: (instanceId: string, file: string) => call<string>('gallery:full', instanceId, file),
    copy: (instanceId: string, file: string) => call<boolean>('gallery:copy', instanceId, file),
    toChat: (instanceId: string, file: string, chat: number, text: string) => call<ChatMessage>('gallery:toChat', instanceId, file, chat, text),
    tags: (instanceId: string, file: string, tags: string[]) => call<string[]>('gallery:tags', instanceId, file, tags),
    remove: (instanceId: string, file: string) => call<void>('gallery:remove', instanceId, file),
    telegram: (instanceId: string, file: string, caption: string) => call<void>('gallery:telegram', instanceId, file, caption)
  },
  accounts: {
    list: () => call<Account[]>('accounts:list'),
    login: () => call<Account | undefined>('accounts:login'),
    cancelLogin: () => call<void>('accounts:cancelLogin').catch(() => undefined),
    copyLoginLink: () => call<boolean>('accounts:copyLoginLink'),
    openLoginLink: () => call<boolean>('accounts:openLoginLink'),
    addOffline: (name: string) => call<Account>('accounts:addOffline', name),
    logout: (id: string) => call<void>('accounts:logout', id),
    skin: (id: string) => call<string | undefined>('accounts:skin', id),
    uploadSkin: (id: string, variant: 'classic' | 'slim') => call<boolean>('accounts:uploadSkin', id, variant),
    resetSkin: (id: string) => call<void>('accounts:resetSkin', id)
  },
  wardrobe: {
    list: () => call<WardrobeSkin[]>('wardrobe:list'),
    addFile: (variant: 'classic' | 'slim') => call<WardrobeSkin[]>('wardrobe:addFile', variant),
    addCurrent: (accountId: string, variant: 'classic' | 'slim') => call<WardrobeSkin>('wardrobe:addCurrent', accountId, variant),
    update: (id: string, patch: { name?: string; variant?: 'classic' | 'slim' }) => call<void>('wardrobe:update', id, patch),
    remove: (id: string) => call<void>('wardrobe:remove', id),
    wear: (accountId: string, id: string) => call<void>('wardrobe:wear', accountId, id)
  },
  content: {
    worlds: (id: string) => call<string[]>('content:worlds', id),
    search: (kind: ContentKind, query: string, id: string, offset: number) => call<{ hits: ModrinthHit[]; total: number }>('content:search', kind, query, id, offset),
    list: (kind: ContentKind, id: string, world?: string) => call<ContentFile[]>('content:list', kind, id, world),
    install: (kind: ContentKind, id: string, projectId: string, world?: string) => call<{ file: string; addedMods: string[] }>('content:install', kind, id, projectId, world),
    remove: (kind: ContentKind, id: string, file: string, world?: string) => call<void>('content:remove', kind, id, file, world),
    folder: (kind: ContentKind, id: string, world?: string) => call<string>('content:folder', kind, id, world)
  },
  // playing from the phone: the helper on this PC
  remote: {
    info: () => call<{ supported: boolean; enabled: boolean; installed: boolean }>('remote:info'),
    enable: () => call<void>('remote:enable'),
    disable: () => call<void>('remote:disable'),
    decline: () => call<void>('remote:decline'),
    onInvite: (cb: (inv: { device: string; at: number }) => void) => on('remote:invite', cb)
  },
  market: {
    browse: (q: { q?: string; sort?: 'popular' | 'likes' | 'new' | 'updated'; loader?: string; mc?: string; tag?: string; page?: number }) =>
      call<{ items: MarketItem[]; total: number; page: number; pages: number; tags: string[]; versions: string[] }>('market:browse', q),
    item: (id: number) => call<MarketItem & { modlist: string[]; can: { edit: boolean; mod: boolean } }>('market:item', id),
    mine: () => call<{ items: MarketItem[] }>('market:mine'),
    like: (id: number, on: boolean) => call<MarketItem>('market:like', id, on),
    remove: (id: number) => call<{ ok: true }>('market:remove', id),
    install: (id: number) => call<ShareImportResult>('market:install', id),
    updates: () => call<{ instanceId: string; id: number; rev: number; title: string }[]>('market:updates'),
    update: (instanceId: string) => call<{ added: number; changed: number; removed: number; failed: string[] }>('market:update', instanceId),
    publish: (instanceId: string, input: { id?: number; title: string; about: string; tags: string[]; unlisted: boolean }) => call<MarketItem>('market:publish', instanceId, input)
  },
  sessions: {
    list: () => call<GameSession[]>('sessions:list')
  },
  mods: {
    check: (id: string) => call<PackIssue[]>('mods:check', id),
    boostPlan: (id: string) => call<BoostPlan>('mods:boostPlan', id),
    installCheck: (id: string, projectId: string) => call<{ title: string; with: string; why: 'incompatible' | 'renderer' | 'optifine' | 'installed' }[]>('mods:installCheck', id, projectId),
    boost: (id: string, projectIds: string[]) => call<{ added: string[]; failed: string[] }>('mods:boost', id, projectIds),
    list: (id: string) => call<ModFile[]>('mods:list', id),
    toggle: (id: string, file: string) => call<void>('mods:toggle', id, file),
    fixVersions: (id: string, files: string[]) => call<{ title: string; from: string; to: string } | undefined>('mods:fixVersions', id, files),
    remove: (id: string, file: string) => call<void>('mods:remove', id, file),
    removeMany: (id: string, files: string[]) => call<void>('mods:removeMany', id, files),
    search: (q: string, id: string | undefined, type: 'mod' | 'modpack', offset = 0, compatibleOnly = true, source: ModSource = 'modrinth', filters?: SearchFilters) =>
      call<{ hits: ModrinthHit[]; total: number }>('mods:search', q, id, type, offset, compatibleOnly, source, filters),
    details: (source: ModSource, projectId: string, type: 'mod' | 'modpack' = 'mod') => call<ModDetails>('mods:details', source, projectId, type),
    categories: (type: 'mod' | 'modpack', source: ModSource = 'modrinth') => call<CatalogCategory[]>('mods:categories', type, source),
    versions: (id: string, source: ModSource, projectId: string, all: boolean) => call<ModVersion[]>('mods:versions', id, source, projectId, all),
    install: (id: string, projectId: string, source: ModSource = 'modrinth', versionId?: string) => call<string[]>('mods:install', id, projectId, source, versionId),
    changeVersion: (id: string, file: string, source: ModSource, projectId: string, versionId: string) => call<string[]>('mods:changeVersion', id, file, source, projectId, versionId),
    checkUpdates: (id: string) => call<ModUpdate[]>('mods:checkUpdates', id),
    update: (id: string, items: Pick<ModUpdate, 'file' | 'title' | 'source' | 'projectId' | 'versionId'>[]) => call<ModUpdateResult>('mods:update', id, items)
  },
  snapshots: {
    list: (id: string) => call<Snapshot[]>('snapshots:list', id),
    create: (id: string) => call<Snapshot>('snapshots:create', id),
    restore: (id: string, snapshotId: string) => call<Snapshot>('snapshots:restore', id, snapshotId),
    remove: (id: string, snapshotId: string) => call<void>('snapshots:remove', id, snapshotId)
  },
  crash: {
    diagnose: (id: string) => call<CrashDiagnosis>('crash:diagnose', id)
  },
  supporter: {
    status: () => call<SupporterState>('supporter:status'),
    activate: (code: string) => call<SupporterState>('supporter:activate', code),
    remove: () => call<void>('supporter:remove'),
    pickHero: () => call<boolean>('supporter:pickHero'),
    heroImage: () => call<string | undefined>('supporter:heroImage')
  },
  forum: {
    home: () => call<{ sections: ForumSection[]; me: OwnProfile | null; recent: { post: number; topic: number; title: string; at: number; by: ForumAuthor }[] }>('forum:home'),
    section: (id: string, page: number) => call<{ section: string; page: number; pages: number; topics: ForumTopic[] }>('forum:section', id, page),
    topic: (id: number, page: number | 'last') => call<ForumTopicView>('forum:topic', id, page),
    create: (section: string, title: string, body: string) => call<{ id: number }>('forum:new', section, title, body),
    reply: (topic: number, body: string) => call<unknown>('forum:reply', topic, body)
  },
  account: {
    get: () => call<SiteAccount | undefined>('account:get'),
    promoBanner: () => call<PromoBanner | null>('account:promoBanner'),
    login: (email: string, password: string) => call<void>('account:login', email, password),
    verify: (email: string, code: string) => call<SiteAccount>('account:verify', email, code),
    logout: () => call<void>('account:logout'),
    deviceStart: () => call<{ user: string; url: string }>('account:deviceStart'),
    deviceWait: () => call<SiteAccount | undefined>('account:deviceWait'),
    deviceCancel: () => call<void>('account:deviceCancel'),
    deviceOpen: () => call<void>('account:deviceOpen'),
    polls: () => call<{ canVote: boolean; polls: Poll[] }>('account:polls'),
    profile: () => call<SiteProfile>('account:profile'),
    findUsers: (q: string) => call<{ users: ForumAuthor[] }>('account:findUsers', q),
    user: (id: number) => call<PublicUser>('account:user', id),
    ownFull: () => call<OwnProfile>('account:ownFull'),
    saveProfile: (p: { nick: string; about: string; hobbies: string[]; mc: string }) => call<OwnProfile>('account:saveProfile', p),
    setPicture: (kind: 'avatar' | 'cover', base64: string) => call<OwnProfile>('account:setPicture', kind, base64),
    removePicture: (kind: 'avatar' | 'cover') => call<OwnProfile>('account:removePicture', kind),
    msLogin: () => call<SiteAccount>('account:msLogin'),
    look: (look: { nickColor?: string; frame?: string }) => call<SiteProfile>('account:look', look),
    credits: () => call<{ people: { id: number; nick: string; avatar: number; months: number }[] }>('account:credits'),
    vote: (poll: number, option: number) => call<Poll>('account:vote', poll, option),
  },
  cloud: {
    info: () => call<CloudInfo>('cloud:info'),
    save: () => call<CloudInfo>('cloud:save'),
    remove: () => call<void>('cloud:remove'),
    auto: (on: boolean) => call<void>('cloud:auto', on),
    restore: (opts: CloudRestore) => call<CloudRestoreResult>('cloud:restore', opts)
  },
  friends: {
    list: () => call<FriendsView>('friends:list'),
    add: (nick: string) => call<FriendsView>('friends:add', nick),
    accept: (id: number) => call<FriendsView>('friends:accept', id),
    remove: (id: number) => call<FriendsView>('friends:remove', id),
    hide: (hidden: boolean) => call<FriendsView>('friends:hide', hidden),
    join: (id: number, nick: string) => call<{ instanceId: string }>('friends:join', id, nick),
    /** how many friend requests wait for an answer */
    onRequests: (cb: (n: number) => void) => on('friends:requests', cb)
  },
  chat: {
    list: () => call<ChatEntry[]>('chat:list'),
    /** the one-to-one chat with a friend, made on first use */
    open: (friend: number) => call<ChatEntry>('chat:open', friend),
    group: (title: string, members: number[]) => call<ChatEntry>('chat:group', title, members),
    edit: (chat: number, change: { title?: string; add?: number[]; remove?: number[] }) => call<ChatEntry>('chat:edit', chat, change),
    leave: (chat: number) => call<{ ok: true }>('chat:leave', chat),
    messages: (chat: number, ver?: number, before?: number) => call<ChatPage>('chat:messages', chat, ver, before),
    closed: () => call<void>('chat:closed'),
    send: (chat: number, text: string, reply?: number) => call<ChatMessage>('chat:send', chat, text, ...(reply ? [reply] : [])),
    editMsg: (chat: number, msg: number, text: string) => call<ChatMessage>('chat:editMsg', chat, msg, text),
    pin: (chat: number, msg: number) => call<{ seen: number; pinned: ChatMessage | null }>('chat:pin', chat, msg),
    poll: (chat: number, question: string, options: string[], multi: boolean) => call<ChatMessage>('chat:poll', chat, question, options, multi),
    vote: (msg: number, options: number[]) => call<ChatMessage>('chat:vote', msg, options),
    /** asks the friend in a one-to-one chat to open their single-player world */
    ask: (chat: number) => call<ChatMessage>('chat:ask', chat),
    remove: (msg: number) => call<{ ok: true }>('chat:delete', msg),
    upload: (info: { chat: number; kind: 'image' | 'video' | 'audio' | 'voice' | 'round' | 'file'; name: string; mime: string; dur?: number; w?: number; h?: number; text?: string }, bytes: Uint8Array) => call<ChatMessage>('chat:upload', info, bytes),
    save: (msg: number, name: string) => call<boolean>('chat:save', msg, name),
    invite: (chat: number) => call<ChatMessage>('chat:invite', chat),
    joinInvite: (msg: number, server: string, nick: string) => call<{ instanceId: string }>('chat:joinInvite', msg, server, nick),
    /** something changed in some chat (new message, read): lists and badges reload */
    onChanged: (cb: () => void) => on('chat:changed', cb),
    /** a chat notice was clicked: open that chat */
    onOpen: (cb: (chat: number) => void) => on('chat:openChat', cb)
  },
  ai: {
    design: (wish: string, name: string, accent: string, theme: 'dark' | 'light') => call<string>('ai:design', wish, name, accent, theme),
    plan: (request: string, instanceId?: string) => call<AiPlan>('ai:plan', request, ...(instanceId ? [instanceId] : [])),
    fix: (instanceId: string, language: 'ru' | 'en') => call<AiFixResult>('ai:fix', instanceId, language),
    cancel: () => call<void>('ai:cancel'),
    build: (planId: string, selected: string[]) => call<AiBuildResult>('ai:build', planId, selected),
    onStep: (cb: (s: AiStep) => void) => on('ai:step', cb)
  },
  app: {
    saveImage: (dataUrl: string, name: string) => call<boolean>('app:saveImage', dataUrl, name),
    copyImage: (dataUrl: string) => call<void>('app:copyImage', dataUrl),
    discordAvailable: () => call<boolean>('discord:available'),
    windowEdge: (color: string) => call<void>('app:windowEdge', color),
    info: () => call<{ version: string; electron: string; chrome: string; node: string; gameDir: string; packaged: boolean }>('app:info'),
    pickDir: () => call<string | undefined>('app:pickDir'),
    /** the page to open first ('builder' after the installer's "Make my own launcher"), asked once */
    startPage: () => call<'builder' | undefined>('app:startPage'),
    relaunch: () => call<void>('app:relaunch'),
    onOpenPage: (cb: (page: 'builder') => void) => on('app:openPage', cb),
    pickJava: () => call<string | undefined>('app:pickJava'),
    openLogs: () => call<string>('app:openLogs'),
    openGameDir: () => call<string>('app:openGameDir'),
    openExternal: (url: string) => call<void>('app:openExternal', url),
    openLink: (url: string) => call<void>('app:openLink', url),
    mailSupport: () => call<void>('app:mailSupport'),
    clearCache: () => call<void>('app:clearCache'),
    hideToTray: () => call<void>('app:hideToTray'),
    quitAll: () => call<void>('app:quitAll'),
    checkUpdates: () => call<UpdateInfo>('app:checkUpdates'),
    installUpdate: () => call<void>('app:installUpdate'),
    reportCrash: (message: string, detail: string) => call<void>('app:reportCrash', message, detail),
    rollback: () => call<void>('app:rollback'),
    changelog: () => call<ChangelogEntry[]>('app:changelog'),
    news: () => call<ChangelogEntry[]>('app:news'),
    onUpdate: (cb: (i: UpdateInfo) => void) => on('update', cb),
    onJob: (cb: (j: JobState) => void) => on('job', cb),
    /** a click on a system notice asks for a page */
    onNav: (cb: (page: string) => void) => on('nav', cb)
  }
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
// lets the page make room for the macOS window buttons
contextBridge.exposeInMainWorld('platform', process.platform)
