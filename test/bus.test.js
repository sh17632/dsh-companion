import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { checkRate, inboundBody, inboundText, needsReply, parseInbound, peersFromSessions, recordSend, resolvePeer } from '../src/core/bus.js'

function fixture() {
  const sessions = fs.mkdtempSync(path.join(os.tmpdir(), 'bus-'))
  const make = (id, name) => {
    const dir = path.join(sessions, id)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'character.json'), JSON.stringify({ name }), 'utf8')
  }
  make('session-a', '千问')
  make('session-b', '大肥鱼')
  make('session-c', '大肥鱼')
  return sessions
}

test('互通：重名自动加短 ID', () => {
  const root = fixture()
  const peers = peersFromSessions(root)
  const labels = peers.map((peer) => peer.label)
  assert.equal(new Set(labels).size, labels.length)
  assert.ok(labels.some((label) => label.startsWith('大肥鱼·')))
})

test('互通：按 label / id 解析，重名时报候选', () => {
  const root = fixture()
  const peers = peersFromSessions(root)
  assert.equal(resolvePeer(peers, 'session-a').peer.name, '千问')
  const ambiguous = resolvePeer(peers, '大肥鱼')
  assert.equal(ambiguous.error, 'ambiguous-target')
  assert.equal(ambiguous.candidates.length, 2)
})

test('互通：消息头往返', () => {
  const text = inboundText('千问', '今晚来食堂吗')
  assert.match(text, /^\[来自 千问\]\n/)
  assert.deepEqual(parseInbound(text), { fromLabel: '千问' })
  assert.equal(parseInbound('普通消息'), null)
})

test('互通：每分钟限流', () => {
  const now = 1_000_000
  let state = { sent: [] }
  assert.equal(checkRate(state, 'a->b', now, 2).ok, true)
  state = recordSend(state, 'a->b', now)
  state = recordSend(state, 'a->b', now + 1000)
  const blocked = checkRate(state, 'a->b', now + 2000, 2)
  assert.equal(blocked.ok, false)
  assert.ok(blocked.retryAt > now)
  assert.equal(checkRate(state, 'a->b', now + 61_000, 2).ok, true)
})

test('互通：纯附和/道别不需要回', () => {
  assert.equal(needsReply('[来自 千问]\n嗯。'), false)
  assert.equal(needsReply('[来自 千问]\n好哦，我记住了。'), false)
  assert.equal(needsReply('[来自 千问]\n早点睡吧。'), false)
  assert.equal(needsReply('[来自 千问]\n你想吃什么？'), true)
  assert.equal(needsReply('[来自 千问]\n我是千问。火锅不错，再问问你想吃什么。'), true)
})

test('互通：正文去头', () => {
  assert.equal(inboundBody('[来自 千问]\n你好'), '你好')
})
