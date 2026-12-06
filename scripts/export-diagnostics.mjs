#!/usr/bin/env node
/**
 * 一键导出诊断包（命令行版）。设置页的「导出诊断包」按钮走的是同一份逻辑。
 *
 * 用法：
 *   node scripts/export-diagnostics.mjs                # 自动挑最近活跃的会话
 *   node scripts/export-diagnostics.mjs f380           # 指定会话（支持前缀）
 *   node scripts/export-diagnostics.mjs --redact       # 人名替换成「甲/乙」
 *   node scripts/export-diagnostics.mjs --out diag.json
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

import { collectDiagnostics, redactBundle } from '../src/dsh/diagnostics.js'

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

function gitInfo() {
  const run = (cmdArgs) => {
    try { return execFileSync('git', cmdArgs, { cwd: PLUGIN_ROOT, encoding: 'utf8' }).trim() } catch { return null }
  }
  return {
    branch: run(['rev-parse', '--abbrev-ref', 'HEAD']),
    commit: run(['rev-parse', '--short', 'HEAD']),
    tag: run(['describe', '--tags', '--abbrev=0']),
  }
}

function pickSession(wanted) {
  if (!fs.existsSync(SESSIONS_ROOT)) return null
  const dirs = fs.readdirSync(SESSIONS_ROOT).filter((name) => fs.statSync(path.join(SESSIONS_ROOT, name)).isDirectory())
  if (!wanted) {
    return dirs
      .map((name) => ({ name, at: fs.statSync(path.join(SESSIONS_ROOT, name)).mtimeMs }))
      .sort((a, b) => b.at - a.at)[0]?.name ?? null
  }
  return dirs.find((name) => name === wanted || name.startsWith(wanted) || name.includes(wanted)) ?? null
}

const args = parseArgs(process.argv.slice(2))
const sessionId = pickSession(args.session)
if (!sessionId) {
  console.error(`找不到会话：${args.session || SESSIONS_ROOT}`)
  process.exit(1)
}
const sessionDir = path.join(SESSIONS_ROOT, sessionId)
const bundle = collectDiagnostics({
  sessionDir,
  root: ROOT,
  pluginRoot: PLUGIN_ROOT,
  chatLimit: args.chat,
  logLimit: args.log,
})
bundle.meta.git = gitInfo()
bundle.meta.node = process.version
bundle.meta.platform = `${process.platform} ${process.arch}`

const final = args.redact
  ? redactBundle(bundle, [bundle.character?.name, bundle.character?.playerName, '千问', '何昊燃'])
  : bundle

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const out = args.out || path.join(process.cwd(), `dsh-shbot-diag-${sessionId.slice(8, 12)}-${stamp}.json`)
fs.writeFileSync(out, `${JSON.stringify(final, null, 2)}\n`, 'utf8')

console.log(`已导出：${out}`)
console.log(`会话：${sessionId}`)
console.log(`聊天 ${bundle.meta.counts.chatTurns} 轮 / 记忆 ${bundle.meta.counts.memories} 条（有效 ${bundle.meta.counts.activeMemories}）/ analyzer ${bundle.meta.counts.analyzerLog} 轮`)
console.log(`大小：${Math.round(fs.statSync(out).size / 1024)} KB`)
console.log('附到 issue 即可；含隐私内容时加 --redact 重新导出。')
