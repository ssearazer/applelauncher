// Pure helpers with no Electron or DOM imports, so tests can run them in plain Node.

/** NeoForge versions encode the game version: 21.1.x → 1.21.1, 20.4.x → 1.20.4, 26.1.x → 26.1 */
export function neoForgeMatches(neo: string, mc: string): boolean {
  const [a, b] = neo.split('.')
  if (Number(a) >= 26) return mc === (b === '0' ? a : `${a}.${b}`) || mc.startsWith(`${a}.${b}.`)
  return mc === (b === '0' ? `1.${a}` : `1.${a}.${b}`)
}

export function splitArgs(s: string): string[] {
  // a token is a run of non-space chars and quoted segments, so -Dfoo="a b" stays whole
  return (s.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []).map((a) => a.replace(/"/g, ''))
}

/** Java the game will get from Mojang. shortcut: inferred from the version id; exact value lives in the installed version json. */
export function javaFor(mc: string): number {
  const m = /^1\.(\d+)(?:\.(\d+))?/.exec(mc)
  if (!m) return /^\d{2}\./.test(mc) ? 25 : 21
  const minor = Number(m[1]), patch = Number(m[2] ?? 0)
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21
  if (minor >= 18) return 17
  if (minor === 17) return 16
  return 8
}

export interface PackTarget { minecraft: string; loader: 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt'; loaderVersion?: string }

/** Prism / MultiMC mmc-pack.json → game + loader. */
export function fromMmcPack(json: { components?: { uid: string; version?: string }[] }): PackTarget {
  const v = (uid: string) => json.components?.find((c) => c.uid === uid)?.version
  const minecraft = v('net.minecraft')
  if (!minecraft) throw new Error('В mmc-pack.json нет версии Minecraft')
  const pairs = [['fabric', 'net.fabricmc.fabric-loader'], ['quilt', 'org.quiltmc.quilt-loader'], ['neoforge', 'net.neoforged'], ['forge', 'net.minecraftforge']] as const
  for (const [loader, uid] of pairs) if (v(uid)) return { minecraft, loader, loaderVersion: v(uid) }
  return { minecraft, loader: 'vanilla' }
}

/** A version json as TLauncher (and the vanilla launcher) stores it → game + loader. */
export function fromVersionJson(json: {
  id?: string; inheritsFrom?: string; jar?: string; libraries?: { name?: string }[]; arguments?: { game?: unknown[] }; minecraftArguments?: string
}): PackTarget {
  const libs = (json.libraries ?? []).map((l) => l.name ?? '')
  const lib = (re: RegExp) => libs.map((n) => re.exec(n)?.[1]).find(Boolean)
  const args = [...(json.arguments?.game ?? []).filter((a): a is string => typeof a === 'string'), ...(json.minecraftArguments?.split(' ') ?? [])]
  const arg = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined }
  const isMc = (s?: string) => !!s && /^(1\.\d+(\.\d+)?|\d{2}\.\d+(\.\d+)?)$/.test(s)
  const minecraft = [json.inheritsFrom, arg('--fml.mcVersion'), lib(/^net\.fabricmc:intermediary:(.+)$/), lib(/^org\.quiltmc:hashed:(.+)$/), json.jar, json.id].find(isMc)
  if (!minecraft) throw new Error('Не удалось определить версию Minecraft сборки')
  const fabric = lib(/^net\.fabricmc:fabric-loader:(.+)$/)
  if (fabric) return { minecraft, loader: 'fabric', loaderVersion: fabric }
  const quilt = lib(/^org\.quiltmc:quilt-loader:(.+)$/)
  if (quilt) return { minecraft, loader: 'quilt', loaderVersion: quilt }
  const neo = arg('--fml.neoForgeVersion') ?? lib(/^net\.neoforged:neoforge:(.+?)(?::.*)?$/)
  if (neo) return { minecraft, loader: 'neoforge', loaderVersion: neo }
  const forge = arg('--fml.forgeVersion') ?? lib(/^net\.minecraftforge:(?:forge|fmlloader):([^:]+)/)
  // forge coordinates look like 1.20.1-47.2.0 or 1.7.10-10.13.4.1614-1.7.10
  if (forge) return { minecraft, loader: 'forge', loaderVersion: forge.replace(`${minecraft}-`, '').replace(`-${minecraft}`, '') }
  return { minecraft, loader: 'vanilla' }
}

/** Readable text for any thrown value; AggregateError (parallel downloads) has an empty message of its own. */
export function errorText(e: unknown): string {
  if (e instanceof AggregateError && e.errors.length) {
    const first = errorText(e.errors[0])
    return e.errors.length > 1 ? `Не удалось скачать файлов: ${e.errors.length}. Первая ошибка: ${first}` : first
  }
  if (e instanceof Error) return e.message || (e as { code?: string }).code || e.name
  return String(e)
}

/**
 * The first JSON object in a model reply. Skips <think> blocks and code fences and balances braces
 * outside of strings, so prose before or after the object does not break parsing.
 */
export function extractJson(text: string): unknown {
  const src = text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/i, '')
  for (let start = src.indexOf('{'); start >= 0; start = src.indexOf('{', start + 1)) {
    let depth = 0, inStr = false, esc = false
    for (let i = start; i < src.length; i++) {
      const c = src[i]
      if (inStr) {
        if (esc) esc = false
        else if (c === '\\') esc = true
        else if (c === '"') inStr = false
      } else if (c === '"') inStr = true
      else if (c === '{') depth++
      else if (c === '}' && --depth === 0) {
        try {
          return JSON.parse(src.slice(start, i + 1))
        } catch {
          break // not valid JSON from this brace; try the next one
        }
      }
    }
  }
  throw new Error('В ответе модели нет JSON-объекта')
}

/** Single-line display text from untrusted input: control characters removed, spaces collapsed, length capped. */
export function cleanText(s: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t
}

/** Pulls the version out of a release tag or version string: "v1.2.3", "applelauncherv1.2.3", "release-1.2" -> "1.2.3" / "1.2". */
export function versionFromTag(tag: string): string {
  const m = /(\d+(?:\.\d+){0,2})(-beta\.\d+)?/i.exec(tag)
  return m ? m[1] + (m[2]?.toLowerCase() ?? '') : ''
}

/**
 * True when version `a` (e.g. "v1.2.0" or "applelauncherv1.2.3") is newer than `b`. Compares numeric parts; a missing part counts as 0.
 * A beta comes before its release: 1.4.2-beta.1 < 1.4.2-beta.2 < 1.4.2.
 */
export function isNewer(a: string, b: string): boolean {
  // always [major, minor, patch, beta]: "1" is 1.0.0, so the beta mark never lands in the minor's place
  const parts = (v: string) => {
    const [num, beta] = versionFromTag(v).split('-beta.')
    const n = num.split('.').map((s) => Number.parseInt(s, 10) || 0)
    return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, beta === undefined ? Infinity : Number(beta)]
  }
  const x = parts(a), y = parts(b)
  for (const i of [0, 1, 2, 3]) {
    if (x[i] !== y[i]) return x[i] > y[i]
  }
  return false
}

