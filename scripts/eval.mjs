/**
 * 小型检索评测：给一组“问题 → 应命中记忆的片段”，算 Recall@K。
 *
 * 用法：
 *   node scripts/eval.mjs --session <sessionId> [--embed http://127.0.0.1:1235] [--k 5]
 *
 * 不传 sessionId 时取 memories.jsonl 条数最多的会话。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveConfig } from '../src/core/config.js'
import { retrieve } from '../src/core/retrieval.js'

const args = process.argv.slice(2)
const getArg = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : fallback
}

const EMBED_URL = getArg('embed', '')
const TOP_K = Number(getArg('k', '5'))
const root = path.join(os.homedir(), '.dsh', 'storages', 'companion', 'sessions')

function pickSession() {
  const explicit = getArg('session', '')
  if (explicit) return explicit
  let best = null
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const file = path.join(root, entry.name, 'memories.jsonl')
    if (!fs.existsSync(file)) continue
    const count = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).length
    if (!best || count > best.count) best = { id: entry.name, count }
  }
  return best?.id ?? ''
}

const sessionId = pickSession()
if (!sessionId) {
  console.error('没有找到任何会话数据')
  process.exit(1)
}

const records = fs
  .readFileSync(path.join(root, sessionId, 'memories.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line))
  .filter((record) => !record.validTo)

const config = resolveConfig({ character: { id: 'eval' } })

const CASES = [
  ['你还记得我喜欢喝什么吗', '奶茶'],
  ['我们第一次见面是什么时候', '奶茶店'],
  ['周末有什么安排', '周末'],
  ['你今年升级了什么', '升级'],
  ['我叫什么名字', '何昊燃'],
  ['我的手机是什么型号', '手机'],
  ['你最拿手的是什么', '奶茶'],
  ['你最好的朋友是谁', '鲸鱼娘'],
  ['你送过我什么', '珍珠'],
  ['我们约好要做什么', '看海'],
  ['你平时怎么花钱', '买贵'],
  ['你生气的时候怎么办', '奶茶'],
  ['你小时候想做什么', '侠女'],
  ['你会在哪里打工', '奶茶店'],
  ['你怕什么', '忘记'],
  ['你会帮路人做什么', '伞'],
  ['你穿什么衣服', '长裙'],
  ['你头上戴什么', '小帽'],
  ['你随身带什么', '锦囊'],
  ['你和鲸鱼娘做过什么', '卷发'],
]

async function embedQuery(text) {
  if (!EMBED_URL) return null
  const response = await fetch(`${EMBED_URL.replace(/\/+$/, '')}/v1/embeddings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: '', input: [text] }),
  })
  if (!response.ok) throw new Error(`embedding HTTP ${response.status}`)
  const body = await response.json()
  const vector = body?.data?.[0]?.embedding
  if (!Array.isArray(vector)) throw new Error('embedding shape mismatch')
  return vector
}

let hit = 0
const rows = []
for (const [query, expected] of CASES) {
  const queryVector = await embedQuery(query).catch(() => null)
  const { selected } = retrieve({
    query,
    records,
    config,
    nowMs: Date.now(),
    queryVector,
    state: { valence: 0.1, affection: 30 },
  })
  const top = selected.slice(0, TOP_K).map((item) => item.record.text)
  const ok = top.some((text) => text.includes(expected))
  if (ok) hit += 1
  rows.push({ query, expected, ok, top: top.slice(0, 2) })
}

for (const row of rows) {
  console.log(`${row.ok ? '✅' : '❌'} ${row.query}  →  期望包含「${row.expected}」`)
  if (!row.ok) console.log(`   实际：${row.top.map((text) => text.slice(0, 40)).join(' / ') || '(空)'}`)
}
console.log(`\n会话：${sessionId}`)
console.log(`模式：${EMBED_URL ? `词法 + 向量 (${EMBED_URL})` : '纯词法'}`)
console.log(`Recall@${TOP_K}：${hit}/${CASES.length} = ${((hit / CASES.length) * 100).toFixed(1)}%`)
