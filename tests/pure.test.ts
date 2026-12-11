import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { safeJoin } from '../src/main/safe-path.ts'
import { offlineUuid } from '../src/main/offline.ts'
import { aiEndpoint, errorText, fromMmcPack, fromVersionJson, isNewer, javaFor, neoForgeMatches, sha256FromDigest, splitArgs, versionFromTag } from '../src/shared/pure.ts'

test('neoForgeMatches maps NeoForge versions to the game version', () => {
  assert.ok(neoForgeMatches('21.1.77', '1.21.1'))
  assert.ok(neoForgeMatches('20.4.237', '1.20.4'))
  assert.ok(neoForgeMatches('21.0.167', '1.21'))
  assert.ok(!neoForgeMatches('21.1.77', '1.21'))
  assert.ok(!neoForgeMatches('20.4.237', '1.21.1'))
  assert.ok(neoForgeMatches('26.1.0.1-beta', '26.1'))
})

test('splitArgs keeps quoted values together', () => {
  assert.deepEqual(splitArgs('-XX:+UseG1GC  -Dfoo="a b" "-Dx=1"'), ['-XX:+UseG1GC', '-Dfoo=a b', '-Dx=1'])
  assert.deepEqual(splitArgs('"-Dpath=C:\My Games" -Xss2m'), ['-Dpath=C:\My Games', '-Xss2m'])
  assert.deepEqual(splitArgs('   '), [])
})

test('safeJoin refuses paths that leave the base', () => {
  const base = resolve('/tmp/inst')
  assert.equal(safeJoin(base, 'mods/a.jar'), join(base, 'mods', 'a.jar'))
  assert.throws(() => safeJoin(base, '../evil.jar'))
  assert.throws(() => safeJoin(base, 'mods/../../evil'))
  assert.throws(() => safeJoin(base, resolve('/etc/passwd')))
  assert.throws(() => safeJoin(base, 'a\0b'))
})

test('javaFor follows Mojang requirements', () => {
  assert.equal(javaFor('1.8.9'), 8)
  assert.equal(javaFor('1.16.5'), 8)
  assert.equal(javaFor('1.17.1'), 16)
  assert.equal(javaFor('1.20.4'), 17)
  assert.equal(javaFor('1.20.5'), 21)
  assert.equal(javaFor('1.21.4'), 21)
  assert.equal(javaFor('26.1'), 25)
})


test('fromMmcPack', () => {
  assert.deepEqual(fromMmcPack({ components: [{ uid: 'net.minecraft', version: '1.20.1' }, { uid: 'net.minecraftforge', version: '47.2.0' }] }), { minecraft: '1.20.1', loader: 'forge', loaderVersion: '47.2.0' })
  assert.deepEqual(fromMmcPack({ components: [{ uid: 'net.minecraft', version: '1.21.1' }] }), { minecraft: '1.21.1', loader: 'vanilla' })
  assert.throws(() => fromMmcPack({ components: [] }))
})

test('fromVersionJson', () => {
  assert.deepEqual(fromVersionJson({ id: 'Fabric pack', inheritsFrom: '1.21.1', libraries: [{ name: 'net.fabricmc:fabric-loader:0.16.5' }] }), { minecraft: '1.21.1', loader: 'fabric', loaderVersion: '0.16.5' })
  assert.deepEqual(fromVersionJson({ id: 'My pack', libraries: [{ name: 'net.minecraftforge:forge:1.20.1-47.2.0:universal' }], arguments: { game: ['--fml.mcVersion', '1.20.1'] } }), { minecraft: '1.20.1', loader: 'forge', loaderVersion: '47.2.0' })
  assert.deepEqual(fromVersionJson({ id: 'Old', jar: '1.7.10', libraries: [{ name: 'net.minecraftforge:forge:1.7.10-10.13.4.1614-1.7.10' }] }), { minecraft: '1.7.10', loader: 'forge', loaderVersion: '10.13.4.1614' })
  assert.deepEqual(fromVersionJson({ id: 'Neo', arguments: { game: ['--fml.neoForgeVersion', '21.1.77', '--fml.mcVersion', '1.21.1'] } }), { minecraft: '1.21.1', loader: 'neoforge', loaderVersion: '21.1.77' })
  assert.deepEqual(fromVersionJson({ id: '1.20.4' }), { minecraft: '1.20.4', loader: 'vanilla' })
  assert.throws(() => fromVersionJson({ id: 'Something' }))
})

