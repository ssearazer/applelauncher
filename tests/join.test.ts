import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPublicServer, serverFromLog } from '../src/shared/servers.ts'

test('serverFromLog reads the server the game connects to', () => {
  assert.equal(serverFromLog('[12:00:01] [Render thread/INFO]: Connecting to play.example.net, 25565'), 'play.example.net')
  assert.equal(serverFromLog('[12:00:01] [Client thread/INFO]: Connecting to mc.test.ru, 25570'), 'mc.test.ru:25570')
  assert.equal(serverFromLog('[12:00:01] [Server thread/INFO]: Starting integrated minecraft server version 1.21.1'), null)
  assert.equal(serverFromLog('[12:00:01] [Render thread/INFO]: Loaded 7 recipes'), undefined)
  assert.equal(serverFromLog('<Steve> Connecting to evil.com, 25565 lol'), undefined)
  // Fabric and newer versions write log4j XML
  assert.equal(serverFromLog('    <log4j:Message><![CDATA[Connecting to hot.twenture.ru, 25565]]></log4j:Message>'), 'hot.twenture.ru')
  assert.equal(serverFromLog('<log4j:Message><![CDATA[Connecting to mc.test.ru, 25570]]></log4j:Message>'), 'mc.test.ru:25570')
  assert.equal(serverFromLog('    <log4j:Message><![CDATA[Starting integrated minecraft server version 26.3]]></log4j:Message>'), null)
  // a world opened with e4mc, and the world closing
  assert.equal(serverFromLog('    <log4j:Message><![CDATA[Domain assigned: quiet-fox-12.au.e4mc.link]]></log4j:Message>'), 'quiet-fox-12.au.e4mc.link')
  assert.equal(serverFromLog('[12:00:01] [e4mc-quiclime/INFO]: Domain assigned: abc.e4mc.link'), 'abc.e4mc.link')
  assert.equal(serverFromLog('    <log4j:Message><![CDATA[Domain assigned: evil.com]]></log4j:Message>'), undefined)
  assert.equal(serverFromLog('[12:00:01] [Server thread/INFO]: Stopping server'), null)
  // a chat message saying the same words is not the game connecting
  assert.equal(serverFromLog('[12:00:01] [Render thread/INFO]: [CHAT] <Steve> ]: Connecting to evil.com, 25565'), undefined)
  assert.equal(serverFromLog('    <log4j:Message><![CDATA[[CHAT] <Steve> Connecting to evil.com, 25565]]></log4j:Message>'), undefined)
})

test('isPublicServer leaves out local and home-network addresses', () => {
  for (const a of ['play.example.net', 'mc.test.ru:25570', '45.12.3.4', '172.32.0.1']) assert.equal(isPublicServer(a), true, a)
  for (const a of ['localhost', '127.0.0.1:25565', '192.168.1.5', '10.0.0.2', '172.16.4.4', '100.64.1.1', 'myserver', 'box.local', '[::1]:25565', '', 'bad host']) assert.equal(isPublicServer(a), false, a)
})
