import test from 'node:test'
import assert from 'node:assert/strict'

import { detectScene, formatSituation, mergeScene, renderScene, sceneHint } from '../src/core/scene.js'

test('场景：共处线索', () => {
  assert.equal(detectScene('手给你，摸吧'), 'together')
  assert.equal(detectScene('我抱着你呢'), 'together')
  assert.equal(detectScene('今天天气不错'), 'unknown')
})

test('场景：提示语', () => {
  assert.match(sceneHint('together'), /异地措辞/)
  assert.match(sceneHint('remote'), /见面/)
  assert.equal(sceneHint('unknown'), '')
})

test('情景：带起始时间与时长', () => {
  const now = Date.now()
  const text = formatSituation({ situation: '在等锅底', since: now - 7 * 60000 }, now)
  assert.match(text, /在等锅底/)
  assert.match(text, /约 7 分钟/)
})

test('场景：合并时只在情景变化后重置 since', () => {
  const t0 = 1000
  const first = mergeScene({}, { present: ['你', '千问'], situation: '在火锅店' }, t0)
  assert.deepEqual(first.present, ['你', '千问'])
  const same = mergeScene(first, { present: ['你', '千问'], situation: '在火锅店' }, t0 + 60000)
  assert.equal(same.since, t0)
  const changed = mergeScene(first, { present: ['你', '千问', '大肥鱼'], situation: '大肥鱼到了' }, t0 + 120000)
  assert.equal(changed.since, t0 + 120000)
  assert.equal(changed.present.length, 3)
  const empty = mergeScene(changed, { situation: '' }, t0 + 180000)
  assert.equal(empty.situation, '大肥鱼到了')
})

test('场景：渲染在场与情景', () => {
  const text = renderScene({ present: ['你', '千问'], situation: '在火锅店', since: Date.now() - 60000 })
  assert.match(text, /在场：你、千问/)
  assert.match(text, /情景：在火锅店/)
})
