// Forge versions from the official maven list (files.minecraftforge.net's web pages changed and can no longer be read).
// Maven names look like "1.20.1-47.3.0", "1.12.2-14.23.5.2860" or, for 1.7 and 1.8, "1.8.9-11.15.1.2318-1.8.9".

/** Forge versions (without the game version) for one Minecraft version: the recommended one first, then newest to oldest. */
export function forgeVersionsFor(metadataXml: string, mc: string, promos: Record<string, string> = {}): string[] {
  const all = [...metadataXml.matchAll(/<version>([^<]+)<\/version>/g)].map((m) => m[1].trim())
  const prefix = `${mc}-`
  const out: string[] = []
  for (const v of all) {
    if (!v.startsWith(prefix)) continue
    let rest = v.slice(prefix.length)
    if (rest.endsWith(`-${mc}`)) rest = rest.slice(0, -(mc.length + 1))
    // other suffixes are branch builds (e.g. "-prerelease", "-1.7.10pre4"): not offered
    if (!/^\d+(\.\d+)+$/.test(rest)) continue
    out.push(rest)
  }
  const num = (s: string) => s.split('.').map(Number)
  out.sort((a, b) => {
    const x = num(a), y = num(b)
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0)
    return 0
  })
  const best = promos[`${mc}-recommended`] ?? promos[`${mc}-latest`]
  if (best && out.includes(best)) return [best, ...out.filter((v) => v !== best)]
  return out
}

/** The name Forge's maven uses for one build, as the list itself spells it ("1.8-11.14.4.1577" has no suffix, "1.8.9-…-1.8.9" has one). */
export function forgeArtifact(metadataXml: string, mc: string, version: string): string | undefined {
  const names = [`${mc}-${version}-${mc}`, `${mc}-${version}`]
  return names.find((n) => metadataXml.includes(`<version>${n}</version>`))
}
