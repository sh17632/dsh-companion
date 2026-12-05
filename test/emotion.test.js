import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveConfig } from '../src/core/config.js'
import {
  applyDelta,
  createInitialState,
  decayState,
  expressionFor,
  labelFor,
  step,
} from '../src/core/emotion.js'

const config = resolveConfig({ character: { id: 'test' } })
const NOW = Date.parse('2026-12-05T12:00:00+08:00')

test('单轮变化被钳制，且不修改原状态', () => {
  const state = createInitialState(config, NOW)
  const next = applyDelta(state, { affection: 50, valence: 5, dominance: 5 }, config, NOW + 60_000)

  assert.equal(next.affection, config.emotion.clamps.affection)
  assert.ok(Math.abs(next.valence - (0.15 + config.emotion.clamps.valence)) < 1e-9)
  assert.ok(Math.abs(next.dominance - (0.5 + config.emotion.clamps.dominance)) < 1e-9)
  assert.equal(state.affection, 0)
  assert.equal(state.dominance, 0.5)
})

test('五维都存在，没有阶段字段', () => {
  const state = createInitialState(config, NOW)
  for (const field of ['affection', 'trust', 'valence', 'arousal', 'dominance']) {
    assert.equal(typeof state[field], 'number', field)
  }
  assert.equal(state.stage, undefined)
})

test('快变量按半衰期回归基线', () => {
  const state = {
    ...createInitialState(config, NOW),
    valence: 1,
    updatedAt: new Date(NOW - 8 * 3_600_000).toISOString(),
  }
  const next = decayState(state, config, NOW)
  assert.ok(Math.abs(next.valence - (0.15 + 0.85 * 0.25)) < 1e-6)
})

test('标签由维度派生', () => {
  assert.equal(labelFor({ valence: 0.5, arousal: 0.7 }, config).label, '开心')
  assert.equal(labelFor({ valence: 0.2, arousal: 0.2 }, config).label, '平静')
  assert.equal(labelFor({ valence: -0.4, arousal: 0.2 }, config).label, '难过')
  assert.equal(labelFor({ valence: -0.4, arousal: 0.7 }, config).label, '生气')
})

test('表达策略按维度匹配', () => {
  assert.match(expressionFor({ valence: -0.5, arousal: 0.3, dominance: 0.5 }, config), /收着/)
  assert.match(expressionFor({ valence: 0.1, arousal: 0.8, dominance: 0.6 }, config), /更短/)
  assert.match(expressionFor({ valence: 0.1, arousal: 0.3, dominance: 0.2 }, config), /试探/)
  assert.match(expressionFor({ valence: 0.5, arousal: 0.3, dominance: 0.6 }, config), /放松/)
})

test('step = 先衰减再应用增量', () => {
  const state = {
    ...createInitialState(config, NOW),
    valence: -0.5,
    updatedAt: new Date(NOW - 4 * 3_600_000).toISOString(),
  }
  const next = step(state, { valence: 0.2 }, config, NOW)
  assert.ok(next.valence > -0.2 && next.valence < 0.1, `valence=${next.valence}`)
})
