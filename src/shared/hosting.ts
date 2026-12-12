/* Your own Minecraft server: shared types and the pure logic behind the quiz (unit-tested in tests/hosting.test.ts). */

export const CORE_IDS = ['vanilla', 'paper', 'purpur', 'fabric', 'forge', 'neoforge', 'mohist', 'youer'] as const
export type CoreId = (typeof CORE_IDS)[number]
export type CoreKind = 'vanilla' | 'plugins' | 'mods' | 'hybrid'
export type Content = 'vanilla' | 'plugins' | 'mods' | 'both'
/** the kind of mods asked about in the quiz: light ones point to Fabric, big content mods to (Neo)Forge */
export type ModStyle = 'light' | 'content' | 'fabric' | 'forge' | 'neoforge'

export interface CoreInfo {
  id: CoreId
  name: string
  vendor: string
  kind: CoreKind
  /** Modrinth loader names the core accepts for mods (into /mods) */
  modLoaders: string[]
  /** Modrinth loader names the core accepts for plugins (into /plugins) */
  pluginLoaders: string[]
}

const BUKKIT = ['paper', 'spigot', 'bukkit']
export const CORES: Record<CoreId, CoreInfo> = {
  vanilla: { id: 'vanilla', name: 'Vanilla', vendor: 'Mojang', kind: 'vanilla', modLoaders: [], pluginLoaders: [] },
  paper: { id: 'paper', name: 'Paper', vendor: 'PaperMC', kind: 'plugins', modLoaders: [], pluginLoaders: BUKKIT },
  purpur: { id: 'purpur', name: 'Purpur', vendor: 'PurpurMC', kind: 'plugins', modLoaders: [], pluginLoaders: ['purpur', ...BUKKIT] },
  fabric: { id: 'fabric', name: 'Fabric', vendor: 'FabricMC', kind: 'mods', modLoaders: ['fabric'], pluginLoaders: [] },
  forge: { id: 'forge', name: 'Forge', vendor: 'MinecraftForge', kind: 'mods', modLoaders: ['forge'], pluginLoaders: [] },
  neoforge: { id: 'neoforge', name: 'NeoForge', vendor: 'NeoForged', kind: 'mods', modLoaders: ['neoforge'], pluginLoaders: [] },
  mohist: { id: 'mohist', name: 'Mohist', vendor: 'MohistMC', kind: 'hybrid', modLoaders: ['forge'], pluginLoaders: BUKKIT },
  youer: { id: 'youer', name: 'Youer', vendor: 'MohistMC', kind: 'hybrid', modLoaders: ['neoforge'], pluginLoaders: BUKKIT }
}
export const isCoreId = (v: string): v is CoreId => (CORE_IDS as readonly string[]).includes(v)

export interface HostedServer {
  id: string
  name: string
  core: CoreId
  minecraft: string
  /** the core build or loader version that was installed ('' for vanilla) */
  build: string
  /** -Xmx in megabytes */
  memory: number
  port: number
  createdAt: number
  /** Mojang java runtime component, e.g. java-runtime-delta */
  java: string
  /** reachable from the internet through Playit while it runs */
  playit?: boolean
  /** the Playit address last given to this server */
  address?: string
  /** world rules chosen in the launcher (by WorldRule id), applied every time the server starts */
  rules?: Partial<Record<RuleId, boolean | number>>
  schedule?: HostSchedule
  /** minutes each player has spent on this server, counted by the launcher */
  playtime?: Record<string, number>
  /** backups made by the schedule (the oldest go when there are more than schedule.backup.keep) */
  autoBackups?: string[]
}

/* ---------- worlds ---------- */

