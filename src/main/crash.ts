import { existsSync } from 'node:fs'
import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import yauzl from 'yauzl'
import { diagnoseCrash } from '../shared/crash'
import type { CrashDiagnosis, CrashHelp } from '../shared/types'
import { AI_API_KEY, AI_PROXY_URL } from './ai-config'
import { findProjectForModId, listMods } from './mods'
import { listSnapshots } from './snapshots'
import { sessions } from './sessions'
import { getInstance, instanceDir, logsDir } from './store'

/*
 * Crash help without AI: reads the end of the game log and the newest crash report, finds known problems
 * (shared/crash.ts) and ties every mod id the log names to the jar that declares it.
 */

const LOG_TAIL = 1_500_000

/** The last `bytes` of a text file (game logs of big modpacks reach tens of megabytes). */
async function tail(file: string, bytes: number): Promise<string> {
  if (!existsSync(file)) return ''
  const size = (await stat(file)).size
  const fh = await open(file, 'r')
  try {
    const len = Math.min(size, bytes)
    const buf = Buffer.alloc(len)
    await fh.read(buf, 0, len, size - len)
    return buf.toString('utf8')
  } finally {
    await fh.close()
  }
}

async function newestCrashReport(instanceId: string): Promise<string> {
  const dir = join(instanceDir(instanceId), 'crash-reports')
  if (!existsSync(dir)) return ''
  const last = (await readdir(dir)).filter((f) => f.endsWith('.txt')).sort().at(-1)
  return last ? await tail(join(dir, last), 200_000) : ''
}

/* ---------- mod ids declared inside the jars ---------- */

const META_FILES = new Set(['fabric.mod.json', 'quilt.mod.json', 'META-INF/mods.toml', 'META-INF/neoforge.mods.toml'])
const idCache = new Map<string, { key: string; ids: string[] }>()

function readMetaFiles(jar: string): Promise<Record<string, string>> {
  return new Promise((resolve) => {
    const out: Record<string, string> = {}
    yauzl.open(jar, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return resolve(out)
      zip.on('entry', (e: yauzl.Entry) => {
        if (!META_FILES.has(e.fileName) || e.uncompressedSize > 512_000) return zip.readEntry()
        zip.openReadStream(e, (er, s) => {
          if (er || !s) return zip.readEntry()
          const chunks: Buffer[] = []
          s.on('data', (c: Buffer) => chunks.push(c))
          s.on('end', () => {
            out[e.fileName] = Buffer.concat(chunks).toString('utf8')
            zip.readEntry()
          })
          s.on('error', () => zip.readEntry())
        })
      })
      zip.on('end', () => {
        zip.close()
        resolve(out)
      })
      zip.on('error', () => resolve(out))
      zip.readEntry()
    })
  })
}

/** Mod ids a jar declares (Fabric, Quilt, Forge and NeoForge metadata), cached by size and modification time. */
async function modIds(jar: string): Promise<string[]> {
  const st = await stat(jar).catch(() => undefined)
  if (!st) return []
  const key = `${st.size}:${st.mtimeMs}`
  const hit = idCache.get(jar)
  if (hit?.key === key) return hit.ids
  const meta = await readMetaFiles(jar)
  const ids = new Set<string>()
  try {
    if (meta['fabric.mod.json']) ids.add(String(JSON.parse(meta['fabric.mod.json']).id ?? ''))
  } catch {
    // not valid JSON: the id stays unknown
  }
  try {
    if (meta['quilt.mod.json']) ids.add(String(JSON.parse(meta['quilt.mod.json']).quilt_loader?.id ?? ''))
  } catch {
    // ignored as above
  }
  for (const f of ['META-INF/mods.toml', 'META-INF/neoforge.mods.toml']) {
    for (const m of (meta[f] ?? '').matchAll(/^\s*modId\s*=\s*"([^"]+)"/gm)) ids.add(m[1])
  }
  const list = [...ids].filter(Boolean).map((s) => s.toLowerCase())
  idCache.set(jar, { key, ids: list })
  return list
}

/* ---------- the diagnosis ---------- */

export async function diagnose(instanceId: string): Promise<CrashDiagnosis> {
  const inst = getInstance(instanceId)
  const [log, report] = await Promise.all([tail(join(logsDir(), 'latest-game.log'), LOG_TAIL), newestCrashReport(inst.id)])
  const raw = diagnoseCrash(log, report)

  const mods = inst.loader === 'vanilla' ? [] : await listMods(inst.id)
  const dir = join(instanceDir(inst.id), 'mods')
  const byId = new Map<string, CrashHelp['files']>()
  if (raw.some((f) => f.mods.length || f.install)) {
    for (const m of mods) {
      for (const id of await modIds(join(dir, m.file))) {
        const list = byId.get(id) ?? []
        list.push({ file: m.file, title: m.title, enabled: m.enabled, source: m.source, projectId: m.projectId })
        byId.set(id, list)
      }
    }
  }

  const findings: CrashHelp[] = []
  for (const f of raw) {
    let files = f.mods.flatMap((id) => byId.get(id) ?? [])
    if (f.kind === 'wrong-loader' && f.detail) files = mods.filter((m) => m.file === f.detail || m.file === `${f.detail}.disabled`).map((m) => ({ file: m.file, title: m.title, enabled: m.enabled }))
    // for a missing or outdated dependency the requesting mod is context; the fix is the dependency
    let install: CrashHelp['install']
    let enable: CrashHelp['enable']
    const present = f.install ? byId.get(f.install) ?? [] : []
    if (f.kind === 'missing-dependency' && present.length && present.every((x) => !x.enabled)) enable = present.map(({ file, title }) => ({ file, title }))
    else if (f.install) install = await findProjectForModId(inst.id, f.install).catch(() => undefined)
    const names = [...new Set([...f.mods, ...(f.install ? [f.install] : [])].map((id) => f.names[id] ?? byId.get(id)?.[0]?.title ?? id))]
    findings.push({ kind: f.kind, files: [...new Map(files.map((x) => [x.file, x])).values()], install, enable, names, detail: f.detail, line: f.line })
  }

  const updateSnapshot = (await listSnapshots(inst.id)).find((s) => s.reason === 'update')
  // the mods changed after the last game that ran for at least a minute: going back is the most likely fix
  const lastGood = sessions().filter((s) => s.instanceId === inst.id && s.dur >= 60_000).reduce((t, s) => Math.max(t, s.at + s.dur), 0)
  const fresh = !!updateSnapshot && updateSnapshot.created > lastGood
  return { findings, updateSnapshot, fresh, aiAvailable: !!(AI_API_KEY || AI_PROXY_URL) }
}
