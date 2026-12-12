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
}

export type HostState = 'stopped' | 'starting' | 'running' | 'stopping'
export interface HostStatus {
  id: string
  state: HostState
  players: string[]
  startedAt?: number
}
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
