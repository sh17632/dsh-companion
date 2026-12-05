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
    systemPrompt: { context: () => () => {}, section: () => () => {} },
  }
}

test('导出/导入：合并去重，可重复导入', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-io-'))
  try {
    const { manager } = apply(makeCtx(), { character: { id: 'default' }, store: { root } })
    const source = manager.for('default')
    await source.load()
    await source.store.append({ id: 'a', kind: 'fact', text: '喜欢吉他', createdAt: new Date().toISOString() })
    await source.store.append({ id: 'b', kind: 'episode', text: '一起去看海', createdAt: new Date().toISOString() })

    const exported = await source.memoryExport()
    assert.equal(exported.count, 2)
    assert.match(exported.jsonl, /吉他/)

    const target = manager.for('s1')
    await target.load()
    const first = await target.memoryImport({ jsonl: exported.jsonl })
    assert.equal(first.added, 2)
    assert.equal(first.skipped, 0)

    const second = await target.memoryImport({ jsonl: exported.jsonl })
    assert.equal(second.added, 0)
    assert.equal(second.skipped, 2)
    assert.equal(target.store.all().length, 2)
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})

test('导入：坏行被跳过，replace 模式先清空', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-io2-'))
  try {
    const { manager } = apply(makeCtx(), { character: { id: 'default' }, store: { root } })
    const target = manager.for('s2')
    await target.load()
    await target.store.append({ id: 'old', kind: 'fact', text: '旧记忆', createdAt: new Date().toISOString() })

    const jsonl = [
      '不是 JSON',
      JSON.stringify({ kind: 'fact', text: '新记忆一', createdAt: new Date().toISOString() }),
      JSON.stringify({ kind: 'unknown', text: '新记忆二' }),
    ].join('\n')

    const result = await target.memoryImport({ jsonl, mode: 'replace' })
    assert.equal(result.added, 2)
    assert.equal(target.store.all().length, 2)
    assert.ok(!target.store.all().some((record) => record.text === '旧记忆'))
    assert.equal(target.store.all().find((record) => record.text === '新记忆二').kind, 'fact')
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})
