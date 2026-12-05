import test from 'node:test'
import assert from 'node:assert/strict'

import { conflictsWith, findSameTopic, isAboutUser, isDuplicateText, parseClaims } from '../src/core/canon.js'
import { resolveConfig } from '../src/core/config.js'
import { createWriter } from '../src/core/memory-writer.js'
import { compose } from '../src/core/compose.js'
import { createInitialState } from '../src/core/emotion.js'

const NOW = Date.parse('2026-12-05T12:00:00+08:00')
const config = resolveConfig({ character: { id: 'canon-test' } })

test('canon：涉及用户的内容一律拒绝', () => {
  assert.equal(isAboutUser('你答应过给我买相机'), true)
  assert.equal(isAboutUser('你喜欢安静'), true)
  assert.equal(isAboutUser('她爷爷在苏州开过一家茶馆'), false)
})

test('canon：同主题差异大算冲突', () => {
  const existing = { text: '她爷爷在苏州开茶馆' }
  assert.equal(conflictsWith(existing, { text: '她外公在杭州做丝绸' }), true)
  assert.equal(conflictsWith(existing, { text: '她爷爷在苏州开茶馆，后来关了' }), false)
})

test('canon：解析 JSON 并过滤空项', () => {
  const claims = parseClaims('{"claims":[{"topic":"家庭","text":"她爷爷开茶馆"},{"topic":"","text":"x"}]}')
  assert.equal(claims.length, 1)
  assert.equal(claims[0].topic, '家庭')
  assert.equal(parseClaims('not json').length, 0)
})

test('canon：写入时保留 topic', async () => {
  const records = []
  const store = {
    all: () => records,
    append: async (record) => { records.push(record) },
    update: async () => true,
  }
  const writer = createWriter({ config, store, now: () => NOW })
  await writer.write([{ kind: 'canon', text: '她爷爷在苏州开过茶馆', topic: '家庭', importance: 0.6 }])
  assert.equal(records[0].kind, 'canon')
  assert.equal(records[0].topic, '家庭')
})

test('canon：同主题查找', () => {
  const records = [{ id: '1', kind: 'canon', validTo: null, topic: '家庭', text: '她爷爷开茶馆' }]
  assert.equal(findSameTopic(records, '家庭')?.id, '1')
  assert.equal(findSameTopic(records, '朋友'), undefined)
})

test('canon：注入到 [她的设定]', () => {
  const state = createInitialState(config, NOW)
  const { text } = compose({
    state,
    memories: [],
    canon: [{ topic: '家庭', text: '她爷爷在苏州开过一家茶馆' }],
    config,
    nowMs: NOW,
  })
  assert.match(text, /\[她的设定\]/)
  assert.match(text, /她爷爷在苏州/)
  assert.match(text, /可以编/)
})

test('canon：无向量时用字面重合判断重复', () => {
  assert.equal(isDuplicateText('她有一个哥哥', '她有一个哥哥', 0.75), true)
  assert.equal(isDuplicateText('她家里做生意', '她妈妈管家里生意', 0.75), false)
})
