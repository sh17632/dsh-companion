/**
 * 端到端冒烟：抽取 -> 写入 -> 检索 -> 组装 -> 情绪更新。
 * 不依赖 DSH 运行时，只用临时目录。
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { resolveConfig } from '../src/core/config.js'
import { createExtractor } from '../src/core/extract.js'
import { createWriter } from '../src/core/memory-writer.js'
import { retrieve } from '../src/core/retrieval.js'
import { compose } from '../src/core/compose.js'
import { createInitialState, step } from '../src/core/emotion.js'
import { createFileStore } from '../src/adapters/file-store.js'

const NOW = Date.parse('2026-12-05T12:00:00+08:00')
const config = resolveConfig({ character: { id: 'smoke' } })
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-smoke-'))

try {
  const store = await createFileStore({ root, characterId: 'smoke' })
  const extractor = createExtractor(config)
  const writer = createWriter({ config, store })
  let state = createInitialState(config, NOW)

  const turns = [
    '我叫小明，我喜欢吉他',
    '我讨厌吵闹的地方',
    '谢谢你，今天辛苦了',
    '明天下午三点见面',
  ]

  for (const userText of turns) {
    const extracted = extractor.extract({ userText })
    const candidates = [...extracted.facts, ...extracted.commitments, ...extracted.episodes]
    await writer.write(candidates.map((item) => ({ ...item, source: { session: 'smoke', turn: null } })))
    if (extracted.appraisal?.delta) state = step(state, extracted.appraisal.delta, config, NOW)
  }

  const { selected } = retrieve({ query: '你还记得我喜欢什么吗', records: store.all(), config, nowMs: NOW })
  const injected = compose({ state, memories: selected, config, nowMs: NOW })

  console.log('--- 记忆记录 ---')
  for (const record of store.all()) console.log(`[${record.kind}] ${record.text}`)
  console.log('\n--- 情绪状态 ---')
  console.log(JSON.stringify({ affection: state.affection, valence: state.valence, trust: state.trust }))
  console.log('\n--- 注入文本 ---')
  console.log(injected.text)
  console.log(`\n--- token 预算 --- ${injected.tokens}/${config.injection.maxTokens}`)

  if (store.all().length === 0) throw new Error('smoke: no memories written')
  if (!injected.text.includes('[她记得]')) throw new Error('smoke: injection missing memory section')
  if (injected.tokens > config.injection.maxTokens) throw new Error('smoke: token budget exceeded')
} finally {
  await fs.rm(root, { recursive: true, force: true })
}
