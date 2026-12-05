/**
 * 分词与 token 估算。
 *
 * 中文没有空格，BM25 直接用字二元（bigram）效果稳定，且不依赖分词器；
 * 英文/数字按连续串切分。estimateTokens 是保守估算，用途是预算截断，
 * 不是精确计费——需要精确值时接真实 tokenizer。
 */

const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/
const CJK_RUN_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g
const WORD_RE = /[a-z0-9_'-]+/g

export function isCjk(char) {
  return CJK_RE.test(char)
}

/** 返回检索用的 token 列表（保留重复，供词频使用）。 */
export function tokenize(text) {
  const s = String(text ?? '').toLowerCase()
  const out = []

  for (const match of s.matchAll(WORD_RE)) out.push(match[0])

  for (const run of s.matchAll(CJK_RUN_RE)) {
    const chars = run[0]
    if (chars.length === 1) {
      out.push(chars)
      continue
    }
    for (let i = 0; i < chars.length - 1; i += 1) out.push(chars.slice(i, i + 2))
  }

  return out
}

/**
 * 保守 token 估算：
 * - 汉字约 0.75 token/字（中英混合保守放大）
 * - 拉丁词约 1.3 token/词
 * - 其余字符约 0.3 token/字符
 */
export function estimateTokens(text) {
  const s = String(text ?? '')
  if (s.length === 0) return 0

  let tokens = 0
  const stripped = s.replace(CJK_RUN_RE, (run) => {
    tokens += run.length * 0.75
    return ' '
  })
  for (const word of stripped.matchAll(WORD_RE)) {
    tokens += Math.max(1, word[0].length * 0.35)
  }
  const rest = stripped.replace(WORD_RE, ' ').replace(/\s+/g, '')
  tokens += rest.length * 0.3
  return Math.ceil(tokens)
}

/** 词集合的 Jaccard 相似度，用于 MMR 去冗余。 */
export function jaccard(a, b) {
  const setA = new Set(Array.isArray(a) ? a : tokenize(a))
  const setB = new Set(Array.isArray(b) ? b : tokenize(b))
  if (setA.size === 0 || setB.size === 0) return 0
  let inter = 0
  for (const token of setA) if (setB.has(token)) inter += 1
  return inter / (setA.size + setB.size - inter)
}

/** 截断到指定长度，不切坏代理对。 */
export function truncate(text, maxChars) {
  const s = String(text ?? '')
  if (s.length <= maxChars) return s
  return `${Array.from(s).slice(0, maxChars).join('')}…`
}
