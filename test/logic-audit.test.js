import test from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULTS } from '../src/core/config.js'
import { auditSession, bigrams, negatedSharedGram } from '../src/core/logic-audit.js'

const NOW = Date.parse('2026-12-06T05:00:00.000Z')

function codes(result) {
  return result.findings.map((item) => item.code)
}

function fact(overrides) {
  return { kind: 'fact', predicate: 'habit', validTo: null, ...overrides }
}

function canon(text) {
  return { kind: 'canon', predicate: null, validTo: null, text }
}

test('体检：主语能从正文判断出来时不报', () => {
  const result = auditSession({
    memories: [
      fact({ text: '[千问 — 甜] 我不喜欢喝甜的', value: '不喜欢喝甜的' }),
      fact({ predicate: 'like', text: '[千问 — 喂食] 用户喜欢喂对方吃东西', value: '坚持喂对方吃东西' }),
    ],
  })
  assert.deepEqual(codes(result), [])
})

test('体检：正文以她名字开头也能判断出主语', () => {
  const result = auditSession({
    memories: [fact({ text: '[千问, 何昊燃 — Qwen] 千问不喜欢被叫Qwen', value: '被称呼为Qwen' })],
    character: { name: '千问', playerName: '何昊燃' },
  })
  assert.deepEqual(codes(result), [])
})

test('体检：写入时记下 subject 的，不再检查', () => {
  const result = auditSession({
    memories: [fact({ text: '喜欢喝全糖', value: '全糖', subject: 'her' })],
  })
  assert.deepEqual(codes(result), [])
})

test('体检：主语完全判断不出来时报警', () => {
  const result = auditSession({ memories: [fact({ text: '喜欢喝全糖', value: '全糖' })] })
  assert.deepEqual(codes(result), ['current-no-subject'])
})

test('体检：失效的记录不参与检查', () => {
  const result = auditSession({
    memories: [fact({ text: '我不喜欢喝甜的', validTo: '2026-01-01T00:00:00.000Z' })],
  })
  assert.deepEqual(codes(result), [])
})

test('体检：情绪落在标签空洞里会报出来', () => {
  // 默认标签表已覆盖全值域；这里用一张稀疏表模拟「有洞」的配置
  const sparse = {
    ...DEFAULTS,
    emotion: {
      ...DEFAULTS.emotion,
      labels: [{ id: 'happy', label: '开心', valence: [0.35, 1], arousal: [0.45, 1] }],
    },
  }
  const state = { affection: 50, trust: 0.5, valence: 0.268, arousal: 0.793, dominance: 0.5, labelId: 'neutral' }
  const result = auditSession({ memories: [], state, config: sparse })
  assert.ok(codes(result).includes('emotion-label-gap'))
  const finding = result.findings.find((item) => item.code === 'emotion-label-gap')
  assert.ok(finding.detail.includes('valence=0.268'))
})

test('体检：情绪正常命中标签时不报', () => {
  const state = { affection: 50, valence: 0.6, arousal: 0.7, labelId: 'happy' }
  const result = auditSession({ memories: [], state, config: DEFAULTS })
  assert.ok(!codes(result).includes('emotion-label-gap'))
})

test('体检：场景比最后一轮旧会报', () => {
  const result = auditSession({
    memories: [],
    scene: { situation: '在火锅店', updatedAt: NOW - 8 * 60_000 },
    recentTurns: [{ at: NOW }],
  })
  const finding = result.findings.find((item) => item.code === 'scene-stale')
  assert.ok(finding)
  assert.ok(finding.detail.includes('火锅店'))
  assert.ok(finding.detail.includes('8 分钟'))
})

test('体检：场景与对话同期时不报', () => {
  const result = auditSession({
    memories: [],
    scene: { situation: '在展馆', updatedAt: NOW },
    recentTurns: [{ at: NOW }],
  })
  assert.ok(!codes(result).includes('scene-stale'))
})

test('体检：场景只差几十毫秒时不报（避免 0 分钟噪音）', () => {
  const result = auditSession({
    memories: [],
    scene: { situation: '在展馆', updatedAt: NOW - 20_000 },
    recentTurns: [{ at: NOW }],
  })
  assert.ok(!codes(result).includes('scene-stale'))
})

test('体检：关系缺 entities 会报', () => {
  const result = auditSession({
    memories: [{ kind: 'fact', predicate: 'relation', validTo: null, text: '好朋友是鲸鱼娘', entities: [] }],
  })
  assert.ok(codes(result).includes('relation-no-entities'))
})