export interface ServerWorld {
  /** folder name, as server.properties level-name */
  name: string
  current: boolean
  size: number
  modified: number
}
export type WorldType = 'normal' | 'flat' | 'large_biomes'
/** level-type in server.properties: namespaced ids from 1.19, the old names before */
export function levelType(t: WorldType, mc: string): string {
  if (compareMc(mc, '1.19') >= 0) return `minecraft:${t}`
  return { normal: 'default', flat: 'flat', large_biomes: 'largeBiomes' }[t]
}
/** a world name that is also a safe folder name */
export const WORLD_NAME = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}$/u

/* ---------- "play together" events ---------- */

/** An event is sent as a chat poll "Приду / Не смогу" whose question carries the title and the time, plus the
 *  server's usual invite (pack and address) for the "Join" button. */
export interface GameEvent { title: string; at: number }
const pad = (n: number) => String(n).padStart(2, '0')
export function eventQuestion(e: GameEvent): string {
  const d = new Date(e.at)
  return `🎮 ${e.title.replace(/[·\n]/g, ' ').trim().slice(0, 120)} · ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export function parseEventQuestion(q: string): GameEvent | undefined {
  const m = /^🎮 (.+) · (\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(q.trim())
  if (!m) return undefined
  const at = new Date(Number(m[4]), Number(m[3]) - 1, Number(m[2]), Number(m[5]), Number(m[6])).getTime()
  return Number.isFinite(at) ? { title: m[1], at } : undefined
}

/* ---------- world rules ---------- */

export type RuleId = 'keepInventory' | 'daylight' | 'weather' | 'griefing' | 'fire' | 'fallDamage' | 'coords' | 'phantoms' | 'instantRespawn' | 'pvp' | 'sleep'
export interface WorldRule {
  id: RuleId
  /** the name before 1.21.11 ('' = the rule did not exist) */
  old: string
  /** the name from 1.21.11 on, when Minecraft renamed game rules to snake_case */
  snake: string
  kind: 'bool' | 'percent'
  def: boolean | number
  since?: string
  /** shown flipped: "show coordinates" is reducedDebugInfo = false */
  invert?: boolean
  /** 1.21.11 replaced doFireTick with a radius: 0 is off, 128 the default */
  radius?: boolean
}
/** Minecraft 1.21.11 renamed every game rule (keepInventory → keep_inventory) */
export const SNAKE_RULES = '1.21.11'
export const WORLD_RULES: WorldRule[] = [
  { id: 'keepInventory', old: 'keepInventory', snake: 'keep_inventory', kind: 'bool', def: false },
  { id: 'daylight', old: 'doDaylightCycle', snake: 'advance_time', kind: 'bool', def: true },
  { id: 'weather', old: 'doWeatherCycle', snake: 'advance_weather', kind: 'bool', def: true },
  { id: 'griefing', old: 'mobGriefing', snake: 'mob_griefing', kind: 'bool', def: true },
  { id: 'fire', old: 'doFireTick', snake: 'fire_spread_radius_around_player', kind: 'bool', def: true, radius: true },
  { id: 'fallDamage', old: 'fallDamage', snake: 'fall_damage', kind: 'bool', def: true, since: '1.15' },
  { id: 'coords', old: 'reducedDebugInfo', snake: 'reduced_debug_info', kind: 'bool', def: true, invert: true },
  { id: 'phantoms', old: 'doInsomnia', snake: 'spawn_phantoms', kind: 'bool', def: true, since: '1.15' },
  { id: 'instantRespawn', old: 'doImmediateRespawn', snake: 'immediate_respawn', kind: 'bool', def: false, since: '1.15' },
  { id: 'pvp', old: '', snake: 'pvp', kind: 'bool', def: true },
  { id: 'sleep', old: 'playersSleepingPercentage', snake: 'players_sleeping_percentage', kind: 'percent', def: 100, since: '1.17' }
]
/** the game's name of a rule on this version; undefined when the version has no such rule (or no /gamerule at all) */
export function ruleName(r: WorldRule, mc: string): string | undefined {
  if (compareMc(mc, '1.13') < 0 || (r.since && compareMc(mc, r.since) < 0)) return undefined
  const name = compareMc(mc, SNAKE_RULES) >= 0 ? r.snake : r.old
  return name || undefined
}
export const rulesFor = (mc: string) => WORLD_RULES.filter((r) => ruleName(r, mc))
/** what to type after "/gamerule <name>" for a value as the launcher shows it */
export function ruleToGame(r: WorldRule, v: boolean | number, mc: string): string {
  if (r.kind === 'percent') return String(Math.max(0, Math.min(100, Math.round(Number(v)))))
  const on = r.invert ? !v : !!v
  if (r.radius && compareMc(mc, SNAKE_RULES) >= 0) return on ? '128' : '0'
  return String(on)
}
/** the value as the launcher shows it, from the game's "... is currently set to: X" */
export function ruleFromGame(r: WorldRule, raw: string): boolean | number | undefined {
  const t = raw.trim().toLowerCase()
  if (r.kind === 'percent') return /^\d+$/.test(t) ? Number(t) : undefined
  const on = t === 'true' ? true : t === 'false' ? false : /^\d+$/.test(t) ? Number(t) > 0 : undefined
  return on === undefined ? undefined : r.invert ? !on : on
}
/** "Gamerule keep_inventory is currently set to: false" → ['keep_inventory', 'false'] */
export function gameruleReply(line: string): [string, string] | undefined {
  const m = /Gamerule (\w+) is currently set to: (\S+)/.exec(line.replace(/\u001b\[[0-9;]*[A-Za-z]/g, ''))
  return m ? [m[1], m[2]] : undefined
}

export interface RulesState {
  /** the values come from the running server (true) or from what the launcher saved (false) */
  live: boolean
  values: Partial<Record<RuleId, boolean | number>>
  /** rules this version knows */
  ids: RuleId[]
}
export interface ListEntry { name: string; level?: number; reason?: string; source?: string; created?: string }
export interface PlayerLists { ops: ListEntry[]; whitelist: ListEntry[]; bans: ListEntry[]; whitelistOn: boolean }

/* ---------- schedule ---------- */

export interface HostSchedule {
  /** a backup every `hours` while the server runs; the oldest automatic ones beyond `keep` are removed */
  backup?: { on: boolean; hours: number; keep: number }
  /** start on these weekdays (0 = Sunday, as Date.getDay) at HH:MM */
  start?: { on: boolean; days: number[]; time: string }
  stop?: { on: boolean; time: string }
  /** a restart every night, with a warning in the chat 5 minutes before */
  restart?: { on: boolean; time: string }
  /** stop after this many minutes with nobody online */
  idle?: { on: boolean; minutes: number }
}
/** HH:MM → minutes since midnight */
export function clockMinutes(hhmm: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim())
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return undefined
  return Number(m[1]) * 60 + Number(m[2])
}
/** whether HH:MM falls in the minute (prev, now], so each planned moment fires exactly once even if a check is late */
export function crossed(hhmm: string, prev: Date, now: Date): boolean {
  const at = clockMinutes(hhmm)
  if (at === undefined) return false
  const day = new Date(now)
  day.setHours(Math.floor(at / 60), at % 60, 0, 0)
  for (const d of [day, new Date(day.getTime() - 86_400_000)]) if (d > prev && d <= now) return true
  return false
}

export type HostState = 'stopped' | 'starting' | 'running' | 'stopping'
export interface HostStatus {
  id: string
  state: HostState
  players: string[]
  startedAt?: number
  /** ticks per second (20 is full speed), when the core can tell */
  tps?: number
  /** the server process: CPU in percent of the whole computer, memory in megabytes */
  cpu?: number
  mem?: number
}
/** one sample of the server's load, taken every 30 seconds while it runs */
export interface HostSample { at: number; tps?: number; cpu?: number; mem?: number; players: number }
export interface HostLog { id: string; line: string }
export interface HostInfo { totalMemory: number; lanIp: string }
export interface HostBackup { id: string; time: number; size: number }
export interface HostAddon { file: string; size: number; enabled: boolean; kind: 'mods' | 'plugins' }
export interface CoreBuild { id: string; label: string; stable: boolean }

export interface CreateInput {
  name: string
  core: CoreId
  minecraft: string
  /** empty: the latest build */
  build?: string
  memory: number
  port: number
  motd?: string
  maxPlayers?: number
  /** Modrinth slugs installed right after the core */
  starter?: string[]
}

/* ---------- quiz ---------- */

export interface QuizAnswers {
  minecraft: string
  content: Content
  modStyle?: ModStyle
  players: number
}

export interface Pick {
  core: CoreId
  alternatives: CoreId[]
  memory: number
  /** the hybrid asked for has no build for this version, so a plugin core was picked instead */
  fallback?: boolean
}

/** Compares dotted Minecraft versions (1.20.1 < 1.21 < 26.1). Non-numeric parts count as 0. */
export function compareMc(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0)
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d
  }
  return 0
}

/** Memory to start with: by what runs on the server and how many people play. Never more than half the computer's RAM. */
export function memoryFor(content: Content, players: number, totalMb = 16384): number {
  const base = content === 'vanilla' ? 2048 : content === 'plugins' ? 3072 : 6144
  const extra = Math.max(0, Math.ceil((players - 10) / 10)) * 1024
  const cap = Math.max(1024, Math.floor(totalMb / 2 / 512) * 512)
  return Math.min(base + extra, cap)
}

/**
 * The core the quiz recommends. `supported` lists, per core, the Minecraft versions it has builds for;
 * a core missing from it is treated as unknown (allowed).
 */
export function recommend(a: QuizAnswers, supported: Partial<Record<CoreId, string[]>>, totalMb?: number): Pick {
  const ok = (c: CoreId) => !supported[c] || supported[c]!.includes(a.minecraft)
  const first = (list: CoreId[]) => list.filter(ok)
  const memory = memoryFor(a.content, a.players, totalMb)
  const done = (list: CoreId[], fallback?: boolean): Pick => {
    const avail = first(list)
    const core = avail[0] ?? list[0]
    return { core, alternatives: avail.filter((c) => c !== core).slice(0, 3), memory, ...(fallback ? { fallback } : {}) }
  }
  switch (a.content) {
    case 'vanilla':
      return done(['vanilla', 'paper'])
    case 'plugins':
      // Paper is the safe default; Purpur for more gameplay switches
      return done(['paper', 'purpur', 'vanilla'])
    case 'mods': {
      const modern = compareMc(a.minecraft, '1.20.2') >= 0
      const style = a.modStyle ?? 'light'
      if (style === 'fabric' || style === 'forge' || style === 'neoforge') return done([style, ...(['fabric', 'neoforge', 'forge'] as CoreId[]).filter((c) => c !== style)])
      if (style === 'content') return done(modern ? ['neoforge', 'forge', 'fabric'] : ['forge', 'neoforge', 'fabric'])
      return done(['fabric', modern ? 'neoforge' : 'forge'])
    }
    case 'both': {
      const modern = compareMc(a.minecraft, '1.20.2') >= 0
      const hybrids: CoreId[] = modern ? ['youer', 'mohist'] : ['mohist', 'youer']
      if (first(hybrids).length) return done(hybrids)
      return { ...done(['paper', 'purpur']), fallback: true }
    }
  }
}

/** Plugins or mods worth having on a fresh server of this core (Modrinth slugs). The first ones are picked by default. */
export function starterSet(core: CoreId): { slug: string; picked: boolean }[] {
  switch (CORES[core].kind) {
    case 'plugins':
      return [
        { slug: 'luckperms', picked: true },
        { slug: 'essentialsx', picked: true },
        { slug: 'worldedit', picked: true },
        { slug: 'coreprotect', picked: false },
        { slug: 'chunky', picked: false },
        { slug: 'spark', picked: false }
      ]
    case 'mods':
      return core === 'fabric'
        ? [
            { slug: 'fabric-api', picked: true },
            { slug: 'lithium', picked: true },
            { slug: 'ferrite-core', picked: true },
            { slug: 'chunky', picked: false },
            { slug: 'spark', picked: false }
          ]
        : [
            { slug: 'ferrite-core', picked: true },
            { slug: 'chunky', picked: false },
            { slug: 'spark', picked: false }
          ]
    case 'hybrid':
      return [
        { slug: 'luckperms', picked: true },
        { slug: 'essentialsx', picked: false }
      ]
    default:
      return []
  }
}

/* ---------- server.properties ---------- */

export function parseProperties(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('!')) continue
    const i = line.search(/[=:]/)
    if (i < 0) continue
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return out
}

/** Applies `patch` to the file text, keeping comments and order; new keys go to the end. */
export function patchProperties(text: string, patch: Record<string, string>): string {
  const left = new Map(Object.entries(patch))
  const lines = text.split(/\r?\n/).map((raw) => {
    const line = raw.trim()
    if (!line || line.startsWith('#')) return raw
    const i = line.search(/[=:]/)
    if (i < 0) return raw
    const key = line.slice(0, i).trim()
    if (!left.has(key)) return raw
    const v = left.get(key)!
    left.delete(key)
    return `${key}=${v}`
  })
  while (lines.length && lines[lines.length - 1] === '') lines.pop()
  for (const [k, v] of left) lines.push(`${k}=${v}`)
  return lines.join('\n') + '\n'
}

/** The settings shown in the panel: key and kind. Values outside these stay as they are. */
export const PROPERTY_FIELDS = [
  { key: 'motd', kind: 'text' },
  { key: 'max-players', kind: 'number' },
  { key: 'gamemode', kind: 'enum', options: ['survival', 'creative', 'adventure', 'spectator'] },
  { key: 'difficulty', kind: 'enum', options: ['peaceful', 'easy', 'normal', 'hard'] },
  { key: 'pvp', kind: 'bool' },
  { key: 'online-mode', kind: 'bool' },
  { key: 'white-list', kind: 'bool' },
  { key: 'allow-flight', kind: 'bool' },
  { key: 'spawn-protection', kind: 'number' },
  { key: 'view-distance', kind: 'number' },
  { key: 'simulation-distance', kind: 'number' },
  { key: 'level-seed', kind: 'text' }
] as const
export type PropertyKey = (typeof PROPERTY_FIELDS)[number]['key'] | 'server-port'

/* ---------- console ---------- */

/** Who joined or left, from one console line (vanilla, Paper and the mod loaders print the same text). */
export function playerEvent(raw: string): { join?: string; leave?: string } {
  // Paper and EssentialsX color these lines (ESC[38;5;11m…ESC[0m); chat text can never hold ESC, so stripping it is safe
  const line = raw.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
  // the whole message must be the server's own: a player typing "]: Steve joined the game" in chat
  // shows up as "...]: <Bob> ]: Steve joined the game" and must not add Steve
  const j = /^(?:\[[^\]]*\] ?)+: ([A-Za-z0-9_]{1,16}) joined the game$/.exec(line.trimEnd()) ?? /^([A-Za-z0-9_]{1,16}) joined the game$/.exec(line.trimEnd())
  if (j) return { join: j[1] }
  const l = /^(?:\[[^\]]*\] ?)+: ([A-Za-z0-9_]{1,16}) left the game$/.exec(line.trimEnd()) ?? /^([A-Za-z0-9_]{1,16}) left the game$/.exec(line.trimEnd())
  if (l) return { leave: l[1] }
  return {}
}
/** The line a server prints once it accepts players. */
export const isReadyLine = (line: string) => /\bDone \(\d+[.,]\d+s\)!/.test(line)
