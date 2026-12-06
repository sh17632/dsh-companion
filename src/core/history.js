/**
 * 判断器用的最近对话：最多保留 N 轮（默认 3 轮 = 6 条）。
 *
 * 每轮结束追加“你 + 她”两条，覆盖写一个小文件；
 * 重启后 load() 读回来，判断器不会失忆。
 */
export function trimTurns(list, turns = 3) {
  return (Array.isArray(list) ? list : [])
    .filter((item) => item && (item.role === 'you' || item.role === 'her') && typeof item.text === 'string' && item.text.trim())
    .map((item) => ({ role: item.role, text: item.text.slice(0, 300), at: Number(item.at) || 0 }))
    .slice(-Math.max(1, turns) * 2)
}

export function appendTurns(history, userText, herText, turns = 3, now = Date.now()) {
  return trimTurns([
    ...(history ?? []),
    { role: 'you', text: String(userText ?? ''), at: now },
    { role: 'her', text: String(herText ?? ''), at: now },
  ], turns)
}

/**
 * 最近说过、容易重复的短句。
 * 取最近 N 轮她的话，按换行/标点切句；出现两次以上，或上一轮刚说过的短句。
 */
export function repeatedPhrases(history, { turns = 3, maxLen = 8, max = 3 } = {}) {
  const her = (Array.isArray(history) ? history : [])
    .filter((item) => item?.role === 'her' && item.text)
    .slice(-Math.max(1, turns))
  if (her.length === 0) return []
  const counts = new Map()
  her.forEach((item, index) => {
    const seen = new Set()
    for (const raw of String(item.text).split(/[\n。！？!?，,；;]/)) {
      const phrase = raw.trim()
      if (!phrase || phrase.length > maxLen) continue
      if (/^(嗯|好|行|哦|啊|知道了|没事)$/.test(phrase)) continue
      if (seen.has(phrase)) continue
      seen.add(phrase)
      counts.set(phrase, (counts.get(phrase) ?? 0) + 1)
    }
  })
  const last = String(her[her.length - 1].text)
  return [...counts.entries()]
    .filter(([phrase, count]) => count >= 2 || last.includes(phrase))
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([phrase]) => phrase)
}
