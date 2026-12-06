/**
 * 场景判断：用于区分“在一起”和“远程”。
 *
 * 只做兜底：判断器给出 scene 时以判断器为准；
 * 判断器失败或拿不准时，用最近几轮的字面线索补一下。
 */

const TOGETHER = /(摸|抱|亲|旁边|身边|过来|躺|靠|这儿|这里|面前|怀里|拉着|牵手|贴)/

export function detectScene(text) {
  const value = String(text ?? '')
  if (!value.trim()) return 'unknown'
  return TOGETHER.test(value) ? 'together' : 'unknown'
}

export function sceneHint(scene) {
  if (scene === 'together') return '- 场景：你们现在在一起。不要用“到、迟到、见面、过来”这类异地措辞。'
  if (scene === 'remote') return '- 场景：你们不在一起。可以用“见面、到、路上”这类说法。'
  return ''
}

/** 把情景槽位格式化成注入文本：在等锅底（从 11:32 起，约 7 分钟）。 */
export function cleanSituation(value) {
  return String(value ?? "")
    .replace(/（从[^）]*）\s*$/g, "")
    .replace(/（约[^）]*）\s*$/g, "")
    .trim()
    .slice(0, 40)
}

export function formatSituation(scene, nowMs = Date.now()) {
  const situation = cleanSituation(scene?.situation)
  if (!situation) return ""
  const since = Number(scene?.since ?? 0)
  if (!since) return situation
  const start = new Date(since)
  const hh = String(start.getHours()).padStart(2, "0")
  const mm = String(start.getMinutes()).padStart(2, "0")
  const minutes = Math.max(0, Math.round((nowMs - since) / 60000))
  return minutes >= 60
    ? situation + "（从 " + hh + ":" + mm + " 起，约 " + Math.floor(minutes / 60) + " 小时）"
    : situation + "（从 " + hh + ":" + mm + " 起，约 " + minutes + " 分钟）"
}

/** 合并归并 LLM 给出的场景：situation 变了才重置 since，空值不覆盖。 */
export function mergeScene(previous, next, nowMs = Date.now()) {
  const prev = previous && typeof previous === 'object' ? previous : {}
  const incoming = next && typeof next === 'object' ? next : {}
  const present = Array.isArray(incoming.present)
    ? [...new Set(incoming.present.map((item) => String(item ?? '').trim()).filter(Boolean))].slice(0, 6)
    : (Array.isArray(prev.present) ? prev.present : [])
  const situation = cleanSituation(incoming.situation) || String(prev.situation ?? '')
  const changed = situation !== String(prev.situation ?? '') && situation !== ''
  return {
    present,
    situation,
    since: changed ? nowMs : (prev.since ?? (situation ? nowMs : null)),
    updatedAt: nowMs,
  }
}

/** 渲染 [现在] 区块；没有内容时返回空字符串。 */
export function renderScene(scene, nowMs = Date.now()) {
  const present = Array.isArray(scene?.present) ? scene.present.filter(Boolean) : []
  const situation = formatSituation(scene, nowMs)
  if (present.length === 0 && !situation) return ''
  const lines = []
  if (present.length > 0) lines.push('- 在场：' + present.join('、'))
  if (situation) lines.push('- 情景：' + situation)
  return lines.join('\n')
}
