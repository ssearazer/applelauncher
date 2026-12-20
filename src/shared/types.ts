import type { UiStyle } from './style.ts'
import type { PackSort } from './pack-order'
import type { HomeLayout } from './home-layout'
import type { RecentEntry } from './library'
import type { MyTheme } from './mythemes'
import type { Backdrop, CustomTheme, Theme } from './themes'

/** Icons a profile can wear (see renderer/pack-icons.ts for the pictures). 'block' is the launcher's own pixel block. */
export const PACK_ICONS = [
  'block', 'sword', 'swords', 'shield', 'pickaxe', 'axe', 'hammer', 'anvil', 'zap', 'cpu', 'cog', 'flame',
  'leaf', 'tree', 'wheat', 'paw', 'fish', 'skull', 'ghost', 'crown', 'castle', 'gem', 'wand', 'rocket',
  'car', 'compass', 'map', 'mountain', 'sun', 'moon', 'cloud', 'heart', 'users', 'music', 'bomb', 'bug'
] as const
export type PackIcon = (typeof PACK_ICONS)[number]

export type Season = 'winter' | 'autumn' | 'spring' | 'summer'

/** Backgrounds of the launch card; everything but 'classic' is for supporters. */
export const HERO_STYLES = ['classic', 'pan', 'aurora', 'stars', 'custom'] as const
export type HeroStyle = (typeof HERO_STYLES)[number]
export const SOUND_THEMES = ['off', 'soft', 'glass', 'retro'] as const
export type SoundTheme = (typeof SOUND_THEMES)[number]
export const SEASONS: Season[] = ['winter', 'autumn', 'spring', 'summer']

export type Loader = 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt'
export const LOADERS: Loader[] = ['vanilla', 'fabric', 'forge', 'neoforge', 'quilt']

export interface Instance {
  id: string
  name: string
  minecraft: string
  loader: Loader
  loaderVersion?: string
  /** id of the installed version json, set after the first successful install */
  versionId?: string
  created: number
  lastPlayed?: number
  /** total time spent in the game and number of launches, counted by the launcher */
  playtime?: number
  launches?: number
  /** "Speed up the pack" was used: when, and the titles of the mods it added */
  boosted?: { at: number; mods: string[] }
  /** picture of the profile; empty means the default block */
  icon?: PackIcon
  /** the pack's own picture (a mod's icon or the player's file): a 128 px PNG data URL; wins over `icon` */
  iconImage?: string
  /** where `iconImage` came from, so the dialog opens on the right choice */
  iconSource?: 'mod' | 'file'
  /** per-instance overrides; empty means "use global setting" */
  memory?: number
  javaPath?: string
  jvmArgs?: string
  /** installed from the marketplace (or a friend's published pack): its id and revision, for updates */
  market?: { id: number; rev: number }
}

export type { Theme }
export type Language = 'ru' | 'en'

export const PERF_PROFILES = ['', 'auto', 'low', 'high'] as const
/** '' = manual memory and flags; the others are for supporters */
export type PerfProfile = (typeof PERF_PROFILES)[number]

