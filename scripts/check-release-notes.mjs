// Stops `npm run release` when build/release-notes.md is missing or still describes an older version.
// electron-builder puts that file into the GitHub release as its description.
import { existsSync, readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const file = 'build/release-notes.md'
if (!existsSync(file)) {
  console.error(`\n  ${file} not found. Write the changelog for v${version} there first.\n`)
  process.exit(1)
}
if (!readFileSync(file, 'utf8').includes(`v${version}`)) {
  console.error(`\n  ${file} does not mention v${version} - it still holds the notes of an older release.\n  Update it (the title should be "## AppleLauncher v${version}") and run the release again.\n`)
  process.exit(1)
}
console.log(`release notes for v${version}: ok`)
