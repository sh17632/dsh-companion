/**
 * 素材选择：从检索到的记忆和“她的设定”里，挑一两条可以联想的线索。
 *
 * 只提供素材，不预设台词：
 * - 相关度高的优先；
 * - 最近用过的降权，避免每轮都提同一件事；
 * - 返回 1–2 条，模型用不用都行。
 */
import { jaccard } from './tokenize.js'

function relevance(userText, text) {
  return jaccard(userText, text)
}

export function pickAnchors({ items = [], canon = [], recent = [], userText = '', limit = 2 }) {
  const candidates = []
  for (const item of items) {
    const record = item?.record ?? item
    if (!record?.text) continue
    if (record.kind === 'commitment') continue
    candidates.push({ text: record.text, kind: record.kind ?? 'memory', importance: Number(record.importance ?? 0.5) })
  }
  for (const entry of canon) {
    if (!entry?.text) continue
    candidates.push({ text: entry.text, kind: 'canon', importance: 0.6 })
  }
  if (candidates.length === 0) return []

  const repeated = (text) => Math.max(0, ...recent.map((item) => jaccard(String(item), text)))
  const seen = new Set()
  return candidates
    .filter((item) => {
      if (seen.has(item.text)) return false
      seen.add(item.text)
      return true
    })
    .map((item) => ({
      ...item,
      score: item.importance * 0.5 + relevance(userText, item.text) * 0.5 - repeated(item.text) * 0.6,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit))
}

/** 渲染成提示词段落；没有素材时返回空串。 */
export function renderAnchors(anchors) {
  if (!anchors || anchors.length === 0) return ''
  const lines = ['[可以联想]']
  for (const item of anchors) lines.push(`- ${item.text}`)
  lines.push('（用不用都行，不要每轮都用同一条。）')
  return lines.join('\n')
}
