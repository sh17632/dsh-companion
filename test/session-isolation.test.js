import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { apply } from '../src/dsh/index.js'

function makeCtx() {
  return {
    logger: { warn: () => {}, info: () => {} },
    get: () => undefined,
    effect: (factory) => { factory() },
    on: () => {},
    systemPrompt: {
      context: () => () => {},
      section: () => () => {},
    },
  }
}

test('会话隔离：不同 session 使用不同存储文件', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-session-'))
  try {
    const { manager } = apply(makeCtx(), { character: { id: 'base' }, store: { root } })
    const first = manager.for('s1')
    const second = manager.for('s2')
    await first.load()
    await second.load()

    assert.notEqual(first.store.stats().file, second.store.stats().file)
    assert.match(first.store.stats().file, /sessions/)
    assert.match(second.store.stats().file, /sessions/)

    await first.store.append({ id: 'a', kind: 'fact', text: '只在 s1', createdAt: new Date().toISOString() })
    assert.equal(second.store.all().length, 0)
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})

test('模板迁移：default 数据复制到目标会话', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-migrate-'))
  try {
    const { manager } = apply(makeCtx(), { character: { id: 'base' }, store: { root } })
    const legacy = manager.for('default')
    await legacy.load()
    await legacy.store.append({ id: 'seed', kind: 'fact', text: '模板记忆', createdAt: new Date().toISOString() })

    const result = await manager.migrate('s9')
    assert.ok(result.copied >= 1)

    const target = manager.for('s9')
    await target.load()
    assert.ok(target.store.all().some((record) => record.text === '模板记忆'))

    await manager.reset('s9')
    const cleared = manager.for('s9')
    await cleared.load()
    assert.equal(cleared.store.all().length, 0)
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})
