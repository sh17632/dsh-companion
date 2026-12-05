/**
 * LLM 评价器：把一轮对话读成情绪增量。
 *
 * 只依赖注入的 complete({system,user}) 函数，宿主层负责接模型；
 * 失败或无有效增量时返回 null，调用方回落到规则评价。
 */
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

export const APPRAISAL_FIELDS = ['affection', 'trust', 'valence', 'arousal', 'dominance']

export function createLlmAppraiser({ complete, config, logger = console }) {
  const cfg = config.appraisal
  if (!cfg?.enabled || !cfg.provider || !cfg.model || typeof complete !== 'function') return null

  return {
    async appraise({ userText, assistantText = '', state }) {
      const filled = String(cfg.prompt ?? '')
        .replaceAll('{user}', String(userText ?? ''))
        .replaceAll('{assistant}', String(assistantText ?? ''))
        .replaceAll('{state}', JSON.stringify({
          affection: state.affection,
          trust: state.trust,
          valence: state.valence,
          arousal: state.arousal,
          dominance: state.dominance,
        }))

      const raw = await complete({
        system: cfg.system,
        user: filled,
        maxTokens: cfg.maxTokens,
        timeoutMs: cfg.timeoutMs,
      })

      const data = parseJson(raw)
      if (!data) {
        logger?.warn?.('[companion] llm appraisal returned non-JSON output')
        return null
      }

      const delta = {}
      for (const field of APPRAISAL_FIELDS) {
        const value = Number(data?.delta?.[field])
        if (Number.isFinite(value) && value !== 0) delta[field] = value
      }
      if (Object.keys(delta).length === 0) return null

      return {
        id: 'llm',
        delta,
        reason: String(data?.reason ?? '').slice(0, 200),
      }
    },
  }
}
