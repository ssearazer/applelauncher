/**
 * Explains why the game crashed from its log and crash report, without any AI: known messages of Fabric, Quilt, Forge,
 * NeoForge, Java and graphics drivers are turned into findings the window shows with a fix button.
 * Pure: the main process reads the files and maps mod ids to jar files (see main/crash.ts).
 */

export type CrashKind =
  | 'missing-dependency' // a mod needs another mod that is not installed
  | 'wrong-dependency' // a mod needs another version of an installed mod
  | 'wrong-game-version' // a mod is made for another Minecraft version
  | 'loader-too-old' // a mod needs a newer Fabric / Quilt loader
  | 'incompatible' // two mods cannot run together
  | 'duplicate' // the same mod is installed twice
  | 'wrong-loader' // a Fabric mod in a Forge profile or the other way round
  | 'suspect' // the crash report or a mixin error names a mod
  | 'memory' // the game ran out of memory
  | 'memory-reserve' // Java could not reserve the memory it was given
  | 'java-version' // a mod or the game needs a newer Java
  | 'graphics' // OpenGL / graphics driver problem

export interface CrashFinding {
  kind: CrashKind
  /** mod ids the finding is about, as the log names them (lower case) */
  mods: string[]
  /** a mod id to install or update (missing or outdated dependency) */
  install?: string
  /** human names from the log for those ids, when the log has them */
  names: Record<string, string>
  /** extra values: required version, Java version, file name */
  detail?: string
  /** the log line the finding comes from, shortened */
  line: string
}

// ids of things that are not mods: they are never offered for install or disabling
const PLATFORM = new Set(['minecraft', 'java', 'fabricloader', 'fabric-loader', 'quilt_loader', 'quilt-loader', 'forge', 'neoforge', 'fml', 'mixinextras'])

const clip = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ')
  return t.length > 2000 ? t.slice(0, 1999) + '…' : t // the card shows the whole line, wrapped; only a runaway line is cut
}

/** Java needed for a class file version (52 = 8, 61 = 17, 65 = 21, 69 = 25). */
export const javaForClassVersion = (v: number) => (v >= 53 ? v - 44 : 8)

/** "version 0.16.10 or later" → "≥ 0.16.10", "any version" → "*": the same short form in every language. */
const ver = (s: string) => s.trim().replace(/^version /i, '').replace(/^(.+?) or later$/i, '≥ $1').replace(/^any version$/i, '*')

