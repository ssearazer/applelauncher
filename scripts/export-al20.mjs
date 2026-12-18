// Copies the 2.0 splash and "what's new" clips (src/renderer/src/al20) to the site: node scripts/export-al20.mjs <site folder>
// The site has no bundler, so the module becomes a plain script that sets window.AL20.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const site = process.argv[2]
if (!site) throw new Error('usage: node scripts/export-al20.mjs <site folder>')
const src = join(import.meta.dirname, '../src/renderer/src/al20')
const js = readFileSync(join(src, 'al20.js'), 'utf8').replace(/^export (const|function) /gm, '$1 ')
writeFileSync(join(site, 'al20.js'), `// generated from applelauncher src/renderer/src/al20/al20.js by scripts/export-al20.mjs: edit it there\n;(() => {\n${js}\nwindow.AL20 = { SPLASH_END, splashSound, playSplash, playTour, playAll }\n})()\n`)
writeFileSync(join(site, 'al20.css'), readFileSync(join(src, 'al20.css'), 'utf8'))
console.log('al20.js and al20.css written to', site)
