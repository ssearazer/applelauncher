import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { autostartEntry, defaultGameDir, importStartDir, javaExecutable, looksLikeJava, mojangRuntimePlatform, xdgConfigHome, xdgDataHome } from '../src/shared/platform.ts'

test('mojangRuntimePlatform picks Mojang\'s runtime key per OS and CPU', () => {
  assert.equal(mojangRuntimePlatform('win32', 'x64'), 'windows-x64')
  assert.equal(mojangRuntimePlatform('win32', 'arm64'), 'windows-arm64')
  assert.equal(mojangRuntimePlatform('win32', 'ia32'), 'windows-x86')
  assert.equal(mojangRuntimePlatform('linux', 'x64'), 'linux')
  assert.equal(mojangRuntimePlatform('linux', 'ia32'), 'linux-i386')
  assert.equal(mojangRuntimePlatform('linux', 'arm64'), undefined) // Mojang ships no aarch64 Linux Java
  assert.equal(mojangRuntimePlatform('darwin', 'arm64'), 'mac-os-arm64')
  assert.equal(mojangRuntimePlatform('freebsd', 'x64'), undefined)
})

test('javaExecutable points at the right binary in a Mojang runtime', () => {
  assert.equal(javaExecutable('/r/x', 'linux'), join('/r/x', 'bin', 'java'))
  assert.equal(javaExecutable('/r/x', 'win32'), join('/r/x', 'bin', 'javaw.exe'))
  assert.equal(javaExecutable('/r/x', 'darwin'), join('/r/x', 'jre.bundle', 'Contents', 'Home', 'bin', 'java'))
})

test('looksLikeJava accepts java launchers on every OS and nothing else', () => {
  assert.ok(looksLikeJava('/usr/lib/jvm/java-21-openjdk/bin/java'))
  assert.ok(looksLikeJava('C:\\Program Files\\Java\\bin\\javaw.exe'))
  assert.ok(looksLikeJava('D:\\jdk\\bin\\java.exe'))
  assert.ok(!looksLikeJava('/usr/bin/javac'))
  assert.ok(!looksLikeJava('/usr/bin/notjava'))
  assert.ok(!looksLikeJava('/home/me/java.sh'))
})

test('XDG folders honour absolute env values and fall back to the usual defaults', () => {
  assert.equal(xdgDataHome({}, '/home/me'), join('/home/me', '.local', 'share'))
  assert.equal(xdgDataHome({ XDG_DATA_HOME: '/data' }, '/home/me'), '/data')
  assert.equal(xdgDataHome({ XDG_DATA_HOME: 'relative/dir' }, '/home/me'), join('/home/me', '.local', 'share'))
  assert.equal(xdgConfigHome({}, '/home/me'), join('/home/me', '.config'))
  assert.equal(xdgConfigHome({ XDG_CONFIG_HOME: '/cfg' }, '/home/me'), '/cfg')
})

test('defaultGameDir keeps the Windows folder and uses XDG data on Linux', () => {
  assert.equal(defaultGameDir('win32', 'C:\\AppData', 'C:\\Users\\me', {}), join('C:\\AppData', '.applelauncher'))
  assert.equal(defaultGameDir('linux', '/home/me/.config', '/home/me', {}), join('/home/me', '.local', 'share', 'applelauncher'))
  assert.equal(defaultGameDir('linux', '/home/me/.config', '/home/me', { XDG_DATA_HOME: '/data' }), join('/data', 'applelauncher'))
})

test('importStartDir finds Prism and the vanilla launcher folders', () => {
  assert.equal(importStartDir('prism', 'linux', '/home/me/.config', '/home/me', {}), join('/home/me', '.local', 'share', 'PrismLauncher', 'instances'))
  assert.equal(importStartDir('tlauncher', 'linux', '/home/me/.config', '/home/me', {}), join('/home/me', '.minecraft', 'versions'))
  assert.equal(importStartDir('prism', 'win32', 'C:\\AppData', 'C:\\Users\\me', {}), join('C:\\AppData', 'PrismLauncher/instances'))
})

test('autostartEntry is a valid desktop entry with the path quoted', () => {
  const e = autostartEntry('/home/me/My Apps/AppleLauncher.AppImage')
  assert.ok(e.startsWith('[Desktop Entry]\n'))
  assert.ok(e.includes('Exec="/home/me/My Apps/AppleLauncher.AppImage"\n'))
  assert.ok(autostartEntry('/a/b"c$d').includes('Exec="/a/b\\"c\\$d"'))
})
