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
 * 标签定义域是 [-1,1] × [0,1]，落到兜底意味着注入的「心情」会写成「平淡」。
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

test('情绪标签：兜底区的位置被记录，且不会溢出到强情绪区', () => {
  const gaps = uncoveredCells()
  assert.ok(gaps.length > 0, '兜底区消失了？请把本测试改成强断言（任何格子都不该兜底）')

  const valenceMin = Math.min(...gaps.map((cell) => cell.valence))
  const valenceMax = Math.max(...gaps.map((cell) => cell.valence))
  console.log(`[标签兜底区] ${gaps.length} 格：valence ${valenceMin}~${valenceMax} × arousal 0~1`)

  // 兜底只能落在中性带附近；一旦溢到明显正/负情绪区，说明标签表更坏了
  for (const cell of gaps) {
    assert.ok(cell.valence >= -0.25 - 1e-9, `兜底溢到强负情绪区：${JSON.stringify(cell)}`)
    assert.ok(cell.valence <= 0.3 + 1e-9, `兜底溢到强正情绪区：${JSON.stringify(cell)}`)
  }
  assert.equal(valenceMin, -0.2)
  assert.equal(valenceMax, 0.3)
})

test('情绪标签：已知缺陷——正情绪兑兜底成「平淡」', () => {
  // 这是当前真实存在的问题，先记录下来。
  // 表现：valence 0.1~0.3 属于正面情绪，但高唤醒时没有标签覆盖，注入成「平淡」。
  // 修好之后本测试会失败，届时把它改成「不应存在正情绪兜底」的强断言。
  const positiveGaps = uncoveredCells().filter((cell) => cell.valence >= 0.1)
  assert.ok(positiveGaps.length > 0, '正情绪兜底已被修好，请更新本测试')
  const sample = positiveGaps.find((cell) => cell.arousal >= 0.9)
  assert.ok(sample, '高唤醒正情绪应存在于兜底区')
  assert.equal(labelFor({ valence: sample.valence, arousal: sample.arousal, labelId: null }, DEFAULTS).label, DEFAULTS.emotion.defaultLabel)
})

test('情绪标签：已知缺陷——情绪偏负但强度不够时也会兜底', () => {
  const negativeGaps = uncoveredCells().filter((cell) => cell.valence <= -0.15)
  assert.ok(negativeGaps.length > 0, '负情绪兜底已被修好，请更新本测试')
})

test('情绪标签：四个主象限都有人管', () => {
  assert.equal(labelFor({ valence: 0.8, arousal: 0.9, labelId: null }, DEFAULTS).id, 'happy')
  assert.equal(labelFor({ valence: 0.5, arousal: 0.2, labelId: null }, DEFAULTS).id, 'calm')
  assert.equal(labelFor({ valence: -0.6, arousal: 0.8, labelId: null }, DEFAULTS).id, 'angry')
  assert.equal(labelFor({ valence: -0.5, arousal: 0.2, labelId: null }, DEFAULTS).id, 'sad')
})
