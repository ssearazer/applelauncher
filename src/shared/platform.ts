import { join } from 'node:path'

/* Everything that differs between Windows, Linux and macOS lives here as pure functions, so it can be unit-tested on any OS. */

/** Key of Mojang's Java runtime index (launchermeta.mojang.com/v1/products/java-runtime) for this OS and CPU; undefined when Mojang ships none. */
export function mojangRuntimePlatform(platform: string, arch: string): string | undefined {
  if (platform === 'win32') return arch === 'arm64' ? 'windows-arm64' : arch === 'ia32' ? 'windows-x86' : 'windows-x64'
  if (platform === 'linux') return arch === 'x64' ? 'linux' : arch === 'ia32' ? 'linux-i386' : undefined // no official aarch64 Linux runtimes
  if (platform === 'darwin') return arch === 'arm64' ? 'mac-os-arm64' : 'mac-os'
  return undefined
}

/** Path of the java executable inside a runtime folder downloaded from Mojang. */
export function javaExecutable(runtimeDir: string, platform: string): string {
  if (platform === 'win32') return join(runtimeDir, 'bin', 'javaw.exe')
  if (platform === 'darwin') return join(runtimeDir, 'jre.bundle', 'Contents', 'Home', 'bin', 'java')
  return join(runtimeDir, 'bin', 'java')
}

/** Whether a user-supplied path looks like a Java launcher (java, java.exe or javaw.exe). */
export const looksLikeJava = (p: string): boolean => /(^|[\\/])javaw?(\.exe)?$/i.test(p)

/** XDG_DATA_HOME if it is an absolute path, otherwise ~/.local/share. */
export function xdgDataHome(env: Record<string, string | undefined>, home: string): string {
  const x = env.XDG_DATA_HOME
  return x && (x.startsWith('/') || /^[A-Za-z]:[\\/]/.test(x)) ? x : join(home, '.local', 'share')
}

/** XDG_CONFIG_HOME if it is an absolute path, otherwise ~/.config. */
export function xdgConfigHome(env: Record<string, string | undefined>, home: string): string {
  const x = env.XDG_CONFIG_HOME
  return x && (x.startsWith('/') || /^[A-Za-z]:[\\/]/.test(x)) ? x : join(home, '.config')
}

/** Where the launcher keeps game files by default. Windows keeps its historical folder, so existing installs are unchanged. */
export function defaultGameDir(platform: string, appData: string, home: string, env: Record<string, string | undefined>): string {
  return platform === 'linux' ? join(xdgDataHome(env, home), 'applelauncher') : join(appData, '.applelauncher')
}

/** Folder the "import from Prism Launcher / TLauncher" dialog opens in. */
export function importStartDir(kind: 'prism' | 'tlauncher', platform: string, appData: string, home: string, env: Record<string, string | undefined>): string {
  if (platform === 'linux') return kind === 'prism' ? join(xdgDataHome(env, home), 'PrismLauncher', 'instances') : join(home, '.minecraft', 'versions')
  if (platform === 'darwin') return kind === 'prism' ? join(appData, 'PrismLauncher', 'instances') : join(appData, 'minecraft', 'versions')
  return join(appData, kind === 'prism' ? 'PrismLauncher/instances' : '.minecraft/versions')
}

/** Text of a freedesktop autostart entry (~/.config/autostart/applelauncher.desktop). */
export function autostartEntry(execPath: string): string {
  const quoted = `"${execPath.replace(/(["`$\\])/g, '\\$1')}"`
  return ['[Desktop Entry]', 'Type=Application', 'Name=AppleLauncher', `Exec=${quoted}`, 'Icon=applelauncher', 'Terminal=false', 'X-GNOME-Autostart-enabled=true', ''].join('\n')
}
