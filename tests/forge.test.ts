import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forgeArtifact, forgeVersionsFor } from '../src/shared/forge.ts'

const xml = `<metadata><versioning><versions>
<version>1.8.9-11.15.1.1890-1.8.9</version><version>1.8.9-11.15.1.2318-1.8.9</version><version>1.8.9-11.15.1.1902-1.8.9</version>
<version>1.8-11.14.4.1577</version><version>1.12.2-14.23.5.2860</version><version>1.7.10-10.13.4.1614-1.7.10</version>
<version>1.7.10-10.13.0.1180-1.7.10pre4</version><version>1.20.1-47.3.0</version><version>1.20.1-47.10.1</version>
</versions></versioning></metadata>`

test('forge versions per game version, recommended first', () => {
  assert.deepEqual(forgeVersionsFor(xml, '1.8.9'), ['11.15.1.2318', '11.15.1.1902', '11.15.1.1890'])
  assert.deepEqual(forgeVersionsFor(xml, '1.8.9', { '1.8.9-recommended': '11.15.1.1902' }), ['11.15.1.1902', '11.15.1.2318', '11.15.1.1890'])
  assert.deepEqual(forgeVersionsFor(xml, '1.8'), ['11.14.4.1577'])
  assert.deepEqual(forgeVersionsFor(xml, '1.7.10'), ['10.13.4.1614'])
  assert.deepEqual(forgeVersionsFor(xml, '1.20.1'), ['47.10.1', '47.3.0'])
  assert.deepEqual(forgeVersionsFor(xml, '1.21'), [])
})

test('maven artifact names', () => {
  assert.equal(forgeArtifact(xml, '1.8.9', '11.15.1.2318'), '1.8.9-11.15.1.2318-1.8.9')
  assert.equal(forgeArtifact(xml, '1.8', '11.14.4.1577'), '1.8-11.14.4.1577')
  assert.equal(forgeArtifact(xml, '1.12.2', '14.23.5.2860'), '1.12.2-14.23.5.2860')
  assert.equal(forgeArtifact(xml, '1.12.2', '1.0'), undefined)
})
