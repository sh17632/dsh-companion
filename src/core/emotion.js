/**
 * 情绪状态机（五维）。
 *
 * 设计约束：
 * - 状态只有一个：affection / trust / valence / arousal / dominance。
 * - 没有阶段、没有“好感高就变成恋人”的推进；关系只由数值描述。
 * - 变化只从 applyDelta 进入（单轮钳制）。
 * - 快变量随时间指数回归基线；慢变量按天衰减。
 * - 标签（开心/平静/生气/难过）与表达策略都由维度派生，不存储。
 */
import { halfLifeDecay, toMs } from './time.js'

export const FIELDS = ['affection', 'trust', 'valence', 'arousal', 'dominance']

export function clampNumber(value, [lo, hi]) {
  if (!Number.isFinite(value)) return lo
  return Math.min(hi, Math.max(lo, value))
}

export function createInitialState(config, nowMs = Date.now(), characterId = config.character.id) {
  const baseline = config.emotion.baseline
  return {
    schemaVersion: 2,
    characterId,
    affection: baseline.affection,
    trust: baseline.trust,
    valence: baseline.valence,
    arousal: baseline.arousal,
    dominance: baseline.dominance,
    updatedAt: new Date(nowMs).toISOString(),
  }
}

/**
 * 应用一次评价增量。
 * @param {object} state
 * @param {Record<string, number>} delta
 * @param {object} config
 * @param {number} [nowMs]
 */
export function applyDelta(state, delta, config, nowMs = Date.now()) {
  const { clamps, ranges } = config.emotion
  const next = { ...state }

  for (const field of FIELDS) {
    const raw = delta?.[field]
    if (!Number.isFinite(raw) || raw === 0) continue
    const step = clampNumber(raw, [-clamps[field], clamps[field]])
    next[field] = clampNumber((next[field] ?? config.emotion.baseline[field]) + step, ranges[field])
  }

  next.updatedAt = new Date(nowMs).toISOString()
  return next
}

/**
 * 按经过时间向基线回归。加载时补算即可，不依赖定时器。
 */
export function decayState(state, config, nowMs = Date.now()) {
  const elapsedMs = nowMs - toMs(state.updatedAt)
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return state

  const { decay, baseline, ranges } = config.emotion
  const next = { ...state }
  const hours = elapsedMs / 3_600_000
  const days = hours / 24

  const apply = (field, factor) => {
    const base = baseline[field]
    next[field] = clampNumber(base + (next[field] - base) * factor, ranges[field])
  }

  if (decay.valenceHalfLifeHours > 0) apply('valence', halfLifeDecay(hours, decay.valenceHalfLifeHours))
  if (decay.arousalHalfLifeHours > 0) apply('arousal', halfLifeDecay(hours, decay.arousalHalfLifeHours))
  if (decay.dominanceHalfLifeHours > 0) apply('dominance', halfLifeDecay(hours, decay.dominanceHalfLifeHours))
  if (decay.trustHalfLifeDays > 0) apply('trust', halfLifeDecay(days, decay.trustHalfLifeDays))
  if (decay.affectionHalfLifeDays > 0) apply('affection', halfLifeDecay(days, decay.affectionHalfLifeDays))

  next.updatedAt = new Date(nowMs).toISOString()
  return next
}

function inRange(value, [lo, hi]) {
  return value >= lo && value <= hi
}

/** 由维度派生标签；顺序由 config.emotion.labels 决定。 */
export function labelFor(state, config) {
  for (const label of config.emotion.labels) {
    if (inRange(state.valence, label.valence) && inRange(state.arousal, label.arousal)) {
      return label
    }
  }
  return { id: 'neutral', label: config.emotion.defaultLabel }
}

/**
 * 表达策略：按维度区间匹配第一条规则。
 * 只影响提示词里的一句表达约束，不参与状态存储。
 */
export function expressionFor(state, config) {
  for (const rule of config.emotion.expression) {
    const when = rule.when ?? {}
    const fields = Object.keys(when)
    if (fields.length === 0) return rule.style ?? ''
    const matched = fields.every((field) => {
      const range = when[field]
      return Array.isArray(range) && inRange(state[field], range)
    })
    if (matched) return rule.style ?? ''
  }
  return ''
}

/**
 * 一次评价的完整处理：衰减 -> 增量 -> 钳制。
 */
export function step(state, delta, config, nowMs = Date.now()) {
  const decayed = decayState(state, config, nowMs)
  if (!delta || Object.keys(delta).length === 0) return decayed
  return applyDelta(decayed, delta, config, nowMs)
}

/** 记忆写入时的极性标签，用于心境一致检索。 */
export function moodTag(state) {
  if (state.valence >= 0.25) return 'positive'
  if (state.valence <= -0.2) return 'negative'
  return 'neutral'
}
