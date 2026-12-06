/**
 * 回合分析器（analyzer）：一轮对话的旁路分析。
 *
 * 一次调用同时产出三块互相独立的结果：
 *   - emotion：情绪增量（不是绝对值）
 *   - scene.changes：场景变化事件（只报变化，不复述当前场景）
 *   - 路由信号：together（在不在一起）、run.canon（要不要去挖她的设定）
 *
 * 设计约束：
 *   - 只报「变化」，避免模型照抄上一轮而看不出变化；
 *   - 每条变化都能被 validateChanges 校验，过不了就丢弃，不污染状态；
 *   - 解析失败返回 null，由调用方决定回退，绝不抛到对话链路。
 *
 * 影子模式下本模块只负责「判断」，应用与否由宿主决定。
 */

export const CHANGE_TYPES = ['join', 'leave', 'move', 'activity', 'intent']

export const EMOTION_FIELDS = ['affection', 'trust', 'valence', 'arousal', 'dominance']

/** 代称不能进 present：场景里的在场者必须是名字。 */
const PRONOUNS = new Set([
  '用户', '她', '他', '我', '你', '对方', '本人', '自己', '我们', '她们', '他们', '你们', '大家',
])

function asString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function parseJson(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return null
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1] : text
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(candidate.slice(start, end + 1))
  } catch {
    return null
  }
}

/** 提示词模板来自配置，占位符：{user} {assistant} {emotion} {scene}。 */
export function buildAnalyzerPrompt({ template, userText, assistantText, emotion, scene, gapText = '' }) {
  return String(template ?? '')
    .replaceAll('{user}', String(userText ?? ''))
    .replaceAll('{assistant}', String(assistantText ?? ''))
    .replaceAll('{emotion}', JSON.stringify(emotion ?? {}))
    .replaceAll('{scene}', JSON.stringify(scene ?? {}))
    .replaceAll('{gap}', String(gapText ?? ''))
}

/** 情绪增量：只保留有限且非零的字段。 */
function normalizeEmotion(input) {
  if (!input || typeof input !== 'object') return null
  const source = input.delta && typeof input.delta === 'object' ? input.delta : input
  const delta = {}
  for (const field of EMOTION_FIELDS) {
    const value = Number(source?.[field])
    if (Number.isFinite(value) && value !== 0) delta[field] = value
  }
  if (Object.keys(delta).length === 0) return null
  return { delta, reason: asString(input.reason).slice(0, 200) }
}

/** 名字列表：去空白、去代称、去重、限长。 */
function normalizeWho(value) {
  const list = Array.isArray(value) ? value : (value ? [value] : [])
  const out = []
  for (const item of list) {
    const name = asString(item)
    if (!name || PRONOUNS.has(name) || out.includes(name)) continue
    out.push(name.slice(0, 12))
  }
  return out.slice(0, 6)
}

/** 把模型给的 changes 规整成固定形状；形状不对的直接丢掉。 */
export function normalizeChanges(input, { maxChanges = 6, maxChars = 30, intentsMaxChars = 80 } = {}) {
  const list = Array.isArray(input) ? input : []
  const out = []
  const dropped = []
  for (const item of list) {
    if (out.length >= maxChanges) {
      dropped.push({ change: item, reason: 'over-limit' })
      continue
    }
    const type = asString(item?.type)
    if (!CHANGE_TYPES.includes(type)) {
      dropped.push({ change: item, reason: 'unknown-type' })
      continue
    }
    const change = { type, who: normalizeWho(item?.who) }
    if (type === 'move') {
      change.to = asString(item?.to).slice(0, maxChars)
      if (!change.to) {
        dropped.push({ change: item, reason: 'no-target' })
        continue
      }
    }
    if (type === 'activity') {
      change.text = asString(item?.text).slice(0, maxChars)
      if (!change.text) {
        dropped.push({ change: item, reason: 'no-text' })
        continue
      }
    }
    if (type === 'intent') {
      // 空字符串是合法输入：表示计划全部作废
      if (typeof item?.text !== 'string') {
        dropped.push({ change: item, reason: 'no-text' })
        continue
      }
      // 完整路线可能比单个事件长
      change.text = item.text.trim().slice(0, intentsMaxChars)
    }
    if (type === 'join' || type === 'leave') {
      if (change.who.length === 0) {
        dropped.push({ change: item, reason: 'no-who' })
        continue
      }
    }
    out.push(change)
  }
  return { changes: out, dropped }
}

