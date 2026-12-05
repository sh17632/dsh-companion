/**
 * 表达计划：情绪 → 姿态 → 本轮回复的“形状”（动作/长度/条数/语气）。
 *
 * 目的：让情绪真正影响行为，而不是只改一句“表达：…”。
 * 采样是概率的：同样的状态也可能这一次短、下一次长，但分布随情绪移动。
 */

const LENGTH_SPECS = {
  tiny: { lines: 1, chars: 8, label: '极短' },
  short: { lines: 1, chars: 22, label: '短' },
  normal: { lines: 2, chars: 45, label: '正常' },
  long: { lines: 2, chars: 110, label: '长' },
}

const ACTS = ['answer', 'ask', 'tease', 'deflect', 'share', 'comfort']

const ACT_LABEL = {
  answer: '直接回答',
  ask: '反问或追问',
  tease: '调侃',
  deflect: '收住、不展开',
  share: '主动说自己的事',
  comfort: '安慰',
}

function pick(weights, random) {
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0)
  if (total <= 0) return Object.keys(weights)[0]
  let roll = random() * total
  for (const [key, weight] of Object.entries(weights)) {
    roll -= weight
    if (roll <= 0) return key
  }
  return Object.keys(weights)[0]
}

/** 五维状态 → 姿态。只做分档，不做精确映射。 */
export function postureOf(state, config = {}) {
  const affection = Number(state?.affection ?? 0)
  const valence = Number(state?.valence ?? 0)
  const arousal = Number(state?.arousal ?? 0.4)
  const dominance = Number(state?.dominance ?? 0.5)
  const trust = Number(state?.trust ?? 0.5)
  const warmThreshold = config.warmAffection ?? 45

  const energy = arousal >= 0.6 ? 'high' : arousal <= 0.35 ? 'low' : 'mid'
  const warmth = valence >= 0.35 || (affection >= warmThreshold && valence >= 0.1)
    ? 'warm'
    : valence <= -0.15
      ? 'cold'
      : 'neutral'
  const talk = affection >= warmThreshold && valence >= 0
    ? 'expansive'
    : valence <= -0.1 || dominance <= 0.35
      ? 'terse'
      : 'normal'
  const initiative = valence > 0.05 && (arousal >= 0.5 || affection >= warmThreshold) ? 'proactive' : 'reactive'
  const edge = dominance >= 0.7 && valence < 0
    ? 'edgy'
    : warmth === 'warm'
      ? 'soft'
      : 'neutral'

  return { energy, warmth, talk, initiative, edge, trust: trust >= 0.6 ? 'high' : 'low' }
}

function actWeights(posture) {
  const base = { answer: 3, ask: 2, tease: 1, deflect: 1, share: 1, comfort: 1 }
  if (posture.warmth === 'warm') { base.tease += 1; base.share += 1; base.comfort += 1 }
  if (posture.warmth === 'cold') { base.deflect += 2; base.tease = 0; base.comfort = 0; base.share = 0 }
  if (posture.energy === 'high') { base.tease += 1; base.answer -= 1 }
  if (posture.energy === 'low') { base.deflect += 1; base.share = 0 }
  if (posture.edge === 'edgy') base.tease += 2
  if (posture.initiative === 'proactive') { base.share += 2; base.ask += 1 }
  if (posture.talk === 'terse') { base.answer += 1; base.ask -= 1 }
  if (posture.talk === 'expansive') { base.share += 1; base.comfort += 1 }
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, Math.max(0, value)]))
}

function lengthWeights(posture) {
  if (posture.talk === 'terse') return { tiny: 4, short: 5, normal: 1, long: 0.2 }
  if (posture.talk === 'expansive') return { tiny: 1, short: 3, normal: 5, long: 3 }
  return { tiny: 1.5, short: 4, normal: 5, long: 1.5 }
}

export function emotionHint(state, posture) {
  const valence = Number(state?.valence ?? 0)
  const arousal = Number(state?.arousal ?? 0.4)
  const dominance = Number(state?.dominance ?? 0.5)
  const affection = Number(state?.affection ?? 0)
  if (valence >= 0.35 && arousal >= 0.6) return '兴奋、藏不住开心，语气会更跳'
  if (valence <= -0.25) return '低落，不想多解释，话会收着'
  if (dominance <= 0.35) return '心里没底，会先用试探的话'
  if (affection >= 45 && valence >= 0.1) return '想亲近，但嘴上会挡一下'
  return '平静，按平时的语气'
}

function toneOf(posture) {
  if (posture.warmth === 'cold') return 'low'
  if (posture.edge === 'edgy') return 'dry'
  if (posture.warmth === 'warm' && posture.energy === 'high') return 'playful'
  if (posture.warmth === 'warm') return 'warm'
  return 'neutral'
}

/**
 * 采样一个计划。random 可注入，便于测试。
 * @param {object} posture
 * @param {{ recent?: Array<{length:string}>, random?: () => number }} options
 */
export function planFor(posture, options = {}) {
  const random = options.random ?? Math.random
  const recent = options.recent ?? []
  let length = pick(lengthWeights(posture), random)
  const sameShape = recent.length >= 3 && recent.slice(-3).every((item) => item.length === recent[recent.length - 1].length)
  if (sameShape) {
    length = random() < 0.5 ? 'tiny' : 'long'
  }
  const act = pick(actWeights(posture), random)
  const spec = LENGTH_SPECS[length]
  const lines = length === 'tiny' ? 1 : length === 'short' ? (random() < 0.7 ? 1 : 2) : spec.lines
  return {
    act,
    length,
    lines,
    chars: spec.chars,
    tone: toneOf(posture),
    posture,
  }
}

export function renderPlan(plan) {
  const shareBridge = plan.act === 'share' ? '- 先接住上一句（一句话），再转到你要说的事，不要硬切。' : ''
  const emotionLine = plan.emotionHint ? `- 情绪表现：${plan.emotionHint}` : ''
  return [
    '[本轮表达]',
    `- 动作：${ACT_LABEL[plan.act] ?? plan.act}`,
    `- 长度：${plan.lines} 条以内，总字数约 ${plan.chars}`,
    `- 语气：${plan.tone}`,
    plan.keyPoint ? `- 要点：${plan.keyPoint}` : '',
    emotionLine,
    shareBridge,
    '- 不要解释设定，不要每轮都追问；同一个梗不要连续两轮重复。',
  ].filter(Boolean).join('\n')
}

export { LENGTH_SPECS, ACT_LABEL, ACTS }
