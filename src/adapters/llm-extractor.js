/**
 * LLM 抽取器适配层：核心只依赖一个 chat(messages) -> string 函数，
 * 由宿主注入（DSH 的 llm 服务或本地 OpenAI 兼容端点）。
 *
 * 输出必须是 JSON；解析失败返回空结果并记录，不抛出到对话链路。
 */
import { truncate } from '../core/tokenize.js'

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

function asString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function asDelta(value) {
  if (!value || typeof value !== 'object') return null
  const delta = {}
  for (const field of ['affection', 'trust', 'valence', 'arousal']) {
    const number = Number(value[field])
    if (Number.isFinite(number) && number !== 0) delta[field] = number
  }
  return Object.keys(delta).length > 0 ? delta : null
}

/**
 * @param {{
 *   chat: (messages: Array<{ role: string, content: string }>) => Promise<string>,
 *   config: object,
 *   logger?: Console,
 * }} deps
 */
export function createLlmExtractor({ chat, config, logger = console }) {
  const extraction = config.extraction
  const { system, prompt } = extraction.llm

  async function extract({ userText, context = '' }) {
    const filled = String(prompt)
      .replaceAll('{user}', String(userText ?? ''))
      .replaceAll('{context}', String(context ?? ''))

    const messages = []
    if (system) messages.push({ role: 'system', content: String(system) })
    messages.push({ role: 'user', content: filled })

    const raw = await chat(messages)
    const data = parseJson(raw)
    if (!data) {
      logger?.warn?.('[companion] llm extractor returned non-JSON output: ' + String(raw ?? '').slice(0, 200))
      return { facts: [], commitments: [], episodes: [], appraisal: null, scene: null, raw: String(raw ?? '').slice(0, 800), failed: true }
    }

    // 关系单独一组；稳定属性（喜好/习惯/拥有物）交给设定层，这里不再产出
    const relations = [
      ...(Array.isArray(data.relations) ? data.relations : []),
      ...(Array.isArray(data.facts) ? data.facts.filter((item) => asString(item?.predicate) === 'relation') : []),
    ]
      .map((item) => ({
        kind: 'fact',
        text: asString(item?.text ?? item?.value),
        entities: Array.isArray(item?.entities) ? item.entities.map(String) : [],
        predicate: 'relation',
        value: asString(item?.value),
        importance: Number.isFinite(Number(item?.importance)) ? Number(item.importance) : 0.8,
        explicit: item?.explicit === true,
      }))
      .filter((item) => item.text)
      .slice(0, extraction.maxFacts)

    const facts = relations

    const commitments = (Array.isArray(data.commitments) ? data.commitments : [])
      .map((item) => ({
        kind: 'commitment',
        text: asString(item?.text),
        entities: [],
        predicate: 'appointment',
        value: asString(item?.text),
        importance: Number.isFinite(Number(item?.importance)) ? Number(item.importance) : 0.85,
      }))
      .filter((item) => item.text)
      .slice(0, extraction.maxCommitments)

    const episodes = (Array.isArray(data.episodes) ? data.episodes : [])
      .map((item) => ({
        kind: 'episode',
        text: truncate(asString(item?.text), extraction.truncate.episode),
        entities: [],
        predicate: null,
        value: null,
        importance: Number.isFinite(Number(item?.importance)) ? Number(item.importance) : 0.4,
      }))
      .filter((item) => item.text)
      .slice(0, Math.max(0, extraction.maxEpisodes))

    const appraisal = data.appraisal
      ? {
          id: asString(data.appraisal.id) || 'llm',
          delta: asDelta(data.appraisal.delta),
          reason: asString(data.appraisal.reason),
        }
      : null

    const scene = data.scene && typeof data.scene === 'object'
      ? {
          present: Array.isArray(data.scene.present) ? data.scene.present.map(String) : [],
          situation: asString(data.scene.situation),
        }
      : null

    return { facts, commitments, episodes, appraisal, scene, raw: String(raw ?? '').slice(0, 800) }
  }

  return { extract }
}