test('errorText unwraps AggregateError', () => {
  assert.equal(errorText(new AggregateError([new Error('HTTP 404 x')])), 'HTTP 404 x')
  assert.match(errorText(new AggregateError([new Error('a'), new Error('b')])), /2.*a$/)
  assert.equal(errorText(Object.assign(new Error(''), { code: 'ECONNRESET' })), 'ECONNRESET')
})

test('offlineUuid matches the server offline-mode UUID', () => {
  assert.equal(offlineUuid('Notch'), 'b50ad385829d3141a2167e7d7539ba7f')
})

test('isNewer: short versions are padded, the first release "applelauncherv1" is never newer', () => {
  assert.equal(isNewer('1', '1.5.1'), false)
  assert.equal(isNewer('applelauncherv1', '1.5.1'), false)
  assert.equal(isNewer('1.5.1', '1'), true)
  assert.equal(isNewer('2', '1.9.9'), true)
  assert.equal(isNewer('1.5', '1.5.0'), false)
  assert.equal(isNewer('1.5.0', '1.5'), false)
  assert.equal(isNewer('1.5', '1.5.0-beta.3'), true)
  assert.equal(isNewer('1', '1.0.0-beta.1'), true)
})

test('isNewer compares release versions numerically', () => {
  assert.equal(isNewer('1.2.0', '1.1.0'), true)
  assert.equal(isNewer('v1.2', '1.1.9'), true)
  assert.equal(isNewer('1.10.0', '1.9.0'), true)
  assert.equal(isNewer('1.1.0', '1.1.0'), false)
  assert.equal(isNewer('1.0.9', '1.1.0'), false)
  assert.equal(isNewer('applelauncherv1.2.3', '1.2.0'), true)
  assert.equal(isNewer('applelauncherv1.2.3', '1.2.3'), false)
  assert.equal(versionFromTag('applelauncherv1.2.3'), '1.2.3')
  assert.equal(versionFromTag('v1.4.2-beta.3'), '1.4.2-beta.3')
  assert.equal(versionFromTag('v1.10'), '1.10')
})

import {
  buildSharedPack, decodeShareCode, encodeShareCode, parsePackFile, parseShareInput, parseSharedPack, serializePack, SHARE_PREFIX, type KnownMod
} from '../src/shared/pack-share.ts'

const sampleMods: KnownMod[] = [
  { enabled: true, title: 'Sodium', source: 'modrinth', projectId: 'AANobbMI', versionId: 'u1OEa3ra' },
  { enabled: true, title: 'Lithium', source: 'modrinth', projectId: 'gvQqBUqZ', versionId: 'ZSNsJrPI' },
  { enabled: true, title: 'JEI', source: 'curseforge', projectId: '238222', versionId: '5101000' },
  { enabled: false, title: 'Off mod', source: 'modrinth', projectId: 'offoffoff', versionId: 'v1' },
  { enabled: true, title: 'Mystery', source: undefined },
  { enabled: true, title: 'Sodium again', source: 'modrinth', projectId: 'AANobbMI', versionId: 'other' }
]
const sampleInst = { name: 'Друзья 1.21', minecraft: '1.21.1', loader: 'fabric' as const, loaderVersion: '0.16.9', icon: 'sword' as const }

