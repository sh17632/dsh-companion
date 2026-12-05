/**
 * 她的设定（canon）：模型即兴编出来、并需要长期保持一致的“她自己世界”的内容。
 *
 * 与记忆的边界：
 * - canon 只描述她自己的世界（家庭、朋友、经历、物件），不涉及用户事实；
 * - 涉及用户的内容一律拒绝，用户事实只能来自真实对话；
 * - 与已有 canon 冲突时进入待确认，不直接写入。
 */
import { jaccard } from './tokenize.js'

const USER_PRONOUNS = ['你', '您', '你们', '你俩']

/** 抽取提示词：只让她交代“自己的世界”。 */
export function canonPrompt(userText, assistantText) {
  return [
    '判断下面这段对话里，她有没有说出关于“她自己世界”的设定（家庭、朋友、工作、经历、物件、喜好）。',
    '规则：',
    '- 只提取关于她自己的稳定设定，不要提取用户的信息；',
    '- 不要提取临时状态（今天累了、现在饿了）；',
    '- 含糊但稳定的说法也要提取，例如“家里做生意”“具体不想多说”；',
    '- 宁可多提取一条稳定设定，也不要漏掉；',
    '- 不要提取已经在对话里发生过的具体事件；',
    '- 每条给一个 topic（2-6 字）和一句 text（不超过 60 字）；',
    '- 没有就给空数组。',
    '只输出 JSON：{"claims":[{"topic":"家庭","text":"她爷爷在苏州开过一家茶馆"},{"topic":"家世","text":"她家里做生意，衣食住行都沾点"}]}',
    '',
    '用户：' + String(userText ?? ''),
    '她：' + String(assistantText ?? ''),
  ].join('\n')
}

export function parseClaims(raw) {
  const text = String(raw ?? '')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return []
  try {
    const data = JSON.parse(text.slice(start, end + 1))
    if (!Array.isArray(data?.claims)) return []
    return data.claims
      .map((item) => ({
        topic: String(item?.topic ?? '').trim().slice(0, 20),
        text: String(item?.text ?? '').trim().slice(0, 120),
      }))
      .filter((item) => item.topic && item.text)
  } catch {
    return []
  }
}

/** 任何以“你”开头的、或明显在描述用户的，都不是 canon。 */
export function isAboutUser(text) {
  const value = String(text ?? '').trim()
  if (!value) return true
  if (/^(你|您)/.test(value)) return true
  return /你(?:答应|说过|喜欢|叫|是|在)/.test(value) && !/她/.test(value)
}

/** 无向量时的近重复判断：字面重合度高就跳过。 */
export function isDuplicateText(a, b, threshold = 0.75) {
  return jaccard(a, b) >= threshold
}

/** 同主题、且内容差异明显 → 冲突。 */
export function conflictsWith(existing, incoming) {
  if (!existing || !incoming) return false
  const similarity = jaccard(existing.text, incoming.text)
  return similarity < 0.45
}

/** 从已有 canon 记录里找到同主题的一条。 */
export function findSameTopic(records, topic) {
  return (records ?? []).find((record) =>
    record.kind === 'canon'
    && !record.validTo
    && record.topic
    && record.topic === topic,
  )
}