export interface Settings {
  theme: Theme
  /** Colours of the supporters' own theme ('custom') */
  customTheme: CustomTheme
  /** 2.1: the player's own fine-tuning of the window (shared/style.ts) */
  uiStyle: UiStyle
  /** 2.1.1: a supporter's own designs of the window and the one in use ('' = none) */
  myThemes: MyTheme[]
  myTheme: string
  /** 2.1: where the builder puts launchers and their zip; '' = Documents\Мои лаунчеры. Set only through the folder dialog */
  builderOut: string
  /** How see-through the glass themes are, 0..1 */
  transparency: number
  /** Windows 11 effect behind the glass themes; 'auto' = the theme's own */
  backdrop: Backdrop
  animations: boolean
  /** Seasonal particle effects; 'summer' draws nothing. */
  season: Season
  scale: number
  memory: number
  perf: PerfProfile
  javaPath: string
  jvmArgs: string
  width: number
  height: number
  fullscreen: boolean
  gameDir: string
  autostart: boolean
  closeOnLaunch: boolean
  checkUpdates: boolean
  /** friends see the server and the pack while you play and can join with one button ('' = on) */
  friendsJoin: '' | 'on' | 'off'
  /** packs installed to join a friend: share-code hash → profile id, so the same pack is not installed twice */
  joinPacks: Record<string, string>
  /** reports about launcher crashes: '' = ask each time, 'on' = send, 'off' = never */
  crashReports: '' | 'on' | 'off'
  /** version the launcher last showed the changelog for; main process only, never patched from the UI */
  lastSeenVersion: string
  downloadsDir: string
  language: Language
  msClientId: string
  /** OpenRouter key for the AI assistant (sk-or-…); empty until the user adds one */
  aiKey: string
  /** what the home page shows and in which order */
  home: HomeLayout
  /** profiles launched last, newest first (see shared/library.ts) */
  recent: RecentEntry[]
  /** false: new launches are not written to the history */
  recentEnabled: boolean
  /** profiles pinned to the top of the home page, in the player's order */
  favorites: string[]
  /** how the modpacks list is sorted (starred packs always come first) */
  packSort: PackSort
  /** the player's folders: pack id → folder name */
  packFolders: Record<string, string>
  /** folders the player collapsed */
  packFoldersClosed: string[]
  /** the window was maximized when it was last closed */
  windowMax: boolean
  /** the size of the window when it was last closed (not maximized) */
  windowSize: { width: number; height: number } | null
  /** the side menu shows icons only */
  sidebarCompact: boolean
  /** supporter code (set only by the main process after it checked the signature) */
  supporterCode: string
  /** supporters can get beta versions of the launcher */
  betaUpdates: boolean
  /** what the launch card on the home page shows behind the title */
  heroStyle: HeroStyle
  /** file name of the own picture in the data folder (main process only) */
  heroImage: string
  /** supporter cape shown on the skin and on the forum; '' = none */
  cape: string
  /** supporters: zip changed worlds before each launch */
  worldBackups: boolean
  /** 2.1: also every N minutes while the game runs (0 = only before launch) */
  worldBackupEvery: number
  /** supporters: interface sounds, the launch splash with their picture, theme that follows the calendar */
  sounds: SoundTheme
  splash: boolean
  autoSeason: boolean
  /** supporters: FPS counter in the corner of the game (a counter mod the launcher adds and removes) */
  fpsOverlay: boolean
  /** a system notice when a friend starts the launcher or a game */
  friendNotify: boolean
  /** the bot writes to the account's Telegram when the game crashes or a friend starts playing while the launcher is in the background */
  phoneNotify: boolean
  /** show what you play in Discord (Rich Presence) */
  discordRpc: boolean
  /** the year recap already opened for this year (so the home card can be dismissed) */
  recapSeen: number
  selectedInstance?: string
  selectedAccount?: string
}

/** The applelauncher.site account as the server shows it (GET /api/acc/me). */
export interface SiteAccount {
  email: string
  tg: { name: string; username: string } | null
  subs: { id: string; code: string | null; tier?: string; tierName?: string; issued?: number; expires?: number; source: 'bot' | 'manual'; revoked: boolean }[]
  /** a discount or bonus promo saved on the account, used at the next purchase in the bot */
  promo?: SavedPromo
}

export interface SavedPromo {
  code: string
  kind: 'discount' | 'bonus'
  pct?: number
  bonus?: number
  /** tier names it is limited to; empty means every tier */
  tiers: string[]
  until?: number
  bot: string
}

/** The promo the owner put on the home page banner. */
export interface PromoBanner {
  code: string
  kind: 'days' | 'discount' | 'bonus'
  pct?: number
  bonus?: number
  days: number
  until: number
  left: number | null
  title: string
  text: string
  bot: string | null
}

export interface Poll {
  id: number
  title: string
  about: string
  options: string[]
  closes: number
  open: boolean
  /** the option this account picked, or null */
  mine: number | null
  /** shown after voting or once the poll is closed */
  counts: number[] | null
  total: number | null
}

export interface WorldBackup { id: string; time: number; reason: 'auto' | 'manual' | 'restore' | 'timer'; size: number }
export interface WorldInfo { name: string; exists: boolean; played: number; backups: WorldBackup[] }

export interface Account {
  id: string
  name: string
  skinUrl?: string
  skinVariant: 'classic' | 'slim'
  /** false when the stored refresh token no longer works */
  valid: boolean
  /** local nickname for offline play; no Microsoft account required */
  offline?: boolean
}

export type LaunchPhase = 'idle' | 'preparing' | 'downloading' | 'verifying' | 'launching' | 'running' | 'error'
export interface LaunchState {
  phase: LaunchPhase
  instanceId?: string
  /** 0..1 when known */
  progress?: number
  doneBytes?: number
  totalBytes?: number
  detail?: string
  error?: string
  /** files downloading right now, and how many finished in this step */
  files?: { name: string; done: number; total: number }[]
  filesDone?: number
}

