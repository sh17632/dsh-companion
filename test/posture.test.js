import test from 'node:test'
import assert from 'node:assert/strict'

import { planFor, postureOf, renderPlan } from '../src/core/posture.js'

test('姿态：兴奋开心偏温暖、话多、主动', () => {
  const posture = postureOf({ affection: 60, trust: 0.7, valence: 0.6, arousal: 0.8, dominance: 0.7 })
  assert.equal(posture.energy, 'high')
  assert.equal(posture.warmth, 'warm')
  assert.equal(posture.talk, 'expansive')
  assert.equal(posture.initiative, 'proactive')
})

test('姿态：低落低唤醒偏冷、话少', () => {
  const posture = postureOf({ affection: 5, trust: 0.4, valence: -0.4, arousal: 0.2, dominance: 0.3 })
  assert.equal(posture.energy, 'low')
  assert.equal(posture.warmth, 'cold')
  assert.equal(posture.talk, 'terse')
  assert.equal(posture.initiative, 'reactive')
})

test('计划：低落时更容易极短，开心时更容易正常/长', () => {
  const low = postureOf({ affection: 5, trust: 0.4, valence: -0.4, arousal: 0.2, dominance: 0.3 })
  const high = postureOf({ affection: 70, trust: 0.8, valence: 0.7, arousal: 0.8, dominance: 0.7 })
  const count = (posture, key) => {
    let hits = 0
    for (let index = 0; index < 200; index += 1) {
      if (planFor(posture, { random: Math.random }).length === key) hits += 1
    }
    return hits
  }
  assert.ok(count(low, 'tiny') > count(high, 'tiny'))
  assert.ok(count(high, 'normal') > count(low, 'normal'))
})

test('计划：连续三轮同档会强制换档', () => {
  const posture = postureOf({ affection: 40, valence: 0.2, arousal: 0.5, dominance: 0.6 })
  const recent = [{ length: 'normal' }, { length: 'normal' }, { length: 'normal' }]
  for (let index = 0; index < 30; index += 1) {
    const plan = planFor(posture, { recent, random: Math.random })
    assert.ok(['tiny', 'long'].includes(plan.length))
  }
})

test('计划：渲染包含动作、长度、语气', () => {
  const plan = { act: 'tease', length: 'short', lines: 1, chars: 22, tone: 'playful', keyPoint: '拿奶茶开涮' }
  const text = renderPlan(plan)
  assert.match(text, /\[本轮表达\]/)
  assert.match(text, /调侃/)
  assert.match(text, /1 条以内/)
  assert.match(text, /playful/)
  assert.match(text, /拿奶茶开涮/)
})
