import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveConfig } from '../src/core/config.js'
import { createWriter } from '../src/core/memory-writer.js'

const config = resolveConfig({ character: { id: 'test' } })

function makeStore() {
  const records = []
  return {
    records,
    all: () => records,
    append: async (record) => {
      records.push(record)
    },
    update: async (id, patch) => {
      const record = records.find((item) => item.id === id)
      if (record) Object.assign(record, patch)
      return Boolean(record)
    },
  }
}

test('同文本去重：合并而不是新增', async () => {
  const store = makeStore()
  const writer = createWriter({ config, store })

  await writer.write([{ kind: 'fact', text: '我喜欢吉他', predicate: 'like', value: '吉他', importance: 0.5 }])
  const stats = await writer.write([{ kind: 'fact', text: '我喜欢吉他', predicate: 'like', value: '吉他', importance: 0.8 }])

  assert.equal(store.records.length, 1)
  assert.equal(stats.merged.length, 1)
  assert.equal(store.records[0].importance, 0.8)
})

test('矛盾覆盖：旧记录关闭，新记录带 supersedes', async () => {
  const store = makeStore()
  const writer = createWriter({ config, store })

  await writer.write([{ kind: 'fact', text: '我喜欢吉他', entities: [], predicate: 'like', value: '吉他' }])
  await writer.write([{ kind: 'fact', text: '我喜欢钢琴', entities: [], predicate: 'like', value: '钢琴' }])

  const [first, second] = store.records
  assert.ok(first.validTo, '旧记录应当被关闭')
  assert.deepEqual(second.supersedes, [first.id])
})

test('空文本被跳过', async () => {
  const store = makeStore()
  const writer = createWriter({ config, store })
  const stats = await writer.write([{ kind: 'fact', text: '   ' }])
  assert.equal(store.records.length, 0)
  assert.equal(stats.skipped.length, 1)
})

test('长文本按配置截断', async () => {
  const store = makeStore()
  const writer = createWriter({ config, store })
  await writer.write([{ kind: 'fact', text: '我'.repeat(200) }])
  assert.ok(store.records[0].text.length <= config.extraction.truncate.fact + 1)
})