export interface McVersion { id: string; type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha'; releaseTime: string }
export interface InstalledVersion { id: string; size: number; usedBy: string[] }

export type ModSource = 'modrinth' | 'curseforge'
/** Everything the details window shows about one catalog project. `body` is plain markdown: no HTML ever reaches the renderer. */
export interface ModDetails {
  source: ModSource
  id: string
  title: string
  summary: string
  body: string
  iconUrl?: string | null
  authors: string[]
  downloads: number
  followers?: number
  categories: string[]
  loaders: string[]
  gameVersions: string[]
  updated?: string
  license?: string
  client?: 'required' | 'optional' | 'unsupported'
  server?: 'required' | 'optional' | 'unsupported'
  links: { kind: 'website' | 'source' | 'issues' | 'wiki' | 'discord' | 'donate'; url: string }[]
  gallery: { url: string; title?: string }[]
  pageUrl?: string
}

export const MOD_SORTS = ['relevance', 'downloads', 'updated', 'newest'] as const
export type ModSort = (typeof MOD_SORTS)[number]
/** Catalog filters. `category` is a Modrinth tag (e.g. 'optimization') or a CurseForge category id; `env` is Modrinth only. */
export interface SearchFilters { sort?: ModSort; category?: string; env?: 'client' | 'server' }
export interface CatalogCategory { id: string; label?: string }

export interface ModFile {
  file: string
  enabled: boolean
  size: number
  title: string
  description?: string
  version?: string
  iconUrl?: string
  projectId?: string
  /** where the mod came from; needed to look up other versions */
  source?: ModSource
  versionId?: string
}

/** One downloadable version (Modrinth version or CurseForge file) of a mod. */
export interface ModVersion {
  id: string
  name: string
  version: string
  channel: 'release' | 'beta' | 'alpha'
  date: string
  game: string[]
  loaders: string[]
  /** matches the profile's Minecraft version and loader */
  compatible: boolean
  downloads?: number
}

export type UpdateInfo =
  | { status: 'dev' }
  | { status: 'latest' }
  | { status: 'available'; version: string; /** feed = electron-updater, github = release assets found through the GitHub API */ via: 'feed' | 'github' }

/** One GitHub release shown in the "What's new" window after an update. */
export interface ChangelogEntry { version: string; title: string; date: string; body: string }

export interface ModrinthHit {
  project_id: string
  slug: string
  title: string
  description: string
  icon_url?: string | null
  downloads: number
  categories: string[]
  versions: string[]
  author: string
  compatible: boolean
  source?: ModSource
}

/** One screenshot of a profile, with a small preview. */
export interface ScreenshotItem { instanceId: string; file: string; time: number; thumb: string }
export interface GalleryItem { instanceId: string; instance: string; file: string; time: number; size: number; tags: string[] }

export interface JobState { id: string; title: string; progress?: number; done?: boolean; error?: string }

/* ---------- sharing a modpack ---------- */

export interface ShareExport {
  /** one line of text (APPLE1-…) a friend pastes into Import */
  code: string
  name: string
  /** mods that went into the code */
  mods: number
  /** enabled mods the launcher could not identify (not from Modrinth/CurseForge): they stay out of the code */
  skipped: string[]
}
/** A pack imported from a Modrinth / CurseForge link; `skipped` are files the author keeps off third-party launchers. */
export interface LinkImport { instance: Instance; skipped: { name: string; url: string }[] }

export interface ShareImportResult {
  instance: Instance
  /** mods installed */
  mods: number
  /** mods installed in another version because the exact one is gone */
  substituted: string[]
  /** mods that could not be installed at all */
  skipped: string[]
}

/* ---------- AI assistant ---------- */

export type AiStepKind = 'thought' | 'target' | 'search' | 'verify'
export interface AiStep { id: number; kind: AiStepKind; text: string }

export interface AiPlanMod { projectId: string; title: string; description: string; iconUrl?: string; reason: string }
export interface AiPlan {
  id: string
  name: string
  summary: string
  minecraft: string
  loader: Loader
  loaderVersion?: string
  icon?: PackIcon
  mods: AiPlanMod[]
  /** libraries the chosen mods require; they are installed together with the mods */
  libraries: { projectId: string; title: string }[]
  /** ids the model proposed that Modrinth does not have or that have no build for this game version */
  dropped: number
  /** set when the mods are added to an existing profile instead of a new one */
  instanceId?: string
  /** proposed mods that the profile already has: they are left out of the plan */
  already?: number
}
export interface AiBuildResult {
  instance: Instance
  /** every jar written to the mods folder, libraries included */
  files: number
  mods: number
  /** library jars pulled in as dependencies of the mods */
  libs: number
  skipped: string[]
  /** the game, the loader, Java and the game's own libraries were downloaded during the build */
  gameReady: boolean
  /** the mods went into an existing profile: nothing was created and nothing existing was touched */
  extended?: boolean
}

export interface AiFixResult {
  /** what went wrong, in the player's language */
  diagnosis: string
  /** mods switched off (renamed to .jar.disabled): they can be switched back on in the Mods tab */
  disabled: { file: string; title: string; reason: string }[]
  /** mods and libraries installed to replace or complete the broken ones */
  added: { title: string; reason: string }[]
  skipped: string[]
}

/* ---------- snapshots, mod updates, crash help ---------- */

export type SnapshotReason = 'manual' | 'update' | 'restore'
/** A saved copy of a profile's mods and configs (main/snapshots.ts). */
export interface Snapshot { id: string; created: number; reason: SnapshotReason; label: string; mods: number; bytes: number }

/** A newer release of an installed mod for the profile's game version and loader. */
export interface ModUpdate { file: string; title: string; iconUrl?: string | null; source: ModSource; projectId: string; versionId: string; from: string; to: string; /** the new version's notes (Modrinth), markdown */ changelog?: string }
export interface ModUpdateResult { updated: number; failed: { title: string; error: string }[]; snapshot: Snapshot }

/** One finding about a crash, with what the window can offer to fix it. */
export interface CrashHelp {
  kind: import('./crash').CrashKind
  /** installed jars the finding is about (enabled or not) */
  files: { file: string; title: string; enabled: boolean; source?: ModSource; projectId?: string }[]
  /** the needed mod is there but switched off: these files only need switching on */
  enable?: { file: string; title: string }[]
  /** the mod to install or update, resolved on Modrinth */
  install?: { projectId: string; title: string }
  /** names of the mods the log mentions, for the text */
  names: string[]
  detail?: string
  line: string
}
export interface CrashDiagnosis { findings: CrashHelp[]; /** the snapshot made before the last mod update, if any */ updateSnapshot?: Snapshot; /** that snapshot is newer than the last game that ran fine: the change probably broke it */ fresh?: boolean; aiAvailable: boolean }

/** The cloud copy as the settings page shows it (see main/cloud.ts). */
export interface CloudInfo {
  /** 0 = nothing saved yet */
  saved: number
  device: string
  auto: boolean
  settings: number
  servers: { name: string; address: string; here: boolean }[]
  packs: { key: string; name: string; minecraft: string; loader: string; mods: number; here: boolean }[]
  /** profiles that did not fit into the copy */
  left: string[]
}
export interface CloudRestore { settings: boolean; servers: boolean; packs: string[] }
export interface CloudRestoreResult { settings: number; servers: number; packs: { name: string; mods: number; skipped: number }[]; failed: string[] }

/** A forum profile as the site shows it next to posts (look included). */
export interface SiteUser {
  id: number
  nick: string
  avatar: number
  mod?: boolean
  supporter?: boolean
  tenure?: number
  color?: string
  frame?: string
}
export type PresenceState = 'playing' | 'online' | 'offline'
export interface Friend extends SiteUser {
  since: number
  state: PresenceState
  detail: string
  seen: number
  /** while the friend plays on a public server: its address and whether their pack can be installed from here */
  join?: { server: string; pack: boolean }
  /** chat messages from this friend not read yet */
  unread?: number
}
/** What a chat message carries besides text. */
export type ChatKind = 'text' | 'image' | 'video' | 'audio' | 'voice' | 'round' | 'file' | 'poll' | 'ask' | 'invite'
/** One chat message; `mine` is true for messages this player sent. Attachments are shown through alchat://file/<id>. */
export interface ChatMessage {
  id: number
  author: SiteUser
  mine: boolean
  kind: ChatKind | 'deleted'
  text: string
  at: number
  file?: { name: string; size: number; mime: string }
  /** length in seconds (voice, round video) and picture size */
  meta?: { dur?: number; w?: number; h?: number }
  poll?: { q: string; options: string[]; multi: boolean; counts: number[]; voters: number; mine: number[] }
  /** the message this one answers */
  reply?: { id: number; nick: string; kind: ChatKind | 'deleted'; text: string }
  /** when the text was last changed */
  edited?: number
}
/** A chat in the list: with one friend (dm) or a group. */
/** one page of a chat; `seen` is the newest message another member has read, `pinned` the chat's pinned message */
export interface ChatPage { ver: number; same?: boolean; messages?: ChatMessage[]; more?: boolean; seen?: number; pinned?: ChatMessage | null }

export interface ChatEntry {
  id: number
  kind: 'dm' | 'group'
  title: string
  /** this player created the group (may rename it and add or remove people) */
  owner: boolean
  members: SiteUser[]
  unread: number
  last: { kind: ChatKind; text: string; nick: string; mine: boolean; at: number } | null
  at: number
}
export interface FriendsView { friends: Friend[]; incoming: (SiteUser & { since: number })[]; outgoing: (SiteUser & { since: number })[]; hidden: boolean; remoteInvite?: { device: string; at: number } | null }
/** Own forum profile on applelauncher.site (GET /api/acc/profile). */
export interface SiteProfile {
  id: number | null
  nick: string | null
  /** a forum admin (the team) */
  mod?: boolean
  /** the project's owner (linked to the owner's Telegram) */
  owner?: boolean
  /** a title the team gave: a badge only */
  rank?: 'moder' | 'helper' | 'tester'
  tenure: number
  cape: string
  supporter: boolean
  credits: boolean
  creditsEligible: boolean
  avatar: number
  nickColor: string
  frame: string
  cover: number
  gif: boolean
}

/** A player as the forum shows them next to a post or in search. */
export interface ForumAuthor { id: number; nick: string | null; avatar?: number; mod?: boolean; owner?: boolean; rank?: 'moder' | 'helper' | 'tester'; supporter?: boolean; tenure?: number; color?: string; frame?: string; banned?: boolean; posts?: number; mc?: string }
export interface ForumTopic { id: number; section: string; title: string; created: number; bumped: number; replies: number; pinned: boolean; locked: boolean; solved: boolean; author: ForumAuthor; last: ForumAuthor | null }
export interface ForumSection { id: string; topics: number; posts: number; last: number; adminOnly: boolean; supportersOnly: boolean; open: boolean; lastTopic: { id: number; title: string; at: number; by: ForumAuthor } | null }
export interface ForumPost { id: number; body: string; created: number; edited: number | null; author: ForumAuthor; mine: boolean }
export interface ForumTopicView { topic: ForumTopic & { solution: number | null }; page: number; pages: number; posts: ForumPost[]; can: { reply: boolean; mod: boolean; solve: boolean } }
/** someone's public profile on the site */
export interface PublicUser extends ForumAuthor { cape: string; cover: number; about: string; hobbies: string[]; mc: string; joined: number; posts: number; topics: ForumTopic[] }
/** the signed-in player's own profile, with what only they may change */
export interface OwnProfile extends SiteProfile { about: string; hobbies: string[]; mc: string; banned: boolean }

/** One game session the launcher started (kept on this computer only). */
export interface GameSession {
  at: number
  /** milliseconds */
  dur: number
  instanceId: string
  name: string
  minecraft: string
  loader: string
  /** the last server the game was on */
  server?: string
  /** memory of the game in MB, one point every memStep ms */
  mem?: number[]
  memStep?: number
  memPeak?: number
}

/** A problem the check before a launch found in a pack. */
export interface PackIssue {
  kind: 'duplicate' | 'wrongGame' | 'missingDep' | 'conflict' | 'optifine'
  /** the jar the problem is about */
  file: string
  title: string
  /** the other mod: the duplicate, the conflicting mod or the missing dependency */
  other?: string
  otherFile?: string
  /** a Modrinth project to install (missingDep) */
  projectId?: string
}

/** Speed-up set: which mods it would add to a pack. */
export interface BoostPlan {
  add: { projectId: string; title: string }[]
  have: string[]
  /** why some were left out (OptiFine, a conflicting renderer) */
  skipped: { title: string; why: string }[]
}

/** Resource packs, shader packs and data packs. */
export type ContentKind = 'resourcepack' | 'shader' | 'datapack'
export interface ContentFile { file: string; size: number; enabled: boolean; title?: string; iconUrl?: string }

/** A skin kept in the wardrobe on this computer. */
export interface WardrobeSkin { id: string; name: string; variant: 'classic' | 'slim'; added: number; data: string }

/** A pack published in the players' marketplace on applelauncher.site. */
export interface MarketItem {
  id: number
  title: string
  about: string
  author: { id: number; nick: string }
  minecraft: string
  loader: string
  mods: number
  icon: string
  tags: string[]
  rev: number
  updated: number
  created: number
  downloads: number
  likes: number
  liked?: boolean
  mine?: boolean
  unlisted?: boolean
}

/** A world zipped into the account's cloud (supporters). */
export interface CloudWorld { id: string; pack: string; world: string; size: number; saved: number }
