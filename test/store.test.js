import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createFileStore } from '../src/adapters/file-store.js'

async function withTempDir(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-'))
  try {
    return await fn(root)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
}

test('写入后能从新实例加载', async () => {
  await withTempDir(async (root) => {
    const store = await createFileStore({ root, characterId: 'test' })
    await store.append({ id: 'm1', text: '第一条', createdAt: new Date().toISOString() })
    await store.append({ id: 'm2', text: '第二条', createdAt: new Date().toISOString() })

    const reloaded = await createFileStore({ root, characterId: 'test' })
    assert.equal(reloaded.all().length, 2)
    assert.equal(reloaded.get('m1').text, '第一条')
  })
})

test('update 会落盘', async () => {
  await withTempDir(async (root) => {
    const store = await createFileStore({ root, characterId: 'test' })
    await store.append({ id: 'm1', text: '第一条', useCount: 0 })
    await store.update('m1', { useCount: 1, validTo: new Date().toISOString() })

    const reloaded = await createFileStore({ root, characterId: 'test' })
    assert.equal(reloaded.get('m1').useCount, 1)
    assert.ok(reloaded.get('m1').validTo)
  })
})

test('坏行被跳过而不是让整个存储失败', async () => {
  await withTempDir(async (root) => {
    const store = await createFileStore({ root, characterId: 'test' })
    await store.append({ id: 'm1', text: '好记录' })
    await fs.appendFile(path.join(root, 'test', 'memories.jsonl'), '{broken json}\n')

    const reloaded = await createFileStore({ root, characterId: 'test' })
    assert.equal(reloaded.all().length, 1)
    assert.equal(reloaded.stats().badLines, 1)
  })
})
