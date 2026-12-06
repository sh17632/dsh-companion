/**
 * 记忆写入规则：规范化、去重、矛盾覆盖、重要度。
 *
 * 记录不可变：修正靠新记录 + validTo/supersedes，不原地改文本。
 * 存储接口只需 { all, append, update }，不绑定具体实现。
 */
import { truncate } from './tokenize.js'
import { cosine } from './vector.js'
import { jaccard } from './tokenize.js'

export function normalizeText(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,，。.!！?？;；:：]+|[\s,，。.!！?？;；:：]+$/g, '')
    .trim()
}

function entityKey(entities) {
  return (entities ?? []).map((item) => String(item).toLowerCase()).sort().join('|')
}

function makeId(prefix = 'mem') {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return `${prefix}_${uuid.replace(/-/g, '').slice(0, 12)}`
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

/**
 * @param {{
 *   config: object,
 *   store: { all: () => object[], append: (record: object) => Promise<void>, update?: (id: string, patch: object) => Promise<void> },
 *   embedder?: { embed: (texts: string[]) => Promise<number[][]> } | null,
 *   now?: () => number,
 * }} deps
 */
export function createWriter({ config, store, embedder = null, now = () => Date.now() }) {
  const truncateLength = config.extraction.truncate

  /**
   * @param {Array<{ kind: string, text: string, entities?: string[], predicate?: string, value?: string, importance?: number, source?: object }>} candidates
   */
  async function write(candidates) {
    const stats = { added: [], merged: [], superseded: [], skipped: [] }
    const records = store.all()
    const active = records.filter((record) => !record.validTo)

    for (const candidate of candidates ?? []) {
      const kind = candidate.kind ?? 'fact'
      const text = normalizeText(candidate.text)
      if (text.length < config.extraction.minChars) {
        stats.skipped.push({ candidate, reason: 'too-short' })
        continue
      }

      const maxChars = truncateLength[kind] ?? truncateLength.fact
      const finalText = truncate(text, maxChars)

      // 1) 精确去重（同文本视为同一条，只强化）
      const exact = active.find((record) => normalizeText(record.text) === finalText)
      if (exact) {
        const patch = {
          importance: Math.max(exact.importance ?? 0, candidate.importance ?? 0.5),
          reinforcedAt: new Date(now()).toISOString(),
        }
        if (store.update) await store.update(exact.id, patch)
        stats.merged.push({ id: exact.id, text: finalText, reason: 'exact' })
        continue
      }

      // 2) 近重复：字面高度相似（不依赖向量）
      const similar = active.find((record) => jaccard(record.text, finalText) >= (config.extraction.dedupeJaccard ?? 0.9))
      if (similar) {
        if (store.update) {
          await store.update(similar.id, {
            importance: Math.max(similar.importance ?? 0, candidate.importance ?? 0.5),
            reinforcedAt: new Date(now()).toISOString(),
          })
        }
        stats.merged.push({ id: similar.id, text: finalText, reason: 'similar' })
        continue
      }

      // 3) 语义近重复（有 embedding 时）
      let vector = null
      if (embedder) {
        try {
          const [embedded] = await embedder.embed([finalText])
          vector = embedded
        } catch {
          vector = null // 向量不可用不应阻塞写入
        }
      }
      if (vector) {
        let best = null
        for (const record of active) {
          if (!Array.isArray(record.embedding)) continue
          const score = cosine(vector, record.embedding)
          if (score >= config.embedding.dedupeCosine && (!best || score > best.score)) {
            best = { record, score }
          }
        }
        if (best) {
          if (store.update) {
            await store.update(best.record.id, {
              importance: Math.max(best.record.importance ?? 0, candidate.importance ?? 0.5),
              reinforcedAt: new Date(now()).toISOString(),
            })
          }
          stats.merged.push({ id: best.record.id, text: finalText, reason: `vector:${best.score.toFixed(3)}` })
          continue
        }
      }

      // 3) 矛盾覆盖：同实体 + 同谓词 + 不同值
      const superseded = []
      if (candidate.predicate) {
        const sameKey = active.filter(
          (record) =>
            record.predicate === candidate.predicate &&
            entityKey(record.entities) === entityKey(candidate.entities) &&
            !record.validTo,
        )
        for (const record of sameKey) {
          const oldValue = normalizeText(record.value ?? record.text)
          const newValue = normalizeText(candidate.value ?? finalText)
          if (oldValue && newValue && oldValue !== newValue) {
            const patch = { validTo: new Date(now()).toISOString() }
            if (store.update) await store.update(record.id, patch)
            superseded.push(record.id)
          }
        }
      }

      const record = {
        id: makeId(kind === 'commitment' ? 'cmt' : kind === 'episode' ? 'epi' : 'mem'),
        characterId: config.character.id,
        kind,
        text: finalText,
        entities: candidate.entities ?? [],
        predicate: candidate.predicate ?? null,
        value: candidate.value ?? null,
        mood: candidate.mood ?? null,
        who: candidate.who ?? null,
        subject: candidate.subject ?? null,
        importance: Math.min(1, Math.max(0, candidate.importance ?? 0.5)),
        validFrom: new Date(now()).toISOString(),
        validTo: null,
        supersedes: superseded,
        source: candidate.source ?? null,
        embedding: vector,
        pinned: false,
        dueAt: candidate.dueAt ?? null,
        topic: candidate.topic ?? null,
        createdAt: new Date(now()).toISOString(),
        reinforcedAt: null,
        lastUsedAt: null,
        useCount: 0,
      }

      await store.append(record)
      stats.added.push(record)
      active.push(record)
    }

    return stats
  }

  return { write }
}

export { makeId, entityKey }
