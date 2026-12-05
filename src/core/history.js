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
