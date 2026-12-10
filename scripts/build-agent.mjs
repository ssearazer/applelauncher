// Builds the "play from the phone" helper (remote-agent/agent.cs) with the C# compiler that comes with Windows.
// Output: build/remote/AppleLauncherRemote.exe, packed into the Windows installer (see electron-builder.yml).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

if (process.platform !== 'win32') {
  console.log('build-agent: Windows only, skipped')
  process.exit(0)
}
const fw = join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319')
const csc = join(fw, 'csc.exe')
if (!existsSync(csc)) throw new Error(`C# compiler not found: ${csc}`)
mkdirSync('build/remote', { recursive: true })
execFileSync(
  csc,
  ['/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', '/win32icon:build\\icon.ico', `/r:${join(fw, 'System.Web.Extensions.dll')}`, '/out:build\\remote\\AppleLauncherRemote.exe', 'remote-agent\\agent.cs'],
  { stdio: 'inherit' }
)
console.log('build-agent: build/remote/AppleLauncherRemote.exe')
