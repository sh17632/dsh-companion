import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveConfig } from '../src/core/config.js'
import { createExtractor } from '../src/core/extract.js'

const config = resolveConfig({ character: { id: 'test' } })
const extractor = createExtractor(config)

test('规则抽取：名字 / 喜好 / 生日 / 约定', () => {
  const result = extractor.extract({
    userText: '我叫小明，我喜欢吉他，生日是3月1日，明天下午三点见面',
  })

  const predicates = result.facts.map((item) => item.predicate)
  assert.ok(predicates.includes('name'))
  assert.ok(predicates.includes('like'))
  assert.ok(predicates.includes('birthday'))
  assert.equal(result.commitments.length, 1)
  assert.match(result.commitments[0].text, /明天下午三点见面/)
})

test('评价规则产出情绪增量', () => {
  const praise = extractor.extract({ userText: '谢谢你，今天辛苦了' })
  assert.equal(praise.appraisal.id, 'praise')
  assert.ok(praise.appraisal.delta.affection > 0)

  const cold = extractor.extract({ userText: '随便吧' })
  assert.equal(cold.appraisal.id, 'reluctant')
  assert.ok(cold.appraisal.delta.affection < 0)
})

test('无关文本不产生候选', () => {
  const result = extractor.extract({ userText: '好的' })
  assert.equal(result.facts.length, 0)
  assert.equal(result.commitments.length, 0)
  assert.equal(result.appraisal, null)
})
