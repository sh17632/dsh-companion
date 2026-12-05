/**
 * 向量工具：归一化与余弦。索引只存归一化后的向量，
 * 因此余弦退化为点积；这也让不同实现（fp32/fp16/int8）有一致的比较口径。
 */

export function normalize(vector) {
  let sum = 0
  for (const value of vector) sum += value * value
  const norm = Math.sqrt(sum)
  if (!Number.isFinite(norm) || norm === 0) return new Array(vector.length).fill(0)
  return vector.map((value) => value / norm)
}

export function isNormalized(vector, tolerance = 1e-3) {
  let sum = 0
  for (const value of vector) sum += value * value
  return Math.abs(Math.sqrt(sum) - 1) <= tolerance
}

/** 余弦相似度；任一向量为空或长度为 0 时返回 0。 */
export function cosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0
  const length = Math.min(a.length, b.length)
  if (length === 0) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  if (normA === 0 || normB === 0) return 0
  return dot / Math.sqrt(normA * normB)
}
