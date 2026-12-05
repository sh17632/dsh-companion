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
export function applyDelta(state, delta, config, nowMs = Date.now(), clampsOverride = null) {
  const { clamps, ranges } = config.emotion
  const effectiveClamps = clampsOverride ? { ...clamps, ...clampsOverride } : clamps
  const next = { ...state }

  for (const field of FIELDS) {
    const raw = delta?.[field]
    if (!Number.isFinite(raw) || raw === 0) continue
    const step = clampNumber(raw, [-effectiveClamps[field], effectiveClamps[field]])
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
  const elastic = config.emotion.elastic ?? {}
  const next = { ...state }
  const hours = elapsedMs / 3_600_000
  const days = hours / 24

  const apply = (field, factor) => {
    const base = baseline[field]
    next[field] = clampNumber(base + (next[field] - base) * factor, ranges[field])
  }

  const valenceHalfLife = elastic.enabled ? (elastic.idleHalfLifeHours ?? decay.valenceHalfLifeHours) : decay.valenceHalfLifeHours
  if (valenceHalfLife > 0) apply('valence', halfLifeDecay(hours, valenceHalfLife))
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
  const hysteresis = Number(config.emotion.elastic?.labelHysteresis ?? 0)
  if (hysteresis > 0 && state.labelId) {
    const previous = config.emotion.labels.find((label) => label.id === state.labelId)
    if (previous
      && inRange(state.valence, [previous.valence[0] - hysteresis, previous.valence[1] + hysteresis])
      && inRange(state.arousal, [previous.arousal[0] - hysteresis, previous.arousal[1] + hysteresis])) {
      return previous
    }
  }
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
  let next = decayState(state, config, nowMs)
  const elastic = config.emotion.elastic ?? {}
  if (elastic.enabled) next = applyElasticTurn(next, config)
  if (!delta || Object.keys(delta).length === 0) return next
  const clamps = elastic.enabled && Number.isFinite(elastic.clamp) ? { valence: elastic.clamp } : null
  return applyDelta(next, delta, config, nowMs, clamps)
}

/**
 * 每轮弹性回落：偏离越大，回落越快；消失量的一小部分沉淀为好感/信任。
 * 只作用于 valence，其余维度沿用半衰期。
 */
export function applyElasticTurn(state, config) {
  const elastic = config.emotion.elastic ?? {}
  const baseline = config.emotion.baseline.valence
  const k = Number(elastic.k ?? 0.6)
  const minStep = Number(elastic.minStep ?? 0.01)
  const retainAffection = Number(elastic.affectionRetain ?? 0.15)
  const retainTrust = Number(elastic.trustRetain ?? 0.02)
  const deviation = (state.valence ?? baseline) - baseline
  if (Math.abs(deviation) < 1e-6) return state
  const nextDeviation = deviation * Math.exp(-k * Math.abs(deviation))
  const settled = Math.abs(deviation) - Math.abs(nextDeviation)
  const stepSize = Math.max(settled, Math.min(minStep, Math.abs(deviation)))
  const direction = Math.sign(deviation)
  const target = deviation - direction * stepSize
  const next = { ...state, valence: baseline + target }
  next.affection = clampNumber((next.affection ?? 0) + retainAffection * stepSize, config.emotion.ranges.affection)
  next.trust = clampNumber((next.trust ?? 0.5) + retainTrust * stepSize, config.emotion.ranges.trust)
  return next
}

/** 记忆写入时的极性标签，用于心境一致检索。 */
export function moodTag(state) {
  if (state.valence >= 0.25) return 'positive'
  if (state.valence <= -0.2) return 'negative'
  return 'neutral'
}
