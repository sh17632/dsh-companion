/**
 * 跨会话互通：peer 发现、重名消歧、限流。
 *
 * 纯逻辑，不直接碰 agent 服务；发送由 Runtime 负责。
 */
import fs from 'node:fs'
import path from 'node:path'

function shortId(sessionId) {
  return String(sessionId ?? '').replace(/^session-/, '').slice(0, 4)
}

function readName(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    return String(raw?.name ?? '').trim()
  } catch {
    return ''
  }
}

/**
 * 扫描会话目录，生成 peer 列表。
 * @param {string} sessionsDir storages/companion/sessions
 * @param {Record<string,string>} aliases sessionId -> 手动别名
 */
export function peersFromSessions(sessionsDir, aliases = {}) {
  let entries = []
  try {
    entries = fs.readdirSync(sessionsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  } catch {
    return []
  }
  const peers = []
  for (const entry of entries) {
    const sessionId = entry.name
    const profileFile = path.join(sessionsDir, sessionId, 'character.json')
    const name = readName(profileFile) || shortId(sessionId)
    peers.push({ id: sessionId, sessionId, name })
  }
  const nameCount = new Map()
  for (const peer of peers) nameCount.set(peer.name, (nameCount.get(peer.name) ?? 0) + 1)
  const used = new Set()
  return peers
    .map((peer) => {
      const alias = String(aliases[peer.sessionId] ?? '').trim()
      const base = alias || (nameCount.get(peer.name) > 1 ? `${peer.name}·${shortId(peer.sessionId)}` : peer.name)
      let label = base
      let index = 2
      while (used.has(label)) label = `${base}-${index++}`
      used.add(label)
      return { ...peer, label, aliased: Boolean(alias) }
    })
    .sort((a, b) => a.label.localeCompare(b.label))
}

/**
 * 按 id / label / name 解析目标。
 * @returns {{peer?:object, error?:string, candidates?:object[]}}
 */
export function resolvePeer(peers, to) {
  const value = String(to ?? '').trim()
  if (!value) return { error: 'missing-target' }
  const byId = peers.find((peer) => peer.id === value || peer.sessionId === value)
  if (byId) return { peer: byId }
  const byLabel = peers.find((peer) => peer.label === value)
  if (byLabel) return { peer: byLabel }
  const byName = peers.filter((peer) => peer.name === value)
  if (byName.length === 1) return { peer: byName[0] }
  if (byName.length > 1) {
    return { error: 'ambiguous-target', candidates: byName.map((peer) => peer.label) }
  }
  return { error: 'unknown-target', candidates: peers.map((peer) => peer.label) }
}

/** 从互通消息开头解析发件人 label。 */
export function parseInbound(text) {
  const match = String(text ?? '').match(/^\[来自\s+([^\]]+)\]\s*\n?/)
  if (!match) return null
  return { fromLabel: match[1].trim() }
}

export function inboundText(fromLabel, text) {
  return `[来自 ${fromLabel}]\n${String(text ?? '').trim()}`
}

/**
 * 每对 peer 的分钟级限流。
 * @param {{sent?: Array<{pair:string, at:number}>}} state
 */
export function checkRate(state, pair, now, perMinute = 2) {
  const windowStart = now - 60_000
  const recent = (state.sent ?? []).filter((item) => item.at >= windowStart && item.pair === pair)
  const limit = Math.max(0, Math.floor(perMinute))
  if (recent.length >= limit) {
    const oldest = recent.reduce((min, item) => Math.min(min, item.at), now)
    return { ok: false, retryAt: oldest + 60_000, used: recent.length, limit }
  }
  return { ok: true, used: recent.length, limit }
}

export function recordSend(state, pair, now) {
  const sent = (state.sent ?? []).filter((item) => item.at >= now - 60_000)
  sent.push({ pair, at: now })
  return { ...state, sent }
}

export { shortId }

/** 取互通消息的正文（去掉 [来自 X] 头）。 */
export function inboundBody(text) {
  const value = String(text ?? "")
  const match = value.match(/^\[来自[^\]]+\]\s*\n?([\s\S]*)$/)
  return (match ? match[1] : value).trim()
}

/**
 * 这条互通消息需不需要回。
 * 纯附和、确认、道别不回复；带问号或正常内容才回。
 */
export function needsReply(text) {
  const body = inboundBody(text).replace(/^我是[^。]+。/, "").trim()
  if (!body) return false
  if (/[？?]/.test(body)) return true
  if (body.length <= 8 && /^(嗯|恩|好|好哦|好呀|行|行吧|收到|知道了|晚安|早点睡|睡吧|ok)/i.test(body)) return false
  return true
}
