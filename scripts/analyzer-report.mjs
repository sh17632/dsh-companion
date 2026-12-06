#!/usr/bin/env node
/**
 * 读取 analyzer-log.jsonl，输出影子模式统计。
 *
 * 用法：
 *   node scripts/analyzer-report.mjs                 # 扫描所有会话
 *   node scripts/analyzer-report.mjs f380            # 只看某个会话
 *   node scripts/analyzer-report.mjs --tail 10       # 附带最近 10 条明细
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SESSIONS_ROOT = path.join(os.homedir(), '.dsh', 'storages', 'companion', 'sessions')

function parseArgs(argv) {
  const args = { session: '', tail: 0, root: SESSIONS_ROOT }
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index]
    if (item === '--tail') {
      args.tail = Number(argv[index + 1]) || 0
      index += 1
    } else if (item === '--root') {
      args.root = path.resolve(argv[index + 1] ?? SESSIONS_ROOT)
      index += 1
    } else if (!item.startsWith('--')) {
      args.session = item
    }
  }
  return args
}

function readLines(file) {
  try {
    return fs
      .readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => {
        try {
          return JSON.parse(line)
        } catch {
          return null
        }
      })
      .filter(Boolean)
  } catch {
    return []
  }
}

/** 路由判定归一：null / 缺失按「没说」处理。 */
function routeOf(entry) {
  if (entry.canon === true) return 'yes'
  if (entry.canon === false) return 'no'
  return 'unknown'
}

function reportSession(id, entries, tail) {
  if (entries.length === 0) return null
  const rows = { hit: 0, waste: 0, miss: 0, saved: 0, unknownWith: 0, unknownWithout: 0 }
  let failed = 0
  let ms = 0
  let promptChars = 0
  let changes = 0
  let droppedEvents = 0

  for (const entry of entries) {
    if (!entry.ok) failed += 1
    ms += Number(entry.ms) || 0
    promptChars += Number(entry.promptChars) || 0
    changes += Array.isArray(entry.changes) ? entry.changes.length : 0
    droppedEvents += Array.isArray(entry.dropped) ? entry.dropped.length : 0
    const route = routeOf(entry)
    const hasClaim = Number(entry.canonClaims) > 0
    if (route === 'yes') hasClaim ? (rows.hit += 1) : (rows.waste += 1)
    else if (route === 'no') hasClaim ? (rows.miss += 1) : (rows.saved += 1)
    else hasClaim ? (rows.unknownWith += 1) : (rows.unknownWithout += 1)
  }

  const judged = rows.hit + rows.waste + rows.miss + rows.saved
  const skipTotal = rows.miss + rows.saved
  const missRate = skipTotal > 0 ? ((rows.miss / skipTotal) * 100).toFixed(1) : '—'
  const hitRate = rows.hit + rows.waste > 0
    ? ((rows.hit / (rows.hit + rows.waste)) * 100).toFixed(1)
    : '—'

  return {
    id,
    total: entries.length,
    rows,
    judged,
    missRate,
    hitRate,
    avgMs: Math.round(ms / entries.length),
    avgChars: Math.round(promptChars / entries.length),
    avgChanges: (changes / entries.length).toFixed(2),
    droppedEvents,
    failed,
    tail: tail > 0 ? entries.slice(-tail) : [],
  }
}

function printReport(result) {
  const { id, total, rows, missRate, hitRate, avgMs, avgChars, avgChanges, droppedEvents, failed } = result
  console.log(`\n会话 ${id}：${total} 轮`)
  console.log(`  路由判断：该请 ${rows.hit + rows.waste} / 不该请 ${rows.miss + rows.saved} / 没说 ${rows.unknownWith + rows.unknownWithout}`)
  console.log('  四格：')
  console.log(`    该请 & 有 claim  ${String(rows.hit).padStart(3)}   命中`)
  console.log(`    该请 & 无 claim  ${String(rows.waste).padStart(3)}   空跑（可省） 空跑率 ${(100 - Number(hitRate)).toFixed(1)}%`)
  console.log(`    不该请 & 有 claim ${String(rows.miss).padStart(3)}   漏报 ⚠`)
  console.log(`    不该请 & 无 claim ${String(rows.saved).padStart(3)}   省对`)
  console.log(`  漏报率 ${missRate}%（门槛 5%）`)
  console.log(`  场景事件：平均 ${avgChanges} 条/轮；校验丢弃 ${droppedEvents} 条`)
  console.log(`  耗时：平均 ${avgMs}ms；提示词平均 ${avgChars} 字符；失败 ${failed} 次`)
  if (result.tail.length > 0) {
    console.log('  最近明细：')
    for (const entry of result.tail) {
      const route = routeOf(entry)
      const flag = route === 'no' && Number(entry.canonClaims) > 0 ? '  ⚠漏报' : ''
      const scene = (entry.changes ?? []).join(' | ') || '-'
      console.log(`    ${entry.at}  路由=${route} claims=${entry.canonClaims} 场景=${scene}${flag}`)
    }
  }
}

const args = parseArgs(process.argv.slice(2))
const root = args.root
const all = fs.existsSync(root)
  ? fs.readdirSync(root).filter((name) => fs.statSync(path.join(root, name)).isDirectory())
  : []
// 支持只写前几位（如 f380），和 logic-check 行为一致
const ids = args.session
  ? all.filter((name) => name === args.session || name.startsWith(args.session) || name.includes(args.session))
  : all.filter((name) => fs.existsSync(path.join(root, name, 'analyzer-log.jsonl')))

if (ids.length === 0) {
  console.log(`没有匹配到会话：${args.session || root}`)
  process.exit(0)
}

let printed = 0
for (const id of ids) {
  const file = path.join(root, id, 'analyzer-log.jsonl')
  const entries = readLines(file)
  if (entries.length === 0) continue
  const result = reportSession(id, entries, args.tail)
  if (!result) continue
  printReport(result)
  printed += 1
}

if (printed === 0) console.log('日志为空。')
