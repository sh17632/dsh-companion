#!/usr/bin/env node
/**
 * 对话逻辑体检 CLI：只读，不改任何文件。
 *
 * 用法：
 *   node scripts/logic-check.mjs                 # 扫描所有会话
 *   node scripts/logic-check.mjs f380            # 只看某个会话（按目录名前缀匹配）
 *   node scripts/logic-check.mjs --json          # 输出 JSON
 *   node scripts/logic-check.mjs --days 7        # 约定老化阈值
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { auditSession } from '../src/core/logic-audit.js'

const SESSIONS_ROOT = path.join(os.homedir(), '.dsh', 'storages', 'companion', 'sessions')

function parseArgs(argv) {
  const args = { session: '', root: SESSIONS_ROOT, days: 14, json: false }
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index]
    if (item === '--json') args.json = true
    else if (item === '--days') {
      args.days = Number(argv[index + 1]) || 14
      index += 1
    } else if (item === '--root') {
      args.root = path.resolve(argv[index + 1] ?? SESSIONS_ROOT)
      index += 1
    } else if (!item.startsWith('--')) args.session = item
  }
  return args
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function readJsonl(file) {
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

function loadSession(dir) {
  return {
    memories: readJsonl(path.join(dir, 'memories.jsonl')),
    state: readJson(path.join(dir, 'state.json')),
    scene: readJson(path.join(dir, 'scene.json')),
    recentTurns: readJson(path.join(dir, 'recent-turns.json')) ?? [],
    character: readJson(path.join(dir, 'character.json')),
  }
}

function printSession(id, result) {
  const { counts, findings } = result
  const head = `会话 ${id}：记录 ${counts.records}（有效 ${counts.active}），warn ${counts.warn} / info ${counts.info}`
  console.log(`\n${head}`)
  if (findings.length === 0) {
    console.log('  ✓ 没有发现结构性问题')
    return
  }
  for (const item of findings) {
    const mark = item.level === 'warn' ? '⚠' : '·'
    console.log(`  ${mark} [${item.code}] ${item.title}`)
    console.log(`     ${item.detail}`)
  }
}

const args = parseArgs(process.argv.slice(2))
if (!fs.existsSync(args.root)) {
  console.log(`目录不存在：${args.root}`)
  process.exit(0)
}

const all = fs.readdirSync(args.root).filter((name) => fs.statSync(path.join(args.root, name)).isDirectory())
const targets = args.session
  ? all.filter((name) => name === args.session || name.startsWith(args.session) || name.includes(args.session))
  : all

if (targets.length === 0) {
  console.log(`没有匹配的会话：${args.session || '(全部)'}`)
  process.exit(0)
}

const report = []
for (const id of targets) {
  const data = loadSession(path.join(args.root, id))
  if (data.memories.length === 0 && !data.state && !data.scene) continue
  const result = auditSession({ ...data, staleCommitmentDays: args.days })
  report.push({ id, ...result })
}

if (args.json) {
  console.log(JSON.stringify(report, null, 2))
} else {
  for (const item of report) printSession(item.id, item)
  const totalWarn = report.reduce((sum, item) => sum + item.counts.warn, 0)
  console.log(`\n合计 warn ${totalWarn} 条。`)
}
