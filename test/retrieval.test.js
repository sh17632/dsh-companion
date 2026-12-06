import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveConfig } from '../src/core/config.js'
import { retrieve } from '../src/core/retrieval.js'
import { parseTimeWindow } from '../src/core/time.js'
import { estimateTokens } from '../src/core/tokenize.js'

const NOW = Date.parse('2026-12-05T12:00:00+08:00')
const config = resolveConfig({ character: { id: 'test' }, retrieval: { budgetTokens: 120 } })

function memory(id, text, options = {}) {
  const created = new Date(NOW - (options.ageDays ?? 0) * 86_400_000).toISOString()
  return {
    id,
    characterId: 'test',
    kind: options.kind ?? 'fact',
    text,
    entities: options.entities ?? [],
    predicate: null,
    value: null,
    importance: options.importance ?? 0.5,
    validFrom: created,
    validTo: options.validTo ?? null,
    createdAt: created,
    embedding: null,
  }
}

test('依据分：完全无词面重合时原始词法分为 0', () => {
  const records = [memory('a', '她有一台黑漆旁轴胶片相机')]
  const result = retrieve({ query: '多少钱收的', records, config, nowMs: NOW, queryVector: null, window: null, state: null })
  assert.equal(result.evidence.lexicalRaw, 0)
  assert.equal(result.evidence.cosineRaw, 0)
})

test('依据分：有词面重合时原始词法分大于 0', () => {
  const records = [memory('a', '她有一台黑漆旁轴胶片相机')]
  const result = retrieve({ query: '胶片相机是什么型号', records, config, nowMs: NOW, queryVector: null, window: null, state: null })
  assert.ok(result.evidence.lexicalRaw > 0)
})

test('依据分：传入查询向量时给出原始余弦，而不是归一化到 1', () => {
  const records = [memory('a', '她有一台黑漆旁轴胶片相机')]
  records[0].embedding = [1, 0, 0]
  const result = retrieve({ query: '相机', records, config, nowMs: NOW, queryVector: [0.6, 0.8, 0], window: null, state: null })
  assert.ok(Math.abs(result.evidence.cosineRaw - 0.6) < 1e-9)
})

test('高重要度记录进入固定层，即使与查询无关', () => {
  const records = [
    memory('a', '你提过生日是 3 月 1 日', { ageDays: 300, importance: 0.95 }),
    memory('b', '今天天气不错', { ageDays: 1 }),
  ]
  const result = retrieve({ query: '在干嘛', records, config, nowMs: NOW })
  assert.ok(result.selected.some((item) => item.record.id === 'a'))
})

test('词法能命中包含关键词的记忆', () => {
  const records = [
    memory('a', '你喜欢弹吉他', { ageDays: 2 }),
    memory('b', '她最近在学做饭', { ageDays: 1 }),
  ]
  const result = retrieve({ query: '吉他最近还练吗', records, config, nowMs: NOW })
  assert.ok(result.selected.some((item) => item.record.id === 'a'))
})

test('预算截断生效', () => {
  const records = Array.from({ length: 40 }, (_, index) =>
    memory(`m${index}`, `这是第 ${index} 条记忆，内容长度差不多，用来测试预算截断是否生效`, {
      ageDays: index % 10,
    }),
  )
  const result = retrieve({ query: '记忆', records, config, nowMs: NOW })
  const used = result.selected.reduce((sum, item) => sum + estimateTokens(item.record.text) + 6, 0)
  assert.ok(used <= config.retrieval.budgetTokens, `used ${used}`)
  assert.ok(result.selected.length > 0)
})

test('时间窗口只让窗口内记忆进入候选', () => {
  const window = parseTimeWindow('上个月', NOW)
  assert.ok(window)
  const records = [
    memory('old', '上个月你们去了海边', { ageDays: 20 }),
    memory('new', '今天刚下班', { ageDays: 0 }),
  ]
  const result = retrieve({ query: '上个月我们聊了什么', records, config, nowMs: NOW, window })
  assert.ok(result.selected.some((item) => item.record.id === 'old'))
})

test('已失效记录不参与检索', () => {
  const records = [
    memory('gone', '这条已经失效', { ageDays: 1, validTo: new Date(NOW - 3_600_000).toISOString() }),
    memory('live', '这条仍然有效', { ageDays: 2 }),
  ]
  const result = retrieve({ query: '这条', records, config, nowMs: NOW })
  assert.ok(!result.selected.some((item) => item.record.id === 'gone'))
})
