import test from 'node:test'
import assert from 'node:assert/strict'

import { DEFAULTS } from '../src/core/config.js'
import { labelFor } from '../src/core/emotion.js'

const STEP = 0.05

function round(value) {
  return Math.round(value * 1000) / 1000
}

/**
 * 遍历 valence × arousal 网格，返回没有命中任何标签、落到兜底值的格子。
 * 标签定义域是 [-1,1] × [0,1]；落到兜底意味着注入的「心情」会变成默认词。
 */
export function uncoveredCells(config = DEFAULTS, step = STEP) {
  const gaps = []
  for (let valence = -1; valence <= 1 + 1e-9; valence += step) {
    for (let arousal = 0; arousal <= 1 + 1e-9; arousal += step) {
      const state = { valence: round(valence), arousal: round(arousal), labelId: null }
      const label = labelFor(state, config)
      const isFallback = !label || label.id === 'neutral' || label.id === 'default'
      if (isFallback) gaps.push({ valence: round(valence), arousal: round(arousal) })
    }
  }
  return gaps
}

test('情绪标签：值域必须被完整覆盖，不许落到兜底', () => {
  const gaps = uncoveredCells()
  if (gaps.length > 0) {
    const valenceMin = Math.min(...gaps.map((cell) => cell.valence))
    const valenceMax = Math.max(...gaps.map((cell) => cell.valence))
    console.log(`[标签缺口] ${gaps.length} 格：valence ${valenceMin}~${valenceMax}`)
  }
  assert.deepEqual(gaps, [], `有 ${gaps.length} 格没有标签覆盖`)
})

test('情绪标签：中性带是「平淡」，不是兜底', () => {
  const label = labelFor({ valence: 0, arousal: 0.5, labelId: null }, DEFAULTS)
  assert.equal(label.id, 'flat')
  assert.equal(label.label, '平淡')
})

test('情绪标签：各区域给出合理的词', () => {
  assert.equal(labelFor({ valence: 0.8, arousal: 0.9, labelId: null }, DEFAULTS).label, '开心')
  assert.equal(labelFor({ valence: 0.2, arousal: 0.9, labelId: null }, DEFAULTS).label, '雀跃')
  assert.equal(labelFor({ valence: 0.5, arousal: 0.2, labelId: null }, DEFAULTS).label, '平静')
  assert.equal(labelFor({ valence: -0.2, arousal: 0.8, labelId: null }, DEFAULTS).label, '有点烦')
  assert.equal(labelFor({ valence: -0.6, arousal: 0.8, labelId: null }, DEFAULTS).label, '生气')
  assert.equal(labelFor({ valence: -0.5, arousal: 0.2, labelId: null }, DEFAULTS).label, '难过')
})

test('情绪标签：hysteresis 仍按 id 粘住上一个标签', () => {
  const state = { valence: 0.34, arousal: 0.42, labelId: 'happy' }
  assert.equal(labelFor(state, DEFAULTS).id, 'happy')
  assert.notEqual(labelFor({ ...state, labelId: null }, DEFAULTS).id, 'happy')
})
