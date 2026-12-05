/**
 * 极简 BM25（内存索引）。文档量在几万级时构建与查询都在毫秒级，
 * 不引入外部依赖，也不假设分词器存在。
 */
import { tokenize } from './tokenize.js'

const DEFAULTS = { k1: 1.2, b: 0.75 }

/**
 * @param {Array<{ id: string, text: string }>} docs
 * @param {{ k1?: number, b?: number, tokenizer?: (text: string) => string[] }} [options]
 */
export function buildBm25(docs, options = {}) {
  const { k1, b } = { ...DEFAULTS, ...options }
  const tokenizer = options.tokenizer ?? tokenize

  const postings = new Map() // token -> Map(docIndex -> tf)
  const lengths = new Array(docs.length)
  let totalLength = 0

  docs.forEach((doc, index) => {
    const tokens = tokenizer(doc.text ?? '')
    lengths[index] = tokens.length
    totalLength += tokens.length
    for (const token of tokens) {
      let entry = postings.get(token)
      if (!entry) {
        entry = new Map()
        postings.set(token, entry)
      }
      entry.set(index, (entry.get(index) ?? 0) + 1)
    }
  })

  const avgLength = docs.length > 0 ? totalLength / docs.length || 1 : 1
  const docCount = docs.length

  /**
   * @param {string} query
   * @param {{ limit?: number }} [opts]
   * @returns {Array<{ id: string, score: number }>}
   */
  function search(query, opts = {}) {
    const limit = opts.limit ?? 20
    if (docCount === 0) return []
    const queryTokens = tokenizer(query ?? '')
    if (queryTokens.length === 0) return []

    const scores = new Map()
    for (const token of new Set(queryTokens)) {
      const entry = postings.get(token)
      if (!entry) continue
      const df = entry.size
      const idf = Math.log(1 + (docCount - df + 0.5) / (df + 0.5))
      for (const [docIndex, tf] of entry) {
        const norm = k1 * (1 - b + (b * lengths[docIndex]) / avgLength)
        const score = idf * ((tf * (k1 + 1)) / (tf + norm))
        scores.set(docIndex, (scores.get(docIndex) ?? 0) + score)
      }
    }

    return [...scores.entries()]
      .map(([docIndex, score]) => ({ id: docs[docIndex].id, score }))
      .sort((a, b2) => b2.score - a.score)
      .slice(0, limit)
  }

  return { search, size: docCount, avgLength }
}
