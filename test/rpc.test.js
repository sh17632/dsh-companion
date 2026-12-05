import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { apply } from '../src/dsh/index.js'

function makeCtx() {
  let route = null
  const ctx = {
    logger: { warn: () => {}, info: () => {} },
    systemPrompt: { context: () => () => {}, section: () => () => {} },
    effect: (fn) => fn(),
    on: () => () => {},
    get: (name) => (name === 'connection'
      ? { fetch: { register: (value) => { route = value; return () => {} } } }
      : undefined),
  }
  return { ctx, getRoute: () => route }
}

async function call(route, endpoint, payload) {
  const response = await route.fetch({ json: async () => ({ endpoint, payload }) })
  return response.json()
}

async function withRuntime(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-http-'))
  try {
    const { ctx, getRoute } = makeCtx()
    delete globalThis[Symbol.for('dsh.companion.runtime')]
    apply(ctx, { character: { id: 'http' }, store: { root } })
    const route = getRoute()
    assert.ok(route, 'http route registered')
    assert.equal(route.path, '/api/companion')
    return await fn((endpoint, payload) => call(route, endpoint, payload), root)
  } finally {
    await new Promise((r) => setTimeout(r, 30))
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
}

test('snapshot 返回状态与记忆', async () => {
  await withRuntime(async (rpc) => {
    const result = await rpc('snapshot', {})
    assert.equal(result.ok, true)
    assert.equal(result.value.characterId, 'http')
    assert.equal(result.value.memories.length, 0)
    assert.equal(result.value.state.affection, 0)
  })
})

test('memory.add / update / remove 走通', async () => {
  await withRuntime(async (rpc) => {
    const added = await rpc('memory.add', { kind: 'fact', text: '我喜欢吉他', importance: 0.8 })
    assert.equal(added.ok, true)
    const id = added.value.added[0].id

    let snapshot = await rpc('snapshot', {})
    assert.equal(snapshot.value.memories.length, 1)
    assert.equal(snapshot.value.memories[0].text, '我喜欢吉他')

    const updated = await rpc('memory.update', { id, text: '我喜欢弹吉他', importance: 0.9 })
    assert.equal(updated.value.text, '我喜欢弹吉他')
    assert.equal(updated.value.importance, 0.9)

    const removed = await rpc('memory.remove', { id })
    assert.equal(removed.ok, true)

    snapshot = await rpc('snapshot', {})
    assert.equal(snapshot.value.memories.length, 0)
  })
})

test('失效的记忆不再出现在有效列表，但记录还在', async () => {
  await withRuntime(async (rpc) => {
    const added = await rpc('memory.add', { kind: 'fact', text: '旧喜好' })
    const id = added.value.added[0].id
    await rpc('memory.update', { id, enabled: false })

    const snapshot = await rpc('snapshot', {})
    const record = snapshot.value.memories.find((item) => item.id === id)
    assert.ok(record)
    assert.ok(record.validTo)
  })
})

test('情绪可直接设定并被范围钳制', async () => {
  await withRuntime(async (rpc) => {
    const set = await rpc('emotion.set', { affection: 42, trust: 0.8, valence: 0.5, arousal: 9 })
    assert.equal(set.ok, true)
    assert.equal(set.value.affection, 42)
    assert.equal(set.value.arousal, 1)

    const reset = await rpc('emotion.reset', {})
    assert.equal(reset.value.affection, 0)
  })
})

test('未知 endpoint 返回 not-found', async () => {
  await withRuntime(async (rpc) => {
    const result = await rpc('nope', {})
    assert.equal(result.ok, false)
    assert.equal(result.error.code, 'not-found')
  })
})

test('人设：读取、更新、小目条与命中', async () => {
  await withRuntime(async (rpc) => {
    const initial = await rpc('persona.get', {})
    assert.equal(initial.ok, true)
    assert.equal(initial.value.profile.facts.length, 0)

    const updated = await rpc('persona.update', { name: '香雪', persona: '温柔的大二学生' })
    assert.equal(updated.value.profile.name, '香雪')

    const added = await rpc('facts.add', { text: '手机:iPhone 16', keys: ['手机'], who: 'her' })
    assert.equal(added.value.profile.facts.length, 1)

    const matched = await rpc('persona.match', { text: '我手机换成安卓了' })
    assert.equal(matched.value.facts.length, 1)

    const preview = await rpc('persona.preview', {})
    assert.match(preview.value.text, /iPhone 16/)

    const removed = await rpc('facts.remove', { id: added.value.profile.facts[0].id })
    assert.equal(removed.value.profile.facts.length, 0)
  })
})

test('host 实例注册 HTTP 路由，agent 实例复用同一运行时', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-host-'))
  try {
    delete globalThis[Symbol.for('dsh.companion.runtime')]
    const host = makeCtx()
    const hostResult = apply(host.ctx, { mode: 'host', character: { id: 'shared' }, store: { root } })
    assert.equal(hostResult.mode, 'host')

    const route = host.getRoute()
    assert.ok(route)
    const added = await call(route, 'memory.add', { text: '共享记忆' })
    assert.equal(added.ok, true)

    const agent = makeCtx()
    const agentResult = apply(agent.ctx, { mode: 'agent', character: { id: 'shared' }, store: { root } })
    assert.equal(agentResult.runtime, hostResult.runtime)

    const snapshot = await call(route, 'snapshot', {})
    assert.equal(snapshot.value.memories.length, 1)
  } finally {
    await new Promise((r) => setTimeout(r, 30))
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})