test('buildSharedPack keeps enabled identified mods once and reports the rest', () => {
  const { pack, skipped } = buildSharedPack(sampleInst, sampleMods)
  assert.deepEqual(pack.mods.map((m) => m.title), ['Sodium', 'Lithium', 'JEI'])
  assert.deepEqual(skipped, ['Mystery'])
  assert.equal(pack.loaderVersion, '0.16.9')
})

test('share code round-trips and is a single clean line', () => {
  const { pack } = buildSharedPack(sampleInst, sampleMods)
  const code = encodeShareCode(pack)
  assert.ok(code.startsWith(SHARE_PREFIX))
  assert.ok(/^[A-Za-z0-9_-]+$/.test(code))
  assert.deepEqual(decodeShareCode(code), pack)
  // chats add spaces, line breaks and quotes
  const messy = `  «${code.slice(0, 20)}\n ${code.slice(20)}»  `
  assert.deepEqual(decodeShareCode(`Держи: ${messy}`.replace('Держи: ', '')), pack)
  assert.deepEqual(parseShareInput(code), pack)
})

test('applepack file round-trips, with and without BOM', () => {
  const { pack } = buildSharedPack(sampleInst, sampleMods)
  const text = serializePack(pack)
  assert.deepEqual(parsePackFile(text), pack)
  assert.deepEqual(parsePackFile('﻿' + text), pack)
  assert.deepEqual(parseShareInput(text), pack)
})

test('shared packs from untrusted input are validated', () => {
  const ok = buildSharedPack(sampleInst, sampleMods).pack
  assert.throws(() => parseSharedPack(null))
  assert.throws(() => parseSharedPack({ ...ok, format: 'mrpack' }), /не сборка/)
  assert.throws(() => parseSharedPack({ ...ok, version: 99 }), /новой/)
  assert.throws(() => parseSharedPack({ ...ok, loader: 'evil' }))
  assert.throws(() => parseSharedPack({ ...ok, minecraft: '../../x' }))
  assert.throws(() => parseSharedPack({ ...ok, mods: [{ source: 'modrinth', projectId: '../x', versionId: 'v', title: 't' }] }))
  assert.throws(() => parseSharedPack({ ...ok, mods: [{ source: 'github', projectId: 'a', versionId: 'v', title: 't' }] }))
  assert.throws(() => parseSharedPack({ ...ok, loader: 'vanilla' }), /без загрузчика/)
  const clean = parseSharedPack({ ...ok, name: '  <b>Hi</b>\n', icon: 'nope', loaderVersion: 'a b', extra: 1 })
  assert.equal(clean.name, 'b Hi /b')
  assert.equal(clean.icon, undefined)
  assert.equal(clean.loaderVersion, undefined)
  assert.ok(!('extra' in clean))
})

test('broken or hostile codes give a readable error', () => {
  assert.throws(() => decodeShareCode('hello'), /APPLE1-/)
  assert.throws(() => decodeShareCode('APPLE1-@@@@'), /повреждён/)
  assert.throws(() => decodeShareCode('APPLE1-AAAA'), /повреждён/)
  const { pack } = buildSharedPack(sampleInst, sampleMods)
  assert.throws(() => decodeShareCode(encodeShareCode(pack).slice(0, -12)), /повреждён/)
  assert.throws(() => parsePackFile('{not json'), /повреждён/)
  // a tiny code that inflates to far more than the limit must not be expanded
  const bomb = 'APPLE1-' + (await_zip()).toString('base64url')
  assert.throws(() => decodeShareCode(bomb))
})

function await_zip(): Buffer {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (process.getBuiltinModule('node:zlib') as typeof import('node:zlib')).deflateRawSync(Buffer.alloc(16 * 1024 * 1024, 0x20))
}

