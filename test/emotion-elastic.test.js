import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveConfig } from '../src/core/config.js'
import { applyElasticTurn, createInitialState, labelFor, step } from '../src/core/emotion.js'

const config = resolveConfig({ character: { id: 'elastic-test' } })

test('弹性：偏离越大回落越快，并留下沉淀', () => {
  const base = (config.emotion.baseline.valence)
  const state = { ...createInitialState(config), valence: base + 0.5, affection: 10, trust: 0.5 }
  const next = applyElasticTurn(state, config)
  assert.ok(next.valence < state.valence)
  assert.ok(next.valence > base)
  assert.ok(next.affection > state.affection)
  assert.ok(next.trust > state.trust)
})

test('弹性：小偏离回落得比大偏离慢', () => {
  const base = config.emotion.baseline.valence
  const big = applyElasticTurn({ ...createInitialState(config), valence: base + 0.5 }, config)
  const small = applyElasticTurn({ ...createInitialState(config), valence: base + 0.05 }, config)
  const bigDrop = 0.5 - (big.valence - base)
  const smallDrop = 0.05 - (small.valence - base)
  assert.ok(bigDrop > smallDrop)
})

test('弹性：单轮增量受 clamp 限制', () => {
  const state = createInitialState(config)
  const next = step(state, { valence: 1 }, config, Date.now())
  const delta = next.valence - state.valence
  assert.ok(delta <= config.emotion.elastic.clamp + 1e-9)
})

test('弹性：标签迟滞，退出阈值更宽', () => {
  const state = { ...createInitialState(config), valence: 0.34, arousal: 0.42, labelId: 'happy' }
  assert.equal(labelFor(state, config).id, 'happy')
  const without = { ...state, labelId: undefined }
  assert.notEqual(labelFor(without, config).id, 'happy')
})

test('弹性：关闭后回到固定半衰期路径', () => {
  const off = resolveConfig({ character: { id: 'x' }, emotion: { elastic: { enabled: false } } })
  const state = { ...createInitialState(off), valence: 0.65 }
  const next = step(state, {}, off, Date.now())
  assert.ok(next.valence <= 0.65)
})