export function diagnoseCrash(log: string, report = ''): CrashFinding[] {
  const text = `${report}\n${log}`
  const out: CrashFinding[] = []
  const seen = new Set<string>()
  const add = (f: CrashFinding) => {
    // one outdated loader is one problem, however many modules of a mod (Fabric API has dozens) complain about it
    const key = f.kind === 'loader-too-old' ? f.kind : `${f.kind}|${f.mods.join(',')}|${f.install ?? ''}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(f)
  }
  const lines = text.split(/\r?\n/)

  for (const raw of lines) {
    const line = raw.replace(/^.*?<!\[CDATA\[/, '').replace(/\]\]>.*$/, '')
    let m: RegExpExecArray | null

    // Fabric / Quilt: Mod 'Sodium Extra' (sodium-extra) 0.5 requires any version of mod 'Sodium' (sodium), which is missing!
    if ((m = /Mod '([^']+)' \(([\w.-]+)\)[^\n]*? requires [^\n]*?(?:of mod )?'([^']+)' \(([\w.-]+)\), which is missing/i.exec(line))) {
      const [, name, id, depName, dep] = m
      if (!PLATFORM.has(dep.toLowerCase())) add({ kind: 'missing-dependency', mods: [id.toLowerCase()], install: dep.toLowerCase(), names: { [id.toLowerCase()]: name, [dep.toLowerCase()]: depName }, line: clip(line) })
      continue
    }
    // older Fabric wording: requires any version of fabric-api, which is missing!
    if ((m = /Mod '([^']+)' \(([\w.-]+)\)[^\n]*? requires [^\n]*?(?:of )?([\w.-]+), which is missing/i.exec(line))) {
      const [, name, id, dep] = m
      if (!PLATFORM.has(dep.toLowerCase())) add({ kind: 'missing-dependency', mods: [id.toLowerCase()], install: dep.toLowerCase(), names: { [id.toLowerCase()]: name }, line: clip(line) })
      continue
    }
    // Fabric / Quilt: Mod 'X' (x) 1.0 requires version 1.21 of 'Minecraft' (minecraft), but only the wrong version is present: 1.20.1!
    if ((m = /Mod '([^']+)' \(([\w.-]+)\)[^\n]*? requires (.+?) of (?:mod )?'([^']+)' \(([\w.-]+)\), but only the wrong version is present: ([^!\s]+)/i.exec(line))) {
      const [, name, id, want, depName, dep, have] = m
      const d = dep.toLowerCase()
      const names = { [id.toLowerCase()]: name, [d]: depName }
      if (d === 'minecraft') add({ kind: 'wrong-game-version', mods: [id.toLowerCase()], names, detail: `${ver(want)} / ${have}`, line: clip(line) })
      else if (d === 'fabricloader' || d === 'quilt_loader') add({ kind: 'loader-too-old', mods: [id.toLowerCase()], names, detail: ver(want), line: clip(line) })
      else if (!PLATFORM.has(d)) add({ kind: 'wrong-dependency', mods: [id.toLowerCase()], install: d, names, detail: `${ver(want)} / ${have}`, line: clip(line) })
      continue
    }
    // Fabric / Quilt: Mod 'A' (a) 1.0 is incompatible with any version of mod 'B' (b), but ...
    if ((m = /Mod '([^']+)' \(([\w.-]+)\)[^\n]*? is incompatible with [^\n]*?(?:of mod )?'([^']+)' \(([\w.-]+)\)/i.exec(line))) {
      const [, name, id, otherName, other] = m
      add({ kind: 'incompatible', mods: [id.toLowerCase(), other.toLowerCase()], names: { [id.toLowerCase()]: name, [other.toLowerCase()]: otherName }, line: clip(line) })
      continue
    }
    // Forge / NeoForge: Mod ID: 'architectury', Requested by: 'rei', Expected range: '[13,)', Actual version: '[MISSING]'
    if ((m = /Mod ID: '([\w.-]+)', Requested by: '([\w.-]+)', Expected range: '([^']*)', Actual version: '([^']*)'/i.exec(line))) {
      const [, dep, by, range, actual] = m
      const d = dep.toLowerCase()
      if (d === 'minecraft') add({ kind: 'wrong-game-version', mods: [by.toLowerCase()], names: {}, detail: `${range} / ${actual}`, line: clip(line) })
      else if (d === 'forge' || d === 'neoforge') add({ kind: 'loader-too-old', mods: [by.toLowerCase()], names: {}, detail: range, line: clip(line) })
      else if (!PLATFORM.has(d)) add({ kind: /MISSING/i.test(actual) ? 'missing-dependency' : 'wrong-dependency', mods: [by.toLowerCase()], install: d, names: {}, detail: /MISSING/i.test(actual) ? undefined : `${range} / ${actual}`, line: clip(line) })
      continue
    }
    // duplicates: Fabric "Mod ID 'x' is provided by multiple ...", "duplicate mod" / Forge "Found duplicate mods" / "DuplicateModsFoundException"
    if ((m = /(?:duplicate[^\n]*?mod[^\n]*?|mod id\s*)'([\w.-]+)'(?:[^\n]*?(?:provided by|multiple|duplicate))?/i.exec(line)) && /duplicate|multiple/i.test(line)) {
      add({ kind: 'duplicate', mods: [m[1].toLowerCase()], names: {}, line: clip(line) })
      continue
    }
    // a jar made for another loader: "x.jar is a Fabric mod", "Found Fabric mod", "not a valid mod file"
    if ((m = /([\w.+\- ]+\.jar)[^\n]*?(?:is a (?:Fabric|Quilt|Forge|NeoForge) mod|not a valid mod file|was made for (?:Fabric|Forge|NeoForge|Quilt))/i.exec(line))) {
      add({ kind: 'wrong-loader', mods: [], names: {}, detail: m[1].trim().replace(/^.*[\\/]/, ''), line: clip(line) })
      continue
    }
    if (/java\.lang\.OutOfMemoryError/.test(line)) {
      add({ kind: 'memory', mods: [], names: {}, line: clip(line) })
      continue
    }
    if (/Could not reserve enough space for object heap|Invalid maximum heap size|Initial heap size set to a larger value/i.test(line)) {
      add({ kind: 'memory-reserve', mods: [], names: {}, line: clip(line) })
      continue
    }
    // UnsupportedClassVersionError: ... compiled by a more recent version of the Java Runtime (class file version 65.0), ... up to 61.0
    if ((m = /class file version (\d+)(?:\.\d+)?\)?,? this version of the Java Runtime only recognizes class file versions up to (\d+)/i.exec(line))) {
      add({ kind: 'java-version', mods: [], names: {}, detail: `${javaForClassVersion(Number(m[1]))}/${javaForClassVersion(Number(m[2]))}`, line: clip(line) })
      continue
    }
    if (/Pixel format not accelerated|GLFW error 65542|WGL: The driver does not appear to support OpenGL|No OpenGL context|EXCEPTION_ACCESS_VIOLATION[^\n]*(?:atio6axx|nvoglv|ig\d+icd|amdxx)|Couldn't set pixel format/i.test(line)) {
      add({ kind: 'graphics', mods: [], names: {}, line: clip(line) })
      continue
    }
    // Mixin errors and crash-report suspects name the mod that broke: "... from mod sodium", "Suspected Mods: Sodium (sodium)"
    if ((m = /Mixin [^\n]*? from mod ([\w.-]+)/i.exec(line)) || (m = /from mod ([\w.-]+)\b[^\n]*failed/i.exec(line))) {
      const id = m[1].toLowerCase()
      if (!PLATFORM.has(id)) add({ kind: 'suspect', mods: [id], names: {}, line: clip(line) })
      continue
    }
  }

  // crash report: "Suspected Mod(s):" followed by "\tName (id)" lines, or on one line
  const sus = /Suspected Mods?(?:\(s\))?:\s*([^\n]*(?:\n\s+[^\n]+)*)/i.exec(report)
  if (sus) {
    for (const mm of sus[1].matchAll(/([^\n,(]+?)\s*\(([\w.-]+)\)/g)) {
      const id = mm[2].toLowerCase()
      if (!PLATFORM.has(id) && id !== 'unknown') add({ kind: 'suspect', mods: [id], names: { [id]: mm[1].trim() }, line: clip(`Suspected Mods: ${mm[1].trim()} (${mm[2]})`) })
    }
  }

  // the specific findings say more than a mod being "suspected"
  const named = new Set(out.filter((f) => f.kind !== 'suspect').flatMap((f) => f.mods))
  return out.filter((f) => f.kind !== 'suspect' || !f.mods.some((id) => named.has(id))).slice(0, 12)
}