test('a pack with thousands of mods still fits into one code', () => {
  const mods: KnownMod[] = Array.from({ length: 3000 }, (_, i) => ({ enabled: true, title: `Mod number ${i}`, source: 'modrinth', projectId: `proj${i}xyz`, versionId: `ver${i}abcd` }))
  const { pack, skipped } = buildSharedPack(sampleInst, mods)
  assert.equal(pack.mods.length, 3000)
  assert.equal(skipped.length, 0)
  const code = encodeShareCode(pack)
  assert.equal(decodeShareCode(code).mods.length, 3000)
  assert.equal(parseShareInput(serializePack(pack)).mods.length, 3000)
})

test('sha256FromDigest accepts only a well-formed sha256 digest', () => {
  const hex = 'ab'.repeat(32)
  assert.equal(sha256FromDigest(`sha256:${hex}`), hex)
  assert.equal(sha256FromDigest(`SHA256:${hex.toUpperCase()}`), hex)
  assert.equal(sha256FromDigest(undefined), undefined)
  assert.equal(sha256FromDigest(''), undefined)
  assert.equal(sha256FromDigest('sha256:'), undefined)
  assert.equal(sha256FromDigest('sha256:abc'), undefined)
  assert.equal(sha256FromDigest(`sha1:${'ab'.repeat(20)}`), undefined)
  assert.equal(sha256FromDigest(`sha256:${'zz'.repeat(32)}`), undefined)
  assert.equal(sha256FromDigest(42), undefined)
})

test('aiEndpoint goes to Google by default and to an https proxy when one is set', () => {
  const google = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
  assert.equal(aiEndpoint('gemini-2.5-flash'), google)
  assert.equal(aiEndpoint('gemini-2.5-flash', ''), google)
  assert.equal(aiEndpoint('gemini-2.5-flash', 'https://ai.example.com/'), 'https://ai.example.com/v1beta/models/gemini-2.5-flash:generateContent')
  assert.equal(aiEndpoint('gemini-2.5-flash', ' https://ai.example.com/gw// '), 'https://ai.example.com/gw/v1beta/models/gemini-2.5-flash:generateContent')
  // plain http or junk is ignored rather than leaking prompts
  assert.equal(aiEndpoint('gemini-2.5-flash', 'http://ai.example.com'), google)
  assert.equal(aiEndpoint('gemini-2.5-flash', 'not a url'), google)
  assert.equal(aiEndpoint('a/b'), 'https://generativelanguage.googleapis.com/v1beta/models/a%2Fb:generateContent')
})

test('isNewer puts a beta before its release and after the previous one', () => {
  assert.equal(isNewer('1.4.2-beta.1', '1.4.1'), true)
  assert.equal(isNewer('1.4.2-beta.2', '1.4.2-beta.1'), true)
  assert.equal(isNewer('1.4.2-beta.10', '1.4.2-beta.9'), true)
  assert.equal(isNewer('1.4.2', '1.4.2-beta.5'), true)
  assert.equal(isNewer('1.4.2-beta.5', '1.4.2'), false)
  assert.equal(isNewer('1.4.2-beta.1', '1.4.2-beta.1'), false)
  assert.equal(isNewer('v1.4.1', 'v1.4.1'), false)
})

test('capeModFor picks the cape mod build for a game version', async () => {
  const { capeModFor } = await import('../src/shared/pure.ts')
  assert.equal(capeModFor('26.3'), 'mc26.jar')
  assert.equal(capeModFor('26.1.2'), 'mc26.jar')
  assert.equal(capeModFor('1.21.11'), 'mc1.21.9.jar')
  assert.equal(capeModFor('1.21.9'), 'mc1.21.9.jar')
  assert.equal(capeModFor('1.21.8'), 'mc1.21.5.jar')
  assert.equal(capeModFor('1.21.5'), 'mc1.21.5.jar')
  assert.equal(capeModFor('1.21.4'), 'mc1.20.2.jar')
  assert.equal(capeModFor('1.21'), 'mc1.20.2.jar')
  assert.equal(capeModFor('1.20.2'), 'mc1.20.2.jar')
  assert.equal(capeModFor('1.20.1'), undefined)
  assert.equal(capeModFor('25w14a'), undefined)
})
