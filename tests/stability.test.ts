import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CRASH_WINDOW, beginSession, emptyStability, isPatchUpdate, markGood, recentCrashes, rollbackTarget, scrubReport } from '../src/shared/stability.ts'

test('crash reports lose the home folder, user name, e-mails, codes and keys', () => {
  const home = 'C:\\Users\\Vasya'
  const raw = [
    'Error at C:\\Users\\Vasya\\AppData\\Roaming\\AppleLauncher\\x.json',
    'also C:/Users/Vasya/Desktop and D:\\Users\\Petya\\game',
    'at http://localhost:5173/@fs/D:/win/C/Users/Kolya/repo/x.js and /home/olga/.config',
    'player Vasya wrote to vasya.p@mail.ru',
    'code ALS1-AbCdEf_123-xyz key sk-or-v1-abcdef0123',
    'token 0123456789abcdef0123456789abcdef0123',
    'at node_modules/react-dom@19.0.0/cjs/react-dom.js:12'
  ].join('\n')
  const out = scrubReport(raw, home, 'Vasya')
  for (const leak of ['Vasya', 'Petya', 'Kolya', 'olga', 'mail.ru', 'ALS1-AbCdEf', 'sk-or-v1', '0123456789abcdef0123']) assert.ok(!out.includes(leak), `${leak} leaked:\n${out}`)
  assert.ok(out.includes('~\\AppData\\Roaming\\AppleLauncher'), out)
  // package versions in stack traces are not mistaken for e-mails
  assert.ok(out.includes('react-dom@19.0.0'), out)
})

test('mini-fix: same major and minor, higher patch, no betas', () => {
  assert.equal(isPatchUpdate('1.5.0', '1.5.1'), true)
  assert.equal(isPatchUpdate('1.5.1', '1.5.3'), true)
  assert.equal(isPatchUpdate('1.5.1', '1.6.0'), false)
  assert.equal(isPatchUpdate('1.5.1', '2.5.2'), false)
  assert.equal(isPatchUpdate('1.5.1', '1.5.1'), false)
  assert.equal(isPatchUpdate('1.5.2', '1.5.1'), false)
  assert.equal(isPatchUpdate('1.5.0', '1.5.1-beta.1'), false)
  assert.equal(isPatchUpdate('1.5.1-beta.2', '1.5.1'), false)
  assert.equal(isPatchUpdate('', '1.5.1'), false)
})

test('an unclean run of the same version counts as a crash', () => {
  let s = beginSession(emptyStability(), '1.5.1', 1000)
  s = beginSession(s, '1.5.1', 2000) // the first never closed
  assert.equal(recentCrashes(s, '1.5.1', 3000), 1)
  s.session!.clean = true
  s = beginSession(s, '1.5.1', 4000)
  assert.equal(recentCrashes(s, '1.5.1', 5000), 1)
  // an unclean run of another version is not counted against this one
  s = beginSession(s, '1.5.2', 6000)
  assert.equal(recentCrashes(s, '1.5.2', 7000), 0)
})

test('a run closed from Task Manager (no crash dump) is not a crash', () => {
  let s = beginSession(emptyStability(), '1.5.5', 1000)
  s = beginSession(s, '1.5.5', 2000, false) // killed from outside: never closed, but nothing fell
  assert.equal(recentCrashes(s, '1.5.5', 3000), 0)
  s = beginSession(s, '1.5.5', 4000, true) // this time a dump was found
  assert.equal(recentCrashes(s, '1.5.5', 5000), 1)
})

test('old crashes and crashes before "stay" do not count', () => {
  const now = 10 * CRASH_WINDOW
  const s = { ...emptyStability(), crashes: [{ version: '1.5.1', at: now - CRASH_WINDOW - 1 }, { version: '1.5.1', at: now - 100 }, { version: '1.5.1', at: now - 50 }] }
  assert.equal(recentCrashes(s, '1.5.1', now), 2)
  assert.equal(recentCrashes({ ...s, stayed: { '1.5.1': now - 70 } }, '1.5.1', now), 1)
})

test('rollback goes to the newest good older version, else the newest older stable release', () => {
  assert.equal(rollbackTarget('1.5.2', ['1.4.2', '1.5.0'], ['1.5.1', '1.5.0']), '1.5.0')
  assert.equal(rollbackTarget('1.5.2', [], ['1.4.2', '1.5.1', '1.5.0']), '1.5.1')
  assert.equal(rollbackTarget('1.5.2', ['1.5.3'], ['1.6.0-beta.1', '1.5.2']), undefined)
  assert.equal(rollbackTarget('1.5.2', [], ['1.5.1', '1.5.0'], ['1.5.1']), '1.5.0')
})

test('good versions are kept once', () => {
  const s = markGood(markGood(emptyStability(), '1.5.1'), '1.5.1')
  assert.deepEqual(s.good, ['1.5.1'])
})