/**
 * 用当前场景状态校验变化事件。
 * 返回「能应用的」和「被丢弃的」，不做任何写入。
 */
export function validateChanges(state, changes) {
  const present = Array.isArray(state?.present)
    ? state.present.map((item) => asString(item)).filter(Boolean)
    : []
  const set = new Set(present)
  const applied = []
  const dropped = []

  for (const change of Array.isArray(changes) ? changes : []) {
    const who = Array.isArray(change?.who) ? change.who : []
    switch (change?.type) {
      case 'join': {
        const fresh = who.filter((name) => !set.has(name))
        if (fresh.length === 0) {
          dropped.push({ change, reason: 'already-present' })
          break
        }
        for (const name of fresh) set.add(name)
        applied.push({ type: 'join', who: fresh })
        break
      }
      case 'leave': {
        const gone = who.filter((name) => set.has(name))
        if (gone.length === 0) {
          dropped.push({ change, reason: 'not-present' })
          break
        }
        for (const name of gone) set.delete(name)
        applied.push({ type: 'leave', who: gone })
        break
      }
      case 'move': {
        if (who.length > 0 && !who.some((name) => set.has(name))) {
          dropped.push({ change, reason: 'not-present' })
          break
        }
        applied.push({ type: 'move', who, to: change.to })
        break
      }
      case 'activity': {
        applied.push({ type: 'activity', who, text: change.text })
        break
      }
      case 'intent': {
        applied.push({ type: 'intent', text: change.text })
        break
      }
      default: {
        dropped.push({ change, reason: 'unknown-type' })
      }
    }
  }

  return { present: [...set], applied, dropped }
}

/**
 * 解析模型输出。
 * 任何一块缺失都不影响其他块；完全不是 JSON 时返回 null。
 */
export function parseAnalysis(raw, { maxChanges = 6, maxChars = 30, intentsMaxChars = 80 } = {}) {
  const data = parseJson(raw)
  if (!data || typeof data !== 'object') return null

  const sceneInput = data.scene
  const rawChanges = Array.isArray(sceneInput)
    ? sceneInput
    : (Array.isArray(sceneInput?.changes) ? sceneInput.changes : [])
  const normalized = normalizeChanges(rawChanges, { maxChanges, maxChars, intentsMaxChars })

  const together = data.together === true ? true : (data.together === false ? false : null)

  let canon = null
  const run = data.run
  if (run && typeof run === 'object' && typeof run.canon === 'boolean') canon = run.canon
  else if (typeof data.canon === 'boolean') canon = data.canon

  // 用户说的和场景不符时，模型应报冲突而不是改场景
  const conflict = Boolean(run && typeof run === 'object' && run.conflict === true)
  const conflictNote = conflict ? asString(run?.note).slice(0, 60) : ''

  return {
    emotion: normalizeEmotion(data.emotion),
    changes: normalized.changes,
    dropped: normalized.dropped,
    together,
    canon,
    conflict,
    conflictNote,
  }
}

/** 诊断用的一句话描述。 */
export function describeChange(change) {
  if (!change) return ''
  const who = Array.isArray(change.who) && change.who.length > 0 ? change.who.join('、') : ''
  if (change.type === 'move') return `move ${who}→${change.to ?? ''}`.trim()
  if (change.type === 'activity') return `activity ${who}:${change.text ?? ''}`.trim()
  if (change.type === 'intent') return `intent ${change.text ? change.text : '(clear)'}`
  return `${change.type} ${who}`.trim()
}
