#!/usr/bin/env node
/**
 * 一键导出诊断包：把聊天记录、判断器、场景、抽取、analyzer、情绪评价等
 * 全塞进一个 JSON 文件，方便别人提交 issue，我们这边直接看是哪个环节出的问题。
 *
 * 用法：
 *   node scripts/export-diagnostics.mjs                # 自动挑最近活跃的会话
 *   node scripts/export-diagnostics.mjs f380           # 指定会话（支持前缀）
 *   node scripts/export-diagnostics.mjs --redact       # 人名替换成「甲/乙」
 *   node scripts/export-diagnostics.mjs --out diag.json
 *
 * 输出：默认写到当前目录 dsh-shbot-diag-<会话>-<时间>.json
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const SESSIONS_ROOT = path.join(os.homedir(), '.dsh', 'storages', 'companion', 'sessions')
const ROOT = path.join(os.homedir(), '.dsh', 'storages', 'companion')
const PLUGIN_ROOT = path.resolve(import.meta.dirname, '..')

function parseArgs(argv) {
  const args = { session: '', redact: false, out: '', chat: 50, log: 50 }
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index]
    if (item === '--redact') args.redact = true
    else if (item === '--out') { args.out = argv[index + 1] ?? ''; index += 1 }
    else if (item === '--chat') { args.chat = Number(argv[index + 1]) || 50; index += 1 }
    else if (item === '--log') { args.log = Number(argv[index + 1]) || 50; index += 1 }
    else if (!item.startsWith('--')) args.session = item
  }
  return args
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
}

function readJsonl(file, tail = 0) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => line.trim())
    const use = tail > 0 ? lines.slice(-tail) : lines
    return use.map((line) => { try { return JSON.parse(line) } catch { return { _badLine: line.slice(0, 200) } } })
  } catch { return [] }
}

function gitInfo() {
  const run = (args) => {
    try { return execFileSync('git', args, { cwd: PLUGIN_ROOT, encoding: 'utf8' }).trim() } catch { return null }
  }
  return { branch: run(['rev-parse', '--abbrev-ref', 'HEAD']), commit: run(['rev-parse', '--short', 'HEAD']), tag: run(['describe', '--tags', '--abbrev=0']) }
}

function pickSession(wanted) {
  if (!fs.existsSync(SESSIONS_ROOT)) return null
  const dirs = fs.readdirSync(SESSIONS_ROOT).filter((name) => fs.statSync(path.join(SESSIONS_ROOT, name)).isDirectory())
  if (!wanted) {
    const sorted = dirs
      .map((name) => ({ name, at: fs.statSync(path.join(SESSIONS_ROOT, name)).mtimeMs }))
      .sort((a, b) => b.at - a.at)
    return sorted[0]?.name ?? null
  }
  return dirs.find((name) => name === wanted || name.startsWith(wanted) || name.includes(wanted)) ?? null
}

function redactBundle(bundle, names) {
  const map = new Map()
  let index = 0
  for (const name of names) {
    if (!name || map.has(name)) continue
    map.set(name, index === 0 ? '甲' : index === 1 ? '乙' : `角色${index + 1}`)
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

const args = parseArgs(process.argv.slice(2))
const sessionId = pickSession(args.session)
if (!sessionId) {
  console.error(`找不到会话：${args.session || SESSIONS_ROOT}`)
  process.exit(1)
}
const dir = path.join(SESSIONS_ROOT, sessionId)
const character = readJson(path.join(dir, 'character.json')) ?? {}

const memories = readJsonl(path.join(dir, 'memories.jsonl'))
const byKind = {}
const byWho = {}
for (const record of memories) {
  byKind[record.kind ?? '?'] = (byKind[record.kind ?? '?'] ?? 0) + 1
  if (record.who) byWho[record.who] = (byWho[record.who] ?? 0) + 1
}

const chat = (readJson(path.join(dir, 'chat-log.json')) ?? []).slice(-args.chat)
const recentTurns = readJson(path.join(dir, 'recent-turns.json')) ?? []
const bundle = {
  meta: {
    exportedAt: new Date().toISOString(),
    sessionId,
    plugin: readJson(path.join(PLUGIN_ROOT, 'package.json'))?.version ?? null,
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    git: gitInfo(),
    hostLoaded: readJson(path.join(ROOT, 'host-loaded.json')),
    counts: {
      chatTurns: chat.length,
      memories: memories.length,
      activeMemories: memories.filter((record) => !record.validTo).length,
      analyzerLog: readJsonl(path.join(dir, 'analyzer-log.jsonl')).length,
    },
    // 新版才有 chat-log.json；老会话里只有 recent-turns（3 轮）
    chatLogMissing: chat.length === 0,
  },
  // 对话：谁说了什么（默认最近 50 轮）
  chat,
  // 本轮注入：模型实际看到的东西
  injection: readJson(path.join(dir, 'last-injection.json')),
  // 判断器：mode/length/ask/scene/conflict 等决策
  judge: readJson(path.join(dir, 'last-plan.json')),
  // 场景与情绪
  scene: readJson(path.join(dir, 'scene.json')),
  state: readJson(path.join(dir, 'state.json')),
  // 抽取链路
  extract: readJson(path.join(dir, 'last-extract.json')),
  canon: readJson(path.join(dir, 'last-canon.json')),
  post: readJson(path.join(dir, 'last-post.json')),
  // 逐轮日志
  analyzerLog: readJsonl(path.join(dir, 'analyzer-log.jsonl'), args.log),
  appraisals: readJsonl(path.join(dir, 'appraisals.jsonl'), args.log),
  // 设置与人设
  settings: readJson(path.join(dir, 'settings.json')),
  character: { name: character.name, playerName: character.playerName, persona: character.persona, voice: character.voice, facts: character.facts },
  // 记忆概况（不导全量，太长）
  memorySummary: {
    byKind,
    byWho,
    recent: memories.slice(-20).map((record) => ({
      at: record.createdAt, kind: record.kind, who: record.who ?? null, topic: record.topic ?? null,
      predicate: record.predicate ?? null, validTo: record.validTo ?? null, text: record.text,
    })),
    canonActive: memories.filter((record) => record.kind === 'canon' && !record.validTo).map((record) => ({
      who: record.who ?? null, topic: record.topic, origin: record.source?.origin ?? null, text: record.text,
    })),
  },
  // 其它诊断文件
  diagnostics: {
    recentTurns,
    pending: readJson(path.join(dir, 'pending.json')),
    busState: readJson(path.join(dir, 'bus-state.json')),
    toolRegistry: readJson(path.join(ROOT, 'tool-registry.json')),
    extractorDiag: readJson(path.join(ROOT, 'extractor-diag.json')),
    busDiag: readJson(path.join(ROOT, 'bus-diag.json')),
  },
}

const final = args.redact ? redactBundle(bundle, [character.name, character.playerName, '千问', '何昊燃']) : bundle

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const out = args.out || path.join(process.cwd(), `dsh-shbot-diag-${sessionId.slice(8, 12)}-${stamp}.json`)
fs.writeFileSync(out, `${JSON.stringify(final, null, 2)}\n`, 'utf8')

const sizeKb = Math.round(fs.statSync(out).size / 1024)
console.log(`已导出：${out}`)
console.log(`会话：${sessionId}`)
console.log(`聊天 ${chat.length} 轮 / 记忆 ${memories.length} 条（有效 ${bundle.meta.counts.activeMemories}）/ analyzer ${bundle.meta.counts.analyzerLog} 轮`)
console.log(`大小：${sizeKb} KB`)
console.log('把这个文件直接附到 issue 里即可；含隐私内容时加 --redact 重新导出。')
