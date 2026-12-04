// A beta build started by hand (workflow_dispatch, e.g. from the Telegram bot): sets the beta version in package.json for this
// build only and writes its release notes. Nothing is committed. Usage: BETA_VERSION=1.4.2-beta.1 BETA_NOTES="..." node scripts/prepare-beta.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const version = process.env.BETA_VERSION ?? ''
if (!/^\d+\.\d+\.\d+-beta\.\d+$/.test(version)) {
  console.error(`not a beta version: "${version}" (expected like 1.4.2-beta.1)`)
  process.exit(1)
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
pkg.version = version
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n')

const notes = (process.env.BETA_NOTES ?? '').trim().slice(0, 4000) || 'Fixes and improvements.'
writeFileSync(
  'build/release-notes.md',
  `## 🧪 AppleLauncher v${version} (beta)

This is a **beta version** for supporters who switched on beta versions in the launcher. It may contain bugs.

### What's new
${notes}

### 💬 Found a bug?
Write to [@applelaunchersupport](https://t.me/applelaunchersupport).
`
)
console.log(`beta ${version} prepared`)