/** True for a beta version such as 1.4.2-beta.1. */
export const isBeta = (v: string) => /-beta\.\d+$/.test(versionFromTag(v))

/** Text of a generateContent answer: the text parts of the first candidate, joined (empty when there is none). */
export function geminiText(data: unknown): string {
  const d = data as { candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[] }
  const parts = d?.candidates?.[0]?.content?.parts
  if (!Array.isArray(parts)) return ''
  return parts.map((p) => (typeof p?.text === 'string' && !p.thought ? p.text : '')).join('')
}

/**
 * Search hits from several queries mixed in turn (first of each list, then second of each, ...), duplicates removed,
 * so every theme of a request stays represented when only the first `max` can be used.
 */
export function interleaveHits<T extends { project_id: string }>(lists: T[][], max: number): T[] {
  const out: T[] = []
  const seen = new Set<string>()
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const h = l[i]
      if (h && out.length < max && !seen.has(h.project_id)) {
        seen.add(h.project_id)
        out.push(h)
      }
    }
  }
  return out
}

/**
 * True when a failure means the AI quota is used up or requests are throttled (HTTP 429, "rate limit",
 * "quota", insufficient credits), i.e. adding or changing the API key can help. Accepts an Error, a string or anything else.
 */
export function isAiLimitError(e: unknown): boolean {
  const text = e instanceof Error ? e.message : typeof e === 'string' ? e : ''
  return /\b429\b|rate.?limit|quota|insufficient.{0,12}credits|лимит/i.test(text)
}

/**
 * sha256 (lower-case hex) from a GitHub release asset `digest` field ("sha256:<64 hex>").
 * Anything else (missing, other algorithm, malformed) gives undefined: the caller must then refuse the file.
 */
export function sha256FromDigest(digest: unknown): string | undefined {
  const m = typeof digest === 'string' ? /^sha256:([0-9a-f]{64})$/i.exec(digest.trim()) : null
  return m ? m[1].toLowerCase() : undefined
}

const GEMINI_HOST = 'https://generativelanguage.googleapis.com'

/**
 * URL of Gemini's generateContent for a model. With `proxy` (an https base URL of the developer's own server, which keeps the
 * API key itself) requests go there instead of straight to Google; the path stays the same, so the proxy can just forward it.
 * A proxy that is not https is ignored: the launcher never sends the player's prompts over plain http.
 */
export function aiEndpoint(model: string, proxy?: string): string {
  const base = proxy && /^https:\/\/[^\s/]+/i.test(proxy.trim()) ? proxy.trim().replace(/\/+$/, '') : GEMINI_HOST
  return `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`
}

/** The bundled cape mod build for this game version (Fabric 1.20.2+), or undefined. */
export function capeModFor(minecraft: string): string | undefined {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(minecraft)
  if (!m) return undefined
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)]
  if (a >= 26) return 'mc26.jar'
  if (a !== 1) return undefined
  if (b === 21 && c >= 9) return 'mc1.21.9.jar'
  if (b === 21 && c >= 5) return 'mc1.21.5.jar'
  if ((b === 20 && c >= 2) || b === 21) return 'mc1.20.2.jar'
  return undefined
}
