// Stops `npm run release` when the compiled app has an AI API key inside it.
// Anything inside an installed app can be extracted, so published builds should talk to a proxy instead (see src/main/ai-config.ts).
// Override on purpose with ALLOW_EMBEDDED_KEY=1.
import { existsSync, readFileSync } from 'node:fs'

if (process.env.ALLOW_EMBEDDED_KEY === '1') {
  console.warn('embedded key check skipped (ALLOW_EMBEDDED_KEY=1)')
  process.exit(0)
}

const bundle = 'out/main/index.js'
if (!existsSync(bundle)) {
  console.error(`\n  ${bundle} not found. Run "npm run build" first.\n`)
  process.exit(1)
}
const code = readFileSync(bundle, 'utf8')

const found = []
// 1) the exact key from .env, whatever format Google uses for it
if (existsSync('.env')) {
  const m = /^MAIN_VITE_GEMINI_KEY=(.+)$/m.exec(readFileSync('.env', 'utf8'))
  const key = m?.[1].trim()
  if (key && code.includes(key)) found.push('the MAIN_VITE_GEMINI_KEY value from .env')
}
// 2) anything shaped like a classic Google API key
if (/AIza[0-9A-Za-z_-]{35}/.test(code)) found.push('a string that looks like a Google API key (AIza...)')

if (found.length) {
  console.error(`\n  ${bundle} contains ${found.join(' and ')}.\n  Anyone can read it out of the installed app.\n  Remove MAIN_VITE_GEMINI_KEY from .env, set MAIN_VITE_AI_PROXY_URL to your own proxy, rebuild, and run the release again.\n  (ALLOW_EMBEDDED_KEY=1 overrides this check.)\n`)
  process.exit(1)
}
console.log('no API key inside the build: ok')
