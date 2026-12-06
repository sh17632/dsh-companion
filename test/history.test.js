import test from 'node:test'
import assert from 'node:assert/strict'

import { appendTurns, repeatedPhrases, trimTurns } from '../src/core/history.js'

test('历史：最多保留 3 轮（6 条）', () => {
  const list = Array.from({ length: 10 }, (_, index) => ({ role: index % 2 ? 'her' : 'you', text: `m${index}`, at: index }))
  const trimmed = trimTurns(list, 3)
  assert.equal(trimmed.length, 6)
  assert.equal(trimmed[0].text, 'm4')
  assert.equal(trimmed[5].text, 'm9')
})

test('历史：过滤坏数据并截断长文本', () => {
  const trimmed = trimTurns([{ role: 'you', text: 'x'.repeat(500) }, { role: 'system', text: 'bad' }, null], 3)
  assert.equal(trimmed.length, 1)
  assert.equal(trimmed[0].text.length, 300)
})

test('历史：追加一轮后只留最近', () => {
  const history = [{ role: 'you', text: 'a', at: 1 }, { role: 'her', text: 'b', at: 1 }]
  const next = appendTurns(history, 'c', 'd', 1, 2)
  assert.equal(next.length, 2)
  assert.equal(next[0].text, 'c')
  assert.equal(next[1].text, 'd')
})

test('口癖：重复短句会被挑出来', () => {
  const history = [
    { role: 'you', text: '吃吗' },
    { role: 'her', text: '吃你的。' },
    { role: 'you', text: '好' },
    { role: 'her', text: '嗯。吃你的。' },
  ]
  const list = repeatedPhrases(history)
  assert.ok(list.includes('吃你的'))
})
