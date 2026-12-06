import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { collectDiagnostics, redactBundle } from '../src/dsh/diagnostics.js'

async function makeSession() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'companion-diag-'))
  await fs.writeFile(path.join(dir, 'character.json'), JSON.stringify({ name: '千问', playerName: '何昊燃', persona: '假装是设定' }))
  await fs.writeFile(path.join(dir, 'memories.jsonl'), [
    JSON.stringify({ id: 'm1', kind: 'canon', who: 'her', topic: '口味', text: '她喝全糖', validTo: null, createdAt: '2026-12-06T00:00:00.000Z' }),
    JSON.stringify({ id: 'm2', kind: 'canon', who: 'her', topic: '口味', text: '旧的', validTo: '2026-12-06T01:00:00.000Z', createdAt: '2026-12-05T00:00:00.000Z' }),
    JSON.stringify({ id: 'm3', kind: 'episode', text: '一起看展' }),
    'not-json',
  ].join('\n'))
  await fs.writeFile(path.join(dir, 'chat-log.json'), JSON.stringify(
    Array.from({ length: 60 }, (_, index) => ({ at: String(index), user: `u${index}`, her: `h${index}` })),
  ))
  await fs.writeFile(path.join(dir, 'last-plan.json'), JSON.stringify({ decision: { conflict: false } }))
  await fs.writeFile(path.join(dir, 'analyzer-log.jsonl'), Array.from({ length: 80 }, (_, index) => JSON.stringify({ at: String(index), ok: true })).join('\n'))
  return dir
}

test('诊断包：聊天只留最近 N 轮，坏行不炸', async () => {
  const dir = await makeSession()
  try {
    const bundle = collectDiagnostics({ sessionDir: dir, root: dir, chatLimit: 50, logLimit: 20 })
    assert.equal(bundle.chat.length, 50)
    assert.equal(bundle.chat[0].user, 'u10')
    assert.equal(bundle.analyzerLog.length, 20)
    assert.equal(bundle.meta.chatLogMissing, false)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('诊断包：记忆统计区分有效与失效', async () => {
  const dir = await makeSession()
  try {
    const bundle = collectDiagnostics({ sessionDir: dir, root: dir })
    assert.equal(bundle.meta.counts.memories, 3)          // 坏行被跳过
    assert.equal(bundle.meta.counts.badMemories, 1)       // 但坏行数量要能看到
    assert.equal(bundle.meta.counts.activeMemories, 2)    // m2 已失效
    assert.equal(bundle.memorySummary.canonActive.length, 1)
    assert.equal(bundle.memorySummary.byKind.canon, 2)
    assert.equal(bundle.memorySummary.byKind.episode, 1)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('诊断包：缺文件时返回空值而不是抛错', () => {
  const bundle = collectDiagnostics({ sessionDir: path.join(os.tmpdir(), 'companion-diag-missing-xyz'), root: os.tmpdir() })
  assert.equal(bundle.chat.length, 0)
  assert.equal(bundle.meta.chatLogMissing, true)
  assert.equal(bundle.scene, null)
  assert.equal(bundle.judge, null)
})

test('诊断包：redact 把人名换成甲/乙，结构不变', async () => {
  const dir = await makeSession()
  try {
    const bundle = collectDiagnostics({ sessionDir: dir, root: dir })
    const masked = redactBundle(bundle, ['千问', '何昊燃'])
    assert.equal(masked.character.name, '甲')
    assert.equal(masked.character.playerName, '乙')
    assert.ok(!JSON.stringify(masked).includes('千问'))
    assert.equal(Object.keys(masked).sort().join(','), Object.keys(bundle).sort().join(','))
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})
