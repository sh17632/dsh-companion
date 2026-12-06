/**
 * 诊断包：把一个会话的「模型看到了什么、判断器怎么决定、场景/情绪/记忆怎么变」
 * 打包成一个对象。CLI（scripts/export-diagnostics.mjs）和设置页的「导出诊断包」
 * 共用这一份逻辑，避免两边各写一遍。
 *
 * 只读，不改任何状态。
 */
import fs from 'node:fs'
import path from 'node:path'

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function readJsonl(file, tail = 0) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => line.trim())
    const use = tail > 0 ? lines.slice(-tail) : lines
    return use.map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return { _badLine: line.slice(0, 200) }
      }
    })
  } catch {
    return []
  }
}

function memorySummary(memories) {
  const byKind = {}
  const byWho = {}
  for (const record of memories) {
    byKind[record.kind ?? '?'] = (byKind[record.kind ?? '?'] ?? 0) + 1
    if (record.who) byWho[record.who] = (byWho[record.who] ?? 0) + 1
  }
  return {
    byKind,
    byWho,
    recent: memories.slice(-20).map((record) => ({
      at: record.createdAt,
      kind: record.kind,
      who: record.who ?? null,
      topic: record.topic ?? null,
      predicate: record.predicate ?? null,
      validTo: record.validTo ?? null,
      text: record.text,
    })),
    canonActive: memories
      .filter((record) => record.kind === 'canon' && !record.validTo)
      .map((record) => ({
        who: record.who ?? null,
        topic: record.topic,
        origin: record.source?.origin ?? null,
        text: record.text,
      })),
  }
}

/**
 * @param {{
 *   sessionDir: string,     // ~/.dsh/storages/companion/sessions/<id>
 *   root: string,           // ~/.dsh/storages/companion
 *   pluginRoot?: string,    // 插件仓库根目录（读 package.json 版本）
 *   chatLimit?: number,
 *   logLimit?: number,
 *   pluginVersion?: string,
 * }} input
 */
export function collectDiagnostics({
  sessionDir,
  root,
  pluginRoot = null,
  chatLimit = 50,
  logLimit = 50,
  pluginVersion = null,
} = {}) {
  const sessionId = path.basename(sessionDir)
  const character = readJson(path.join(sessionDir, 'character.json')) ?? {}
  const rawMemories = readJsonl(path.join(sessionDir, 'memories.jsonl'))
  const badMemoryLines = rawMemories.filter((record) => record._badLine).length
  const memories = rawMemories.filter((record) => !record._badLine)
  const chat = (readJson(path.join(sessionDir, 'chat-log.json')) ?? []).slice(-chatLimit)
  const version = pluginVersion
    ?? (pluginRoot ? (readJson(path.join(pluginRoot, 'package.json'))?.version ?? null) : null)

  return {
    meta: {
      exportedAt: new Date().toISOString(),
      sessionId,
      plugin: version,
      counts: {
        chatTurns: chat.length,
        memories: memories.length,
        activeMemories: memories.filter((record) => !record.validTo).length,
        badMemories: badMemoryLines,
        analyzerLog: readJsonl(path.join(sessionDir, 'analyzer-log.jsonl')).length,
      },
      // 老会话没有 chat-log.json（之前只存 3 轮 recent-turns）
      chatLogMissing: chat.length === 0,
    },
    chat,
    injection: readJson(path.join(sessionDir, 'last-injection.json')),
    judge: readJson(path.join(sessionDir, 'last-plan.json')),
    scene: readJson(path.join(sessionDir, 'scene.json')),
    state: readJson(path.join(sessionDir, 'state.json')),
    extract: readJson(path.join(sessionDir, 'last-extract.json')),
    canon: readJson(path.join(sessionDir, 'last-canon.json')),
    post: readJson(path.join(sessionDir, 'last-post.json')),
    analyzerLog: readJsonl(path.join(sessionDir, 'analyzer-log.jsonl'), logLimit),
    appraisals: readJsonl(path.join(sessionDir, 'appraisals.jsonl'), logLimit),
    settings: readJson(path.join(sessionDir, 'settings.json')),
    character: {
      name: character.name,
      playerName: character.playerName,
      persona: character.persona,
      voice: character.voice,
      facts: character.facts,
    },
    memorySummary: memorySummary(memories),
    diagnostics: {
      recentTurns: readJson(path.join(sessionDir, 'recent-turns.json')) ?? [],
      pending: readJson(path.join(sessionDir, 'pending.json')),
      busState: readJson(path.join(sessionDir, 'bus-state.json')),
      hostLoaded: readJson(path.join(root, 'host-loaded.json')),
      toolRegistry: readJson(path.join(root, 'tool-registry.json')),
      extractorDiag: readJson(path.join(root, 'extractor-diag.json')),
      busDiag: readJson(path.join(root, 'bus-diag.json')),
    },
  }
}

/** 把人名替换成甲/乙，便于公开贴 issue。 */
export function redactBundle(bundle, names = []) {
  const map = new Map()
  let index = 0
  for (const name of names) {
    const key = String(name ?? '').trim()
    if (!key || map.has(key)) continue
    map.set(key, index === 0 ? '甲' : index === 1 ? '乙' : `角色${index + 1}`)
    index += 1
  }
  const walk = (value) => {
    if (typeof value === 'string') {
      let out = value
      for (const [from, to] of map) out = out.split(from).join(to)
      return out
    }
    if (Array.isArray(value)) return value.map(walk)
    if (value && typeof value === 'object') {
      const out = {}
      for (const [key, item] of Object.entries(value)) out[key] = walk(item)
      return out
    }
    return value
  }
  return walk(bundle)
}
