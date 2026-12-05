/**
 * OpenAI 兼容的 embedding 客户端（llama.cpp / LM Studio / Ollama 的 /v1 接口）。
 *
 * 责任：
 * - 归一化 + 维度校验
 * - 超时、熔断、缓存
 * - probe()：探测 + 语义自检（维度对、相关 > 无关）
 *
 * 不可用时抛 EmbeddingUnavailable，调用方降级为纯词法，不阻塞对话。
 */
import { cosine, normalize } from '../core/vector.js'

export class EmbeddingUnavailable extends Error {
  constructor(message) {
    super(message)
    this.name = 'EmbeddingUnavailable'
  }
}

const CACHE_LIMIT = 512
const FAILURE_THRESHOLD = 3
const OPEN_MS = 60_000

export function createEmbeddingClient(config, { fetchImpl = globalThis.fetch, logger = console } = {}) {
  const { mode, url, model, dimensions, timeoutMs } = config.embedding
  const enabled = mode === 'external'

  let failures = 0
  let openUntil = 0
  const cache = new Map()

  function base(pathname) {
    return `${String(url).replace(/\/+$/, '')}${pathname}`
  }

  async function request(pathname, init = {}) {
    if (!enabled) throw new EmbeddingUnavailable('embedding mode is off')
    if (Date.now() < openUntil) throw new EmbeddingUnavailable('embedding circuit is open')
    const response = await fetchImpl(base(pathname), {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new EmbeddingUnavailable(`HTTP ${response.status} ${text.slice(0, 120)}`)
    }
    return response.json()
  }

  function remember(text, vector) {
    cache.set(text, vector)
    if (cache.size > CACHE_LIMIT) {
      const oldest = cache.keys().next().value
      cache.delete(oldest)
    }
  }

  async function embed(texts) {
    const input = (texts ?? []).map((text) => String(text ?? ''))
    if (input.length === 0) return []
    if (!enabled) throw new EmbeddingUnavailable('embedding mode is off')

    const missing = []
    for (const text of input) if (!cache.has(text)) missing.push(text)

    if (missing.length > 0) {
      try {
        const body = await request('/v1/embeddings', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model, input: missing }),
        })
        const vectors = Array.isArray(body?.data) ? body.data.map((item) => item.embedding) : null
        if (!vectors || vectors.length !== missing.length) {
          throw new EmbeddingUnavailable('embedding response shape mismatch')
        }
        for (const vector of vectors) {
          if (!Array.isArray(vector) || vector.length !== dimensions) {
            throw new EmbeddingUnavailable(`embedding dimension ${vector?.length} != ${dimensions}`)
          }
        }
        missing.forEach((text, index) => remember(text, normalize(vectors[index])))
        failures = 0
      } catch (error) {
        failures += 1
        if (failures >= FAILURE_THRESHOLD) openUntil = Date.now() + OPEN_MS
        if (error instanceof EmbeddingUnavailable) throw error
        throw new EmbeddingUnavailable(error?.message ?? String(error))
      }
    }

    return input.map((text) => cache.get(text))
  }

  /**
   * 探测：模型列表 + 三句语义自检。
   * 只要求"相关 > 无关"，不假设具体分数分布。
   */
  async function probe() {
    if (!enabled) return { ok: false, reason: 'embedding mode is off' }
    const started = Date.now()
    try {
      const models = await request('/v1/models', { method: 'GET' })
      const modelId = models?.data?.[0]?.id ?? null

      const probes = ['她喜欢画画', '她平时爱涂鸦', '今天股市大跌']
      const vectors = []
      for (const text of probes) {
        const result = await request('/v1/embeddings', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model, input: [text] }),
        })
        const vector = result?.data?.[0]?.embedding
        if (!Array.isArray(vector) || vector.length !== dimensions) {
          return { ok: false, reason: `dimension ${vector?.length} != ${dimensions}` }
        }
        vectors.push(normalize(vector))
      }

      const related = cosine(vectors[0], vectors[1])
      const unrelated = cosine(vectors[0], vectors[2])
      const gap = related - unrelated
      const latencyMs = Date.now() - started
      const ok = gap >= 0.05
      return {
        ok,
        reason: ok ? 'ok' : `semantic gap ${gap.toFixed(3)} < 0.05`,
        modelId,
        dim: vectors[0].length,
        latencyMs,
        gap,
      }
    } catch (error) {
      return { ok: false, reason: error?.message ?? String(error) }
    }
  }

  async function embedQuery(text) {
    const prefix = config.embedding.queryPrefix ?? ''
    const [vector] = await embed([prefix ? prefix + String(text ?? '') : String(text ?? '')])
    return vector
  }

  return {
    enabled,
    embed,
    embedQuery,
    probe,
    stats: () => ({ failures, openUntil, cached: cache.size }),
  }
}

export function createNullEmbedder() {
  return {
    enabled: false,
    embed: async () => {
      throw new EmbeddingUnavailable('embedding is not configured')
    },
    probe: async () => ({ ok: false, reason: 'embedding is not configured' }),
    stats: () => ({ failures: 0, openUntil: 0, cached: 0 }),
  }
}
