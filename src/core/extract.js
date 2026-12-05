/**
 * 抽取器：把一轮对话变成结构化候选（事实 / 约定 / 事件 / 评价）。
 *
 * 策略通过 config.extraction.strategy 选择；核心不 import 任何模型客户端，
 * LLM 策略由 adapters 注入，便于替换与离线测试。
 */
import { truncate } from './tokenize.js'
import { parseDueAt } from './time-parse.js'

function compileRules(rules) {
  return (rules ?? []).map((rule) => ({ ...rule, regex: new RegExp(rule.pattern, 'u') }))
}

function firstMatch(regex, text) {
  const match = regex.exec(text)
  if (!match) return null
  return match
}

function allMatches(regex, text) {
  const global = new RegExp(regex.source, `${regex.flags.replace('g', '')}g`)
  return [...text.matchAll(global)]
}

export function createHeuristicExtractor(config) {
  const extraction = config.extraction
  const factRules = compileRules(extraction.patterns)
  const commitmentRules = compileRules(extraction.commitments)
  const appraisalRules = compileRules(extraction.appraisal)

  // 抗拒词（"随便/行吧/都行"）优先于通用规则：用户敷衍时小幅掉好感/心情/安全感
  const reluctantWords = config.messaging?.reluctantWords ?? []
  if (reluctantWords.length > 0) {
    const pattern = reluctantWords.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
    appraisalRules.unshift({
      id: 'reluctant',
      regex: new RegExp(pattern, 'u'),
      delta: config.messaging.reluctantDelta ?? {},
      reason: '敷衍',
    })
  }

  /**
   * @param {{ userText: string, context?: string }} input
   */
  function extract({ userText }) {
    const text = String(userText ?? '').trim()
    const result = { facts: [], commitments: [], episodes: [], appraisal: null }
    if (!text) return result

    for (const rule of factRules) {
      if (result.facts.length >= extraction.maxFacts) break
      const match = firstMatch(rule.regex, text)
      if (!match) continue
      const value = String(match.groups?.v ?? match[1] ?? '').trim()
      if (!value) continue
      // 问句不是事实：「我喜欢喝什么吗」这种不该入库
      if (/[吗呢？?]$/.test(match[0]) || /什么|怎么|为什么|哪儿|哪里/.test(value)) continue
      result.facts.push({
        kind: 'fact',
        text: match[0],
        entities: rule.entities ?? [],
        predicate: rule.predicate,
        value,
        importance: rule.importance ?? 0.5,
      })
    }

    for (const rule of commitmentRules) {
      if (result.commitments.length >= extraction.maxCommitments) break
      for (const match of allMatches(rule.regex, text)) {
        result.commitments.push({
          kind: 'commitment',
          text: match[0],
          entities: rule.entities ?? [],
          predicate: 'appointment',
          value: match[0],
          dueAt: parseDueAt(text),
          importance: rule.importance ?? 0.8,
        })
        if (result.commitments.length >= extraction.maxCommitments) break
      }
    }

    if (extraction.maxEpisodes > 0 && text.length >= extraction.minEpisodeChars) {
      result.episodes.push({
        kind: 'episode',
        text: truncate(text, extraction.truncate.episode),
        entities: [],
        predicate: null,
        value: null,
        importance: 0.4,
      })
    }

    for (const rule of appraisalRules) {
      if (rule.regex.test(text)) {
        result.appraisal = { id: rule.id, delta: rule.delta, reason: rule.reason ?? '' }
        break
      }
    }

    return result
  }

  return { extract }
}

export function createExtractor(config) {
  const strategy = config.extraction.strategy
  if (strategy === 'heuristic') return createHeuristicExtractor(config)
  if (strategy === 'llm') {
    throw new TypeError('companion: llm extractor must be provided by adapters/llm-extractor.js')
  }
  throw new TypeError(`companion: unknown extraction.strategy "${strategy}"`)
}
