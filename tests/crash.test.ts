import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diagnoseCrash, javaForClassVersion } from '../src/shared/crash.ts'

test('Fabric: a missing dependency with names', () => {
  const log = `[main/ERROR]: Incompatible mods found!
net.fabricmc.loader.impl.FormattedException: Some of your mods are incompatible with the game or each other!
A potential solution has been determined, this may resolve your problem:
	 - Install Sodium, any version.
More details:
	 - Mod 'Sodium Extra' (sodium-extra) 0.5.4+mc1.20.1 requires any version of mod 'Sodium' (sodium), which is missing!`
  const f = diagnoseCrash(log)
  assert.equal(f.length, 1)
  assert.equal(f[0].kind, 'missing-dependency')
  assert.deepEqual(f[0].mods, ['sodium-extra'])
  assert.equal(f[0].install, 'sodium')
  assert.equal(f[0].names.sodium, 'Sodium')
})

test('Fabric: older wording of a missing dependency', () => {
  const f = diagnoseCrash(` - Mod 'Mod Menu' (modmenu) 7.2.2 requires any version of fabric-api, which is missing!`)
  assert.equal(f[0].kind, 'missing-dependency')
  assert.equal(f[0].install, 'fabric-api')
})

test('Fabric: a mod for another Minecraft version and an outdated loader', () => {
  const log = ` - Mod 'Lithium' (lithium) 0.15.0 requires version 1.21.1 of 'Minecraft' (minecraft), but only the wrong version is present: 1.20.1!
 - Mod 'Iris' (iris) 1.8.0 requires version 0.16.0 or later of 'Fabric Loader' (fabricloader), but only the wrong version is present: 0.15.11!
 - Mod 'Sodium Extra' (sodium-extra) 0.6 requires version 0.6.0 or later of mod 'Sodium' (sodium), but only the wrong version is present: 0.5.13!`
  const f = diagnoseCrash(log)
  assert.deepEqual(f.map((x) => x.kind), ['wrong-game-version', 'loader-too-old', 'wrong-dependency'])
  assert.deepEqual(f[0].mods, ['lithium'])
  assert.equal(f[2].install, 'sodium')
  assert.equal(f[1].detail, '≥ 0.16.0')
  assert.equal(f[2].detail, '≥ 0.6.0 / 0.5.13')
})

test('an outdated loader is reported once, not once per module', () => {
  const log = ` - Mod 'Fabric API' (fabric-api) 0.92.12 requires version 0.16.10 or later of mod 'Fabric Loader' (fabricloader), but only the wrong version is present: 0.16.9!
 - Mod 'Fabric Object Builder API (v1)' (fabric-object-builder-api-v1) 11.1.5 requires version 0.16.10 or later of mod 'Fabric Loader' (fabricloader), but only the wrong version is present: 0.16.9!`
  const f = diagnoseCrash(log)
  assert.equal(f.length, 1)
  assert.deepEqual(f[0].mods, ['fabric-api'])
})

test('Fabric: two incompatible mods', () => {
  const f = diagnoseCrash(` - Mod 'OptiFabric' (optifabric) 1.14.3 is incompatible with any version of mod 'Sodium' (sodium), but a matching version is present: 0.5.13!`)
  assert.equal(f[0].kind, 'incompatible')
  assert.deepEqual(f[0].mods, ['optifabric', 'sodium'])
})

test('Forge / NeoForge: missing and outdated mandatory dependencies', () => {
  const log = `Missing or unsupported mandatory dependencies:
	Mod ID: 'architectury', Requested by: 'roughlyenoughitems', Expected range: '[13.0.0,)', Actual version: '[MISSING]'
	Mod ID: 'cloth_config', Requested by: 'roughlyenoughitems', Expected range: '[15,)', Actual version: '11.1.106'
	Mod ID: 'minecraft', Requested by: 'create', Expected range: '[1.21.1,1.21.2)', Actual version: '1.20.1'`
  const f = diagnoseCrash(log)
  assert.deepEqual(f.map((x) => x.kind), ['missing-dependency', 'wrong-dependency', 'wrong-game-version'])
  assert.equal(f[0].install, 'architectury')
  assert.deepEqual(f[2].mods, ['create'])
})

test('memory, Java version and graphics', () => {
  assert.equal(diagnoseCrash('Exception in thread "Render thread" java.lang.OutOfMemoryError: Java heap space')[0].kind, 'memory')
  assert.equal(diagnoseCrash('Error occurred during initialization of VM\nCould not reserve enough space for object heap')[0].kind, 'memory-reserve')
  const j = diagnoseCrash('java.lang.UnsupportedClassVersionError: x/Y has been compiled by a more recent version of the Java Runtime (class file version 65.0), this version of the Java Runtime only recognizes class file versions up to 61.0')
  assert.equal(j[0].kind, 'java-version')
  assert.equal(j[0].detail, '21/17')
  assert.equal(diagnoseCrash('[Render thread/ERROR]: GLFW error 65542: WGL: The driver does not appear to support OpenGL')[0].kind, 'graphics')
  assert.equal(javaForClassVersion(52), 8)
})

test('crash-report suspects, unless a specific finding names the same mod', () => {
  const report = `---- Minecraft Crash Report ----
Description: Rendering overlay
Suspected Mods:
	Sodium (sodium), Version: 0.5.13
	Iris (iris), Version: 1.7.0`
  const f = diagnoseCrash('', report)
  assert.deepEqual(f.map((x) => [x.kind, x.mods[0]]), [['suspect', 'sodium'], ['suspect', 'iris']])
  const g = diagnoseCrash(` - Mod 'Iris' (iris) 1.7 is incompatible with any version of mod 'OptiFabric' (optifabric)`, report)
  assert.deepEqual(g.map((x) => x.kind), ['incompatible', 'suspect'])
  assert.equal(g[1].mods[0], 'sodium')
})

test('Mixin errors name the mod; platform ids are never offered', () => {
  const f = diagnoseCrash('org.spongepowered.asm.mixin.transformer.throwables.MixinTransformerError: Mixin [create.mixins.json:SomeMixin] from mod create failed injection check')
  assert.equal(f[0].kind, 'suspect')
  assert.deepEqual(f[0].mods, ['create'])
  assert.deepEqual(diagnoseCrash(` - Mod 'X' (x) 1 requires any version of mod 'Minecraft' (minecraft), which is missing!`), [])
})

test('log4j XML lines are read too, and a clean log gives nothing', () => {
  const xml = `<log4j:Message><![CDATA[Exception in thread "main" java.lang.OutOfMemoryError: Java heap space]]></log4j:Message>`
  assert.equal(diagnoseCrash(xml)[0].kind, 'memory')
  assert.deepEqual(diagnoseCrash('[Render thread/INFO]: Stopping!\n[main/INFO]: Loaded 12 mods'), [])
})