test('体检：关系有 entities 不报', () => {
  const result = auditSession({
    memories: [{ kind: 'fact', predicate: 'relation', validTo: null, text: '何昊燃是她男朋友', entities: ['何昊燃'] }],
  })
  assert.ok(!codes(result).includes('relation-no-entities'))
})

test('体检：长期没有 dueAt 的约定会报', () => {
  const result = auditSession({
    memories: [{ kind: 'commitment', validTo: null, text: '答应陪她去看海', createdAt: '2026-10-18T00:00:00.000Z' }],
    now: NOW,
  })
  assert.ok(codes(result).includes('commitment-aging'))
})

test('体检：有 dueAt 的约定不报', () => {
  const result = auditSession({
    memories: [{ kind: 'commitment', validTo: null, text: '下周陪她去看海', createdAt: '2025-01-01T00:00:00.000Z', dueAt: '2026-12-20T00:00:00.000Z' }],
    now: NOW,
  })
  assert.ok(!codes(result).includes('commitment-aging'))
})

test('体检：共享词够多且一侧带否定，会提示疑似相反', () => {
  const result = auditSession({
    memories: [canon('她喜欢吃辣的火锅'), fact({ text: '她不喜欢吃辣的火锅' })],
  })
  const finding = result.findings.find((item) => item.code === 'text-contradiction-suspect')
  assert.ok(finding)
  assert.ok(finding.detail.includes('喜欢'))
})

test('体检：只共享高频词（更喜欢）不报', () => {
  const result = auditSession({
    memories: [
      canon('她更喜欢全画幅相机，觉得暗光表现好'),
      fact({ text: '她不喜欢被叫「模型」，更喜欢别人叫她的名字' }),
    ],
  })
  assert.ok(!codes(result).includes('text-contradiction-suspect'))
})

test('体检：只共享一个词时不报，避免误报', () => {
  const result = auditSession({
    memories: [canon('她叫千问，不喜欢被叫作Qwen'), fact({ text: '最喜欢郭芙蓉，想当侠女' })],
  })
  assert.ok(!codes(result).includes('text-contradiction-suspect'))
})

test('体检：同话题一正一反（全糖 vs 不喜欢甜的）会被提示', () => {
  const result = auditSession({
    memories: [canon('她喝奶茶要全糖'), fact({ text: '我一般不喜欢喝甜的', value: '不喜欢喝甜的' })],
  })
  const finding = result.findings.find((item) => item.code === 'topic-conflict-suspect')
  assert.ok(finding)
  assert.ok(finding.detail.includes('甜/糖'))
})

test('体检：同话题但两侧都否定时不报', () => {
  const result = auditSession({
    memories: [canon('她不喜欢喝甜的'), fact({ text: '我不喜欢喝甜的', value: '不喜欢喝甜的' })],
  })
  assert.ok(!codes(result).includes('topic-conflict-suspect'))
  assert.ok(!codes(result).includes('text-contradiction-suspect'))
})

test('体检：好感顶格会报 info', () => {
  const result = auditSession({
    memories: [],
    state: { affection: 100, valence: 0.6, arousal: 0.7, labelId: 'happy' },
    config: DEFAULTS,
  })
  assert.ok(codes(result).includes('affection-saturated'))
})

test('体检：统计与排序正确（warn 在前）', () => {
  const result = auditSession({
    memories: [
      fact({ text: '喜欢喝全糖', value: '全糖' }),
      { kind: 'commitment', validTo: null, text: '答应陪她去看海', createdAt: '2026-10-01T00:00:00.000Z' },
    ],
    state: { affection: 100, valence: 0.268, arousal: 0.793, labelId: 'neutral' },
    config: DEFAULTS,
    now: NOW,
  })
  assert.equal(result.counts.records, 2)
  assert.equal(result.counts.active, 2)
  assert.ok(result.counts.warn > 0)
  assert.ok(result.counts.info > 0)
  assert.equal(result.findings[0].level, 'warn')
  assert.equal(result.findings[result.findings.length - 1].level, 'info')
})

test('体检：空输入不崩', () => {
  const result = auditSession()
  assert.deepEqual(result.findings, [])
  assert.equal(result.counts.records, 0)
})

test('体检：bigrams 与否定对齐', () => {
  assert.deepEqual([...bigrams('ab')], ['ab'])
  assert.deepEqual([...bigrams('a')], [])
  const hits = negatedSharedGram('她喜欢全糖', '我不喜欢甜的')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].gram, '喜欢')
  assert.equal(hits[0].negA, false)
  assert.equal(hits[0].negB, true)
})
