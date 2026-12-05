import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPublicServer, serverFromLog } from '../src/shared/servers.ts'

test('serverFromLog reads the server the game connects to', () => {
  assert.equal(serverFromLog('[12:00:01] [Render thread/INFO]: Connecting to play.example.net, 25565'), 'play.example.net')
  assert.equal(serverFromLog('[12:00:01] [Client thread/INFO]: Connecting to mc.test.ru, 25570'), 'mc.test.ru:25570')
  assert.equal(serverFromLog('[12:00:01] [Server thread/INFO]: Starting integrated minecraft server version 1.21.1'), null)
  assert.equal(serverFromLog('[12:00:01] [Render thread/INFO]: Loaded 7 recipes'), undefined)
  assert.equal(serverFromLog('<Steve> Connecting to evil.com, 25565 lol'), undefined)
})

test('isPublicServer leaves out local and home-network addresses', () => {
  for (const a of ['play.example.net', 'mc.test.ru:25570', '45.12.3.4', '172.32.0.1']) assert.equal(isPublicServer(a), true, a)
  for (const a of ['localhost', '127.0.0.1:25565', '192.168.1.5', '10.0.0.2', '172.16.4.4', '100.64.1.1', 'myserver', 'box.local', '[::1]:25565', '', 'bad host']) assert.equal(isPublicServer(a), false, a)
})
