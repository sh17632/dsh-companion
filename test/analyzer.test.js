import test from 'node:test'
import assert from 'node:assert/strict'

import {
  CHANGE_TYPES,
  buildAnalyzerPrompt,
  describeChange,
  normalizeChanges,
  parseAnalysis,
  validateChanges,
} from '../src/core/analyzer.js'

function wrap(body) {
  return '```json\n' + JSON.stringify(body) + '\n```'
}

test('分析器：完整输出被正确解析', () => {
  const parsed = parseAnalysis(wrap({
    emotion: { delta: { affection: 1, valence: 0.1, trust: 0 }, reason: '被夸了' },
    scene: { changes: [{ type: 'move', who: ['千问'], to: '展馆门口' }] },
    together: true,
    run: { canon: false },
  }))
  assert.deepEqual(parsed.emotion.delta, { affection: 1, valence: 0.1 })
  assert.equal(parsed.emotion.reason, '被夸了')
  assert.equal(parsed.changes.length, 1)
  assert.equal(parsed.changes[0].to, '展馆门口')
  assert.equal(parsed.together, true)
  assert.equal(parsed.canon, false)
})

test('分析器：非 JSON 返回 null', () => {
  assert.equal(parseAnalysis('我觉得挺好的'), null)
  assert.equal(parseAnalysis(''), null)
})

test('分析器：各块互相独立，缺 emotion 不影响 changes', () => {
  const parsed = parseAnalysis(wrap({
    scene: { changes: [{ type: 'leave', who: ['大肥鱼'] }] },
  }))
  assert.equal(parsed.emotion, null)
  assert.equal(parsed.changes.length, 1)
  assert.equal(parsed.together, null)
  assert.equal(parsed.canon, null)
})

test('分析器：without run 时 canon 为 null（不知道，不是 false）', () => {
  const parsed = parseAnalysis(wrap({ scene: { changes: [] } }))
  assert.equal(parsed.canon, null)
})

test('分析器：together 只认 true/false，其他一律 null', () => {
  assert.equal(parseAnalysis(wrap({ together: true })).together, true)
  assert.equal(parseAnalysis(wrap({ together: false })).together, false)
  assert.equal(parseAnalysis(wrap({ together: 'unknown' })).together, null)
  assert.equal(parseAnalysis(wrap({ together: 'true' })).together, null)
})

test('分析器：未知事件类型被丢弃', () => {
  const parsed = parseAnalysis(wrap({
    scene: { changes: [{ type: 'teleport', who: ['千问'] }, { type: 'leave', who: ['大肥鱼'] }] },
  }))
  assert.equal(parsed.changes.length, 1)
  assert.equal(parsed.changes[0].type, 'leave')
  assert.equal(parsed.dropped[0].reason, 'unknown-type')
})

test('分析器：move 缺 to 被丢弃', () => {
  const parsed = parseAnalysis(wrap({ scene: { changes: [{ type: 'move', who: ['千问'] }] } }))
  assert.equal(parsed.changes.length, 0)
  assert.equal(parsed.dropped[0].reason, 'no-target')
})

test('分析器：activity 缺 text 被丢弃', () => {
  const parsed = parseAnalysis(wrap({ scene: { changes: [{ type: 'activity', who: ['千问'], text: '  ' }] } }))
  assert.equal(parsed.changes.length, 0)
  assert.equal(parsed.dropped[0].reason, 'no-text')
})

test('分析器：intent 空字符串是合法输入（取消意图）', () => {
  const parsed = parseAnalysis(wrap({ scene: { changes: [{ type: 'intent', text: '' }] } }))
  assert.equal(parsed.changes.length, 1)
  assert.equal(parsed.changes[0].type, 'intent')
  assert.equal(parsed.changes[0].text, '')
})

test('分析器：intent 完全没有 text 字段被丢弃', () => {
  const parsed = parseAnalysis(wrap({ scene: { changes: [{ type: 'intent' }] } }))
  assert.equal(parsed.changes.length, 0)
  assert.equal(parsed.dropped[0].reason, 'no-text')
})

test('分析器：代称不能当在场者，join 因此被丢弃', () => {
  const parsed = parseAnalysis(wrap({ scene: { changes: [{ type: 'join', who: ['用户'] }] } }))
  assert.equal(parsed.changes.length, 0)
  assert.equal(parsed.dropped[0].reason, 'no-who')
})

test('分析器：who 里的代称被过滤，真名保留', () => {
  const parsed = parseAnalysis(wrap({ scene: { changes: [{ type: 'leave', who: ['她', '大肥鱼'] }] } }))
  assert.deepEqual(parsed.changes[0].who, ['大肥鱼'])
})

test('分析器：超过 maxChanges 的事件被丢弃', () => {
  const changes = Array.from({ length: 4 }, (_, index) => ({ type: 'intent', text: `t${index}` }))
  const parsed = parseAnalysis(wrap({ scene: { changes } }), { maxChanges: 2 })
  assert.equal(parsed.changes.length, 2)
  assert.equal(parsed.dropped.filter((item) => item.reason === 'over-limit').length, 2)
})

test('分析器：长文本按 maxChars 截断', () => {
  const parsed = parseAnalysis(wrap({ scene: { changes: [{ type: 'activity', text: 'x'.repeat(80) }] } }), { maxChars: 10 })
  assert.equal(parsed.changes[0].text.length, 10)
})

test('校验：join 新人成功，重复加入被丢弃', () => {
  const state = { present: ['何昊燃', '千问'] }
  const ok = validateChanges(state, [{ type: 'join', who: ['大肥鱼'] }])
  assert.deepEqual(ok.present, ['何昊燃', '千问', '大肥鱼'])
  assert.equal(ok.applied.length, 1)

  const dup = validateChanges(state, [{ type: 'join', who: ['千问'] }])
  assert.equal(dup.applied.length, 0)
  assert.equal(dup.dropped[0].reason, 'already-present')
})

test('校验：leave 不在场的人被丢弃', () => {
  const result = validateChanges({ present: ['何昊燃'] }, [{ type: 'leave', who: ['大肥鱼'] }])
  assert.equal(result.applied.length, 0)
  assert.equal(result.dropped[0].reason, 'not-present')
})

test('校验：leave 在场的人成功移除', () => {
  const result = validateChanges({ present: ['何昊燃', '大肥鱼'] }, [{ type: 'leave', who: ['大肥鱼'] }])
  assert.deepEqual(result.present, ['何昊燃'])
  assert.equal(result.applied.length, 1)
})

test('校验：move 的人不在场被丢弃', () => {
  const result = validateChanges({ present: ['千问'] }, [{ type: 'move', who: ['何昊燃'], to: '展馆' }])
  assert.equal(result.applied.length, 0)
  assert.equal(result.dropped[0].reason, 'not-present')
})

test('校验：连续事件按顺序累积（先离开再换地方）', () => {
  const result = validateChanges({ present: ['千问'] }, [
    { type: 'leave', who: ['千问'] },
    { type: 'move', who: ['千问'], to: '展馆' },
  ])
  assert.equal(result.applied.length, 1)
  assert.equal(result.dropped[0].reason, 'not-present')
})

test('校验：不改动传入的状态数组', () => {
  const state = { present: ['千问'] }
  validateChanges(state, [{ type: 'join', who: ['大肥鱼'] }])
  assert.deepEqual(state.present, ['千问'])
})

test('提示词：占位符全部替换', () => {
  const prompt = buildAnalyzerPrompt({
    template: 'u={user} a={assistant} e={emotion} s={scene}',
    userText: '你好',
    assistantText: '嗨',
    emotion: { valence: 0.1 },
    scene: { present: ['千问'] },
  })
  assert.ok(prompt.includes('u=你好'))
  assert.ok(prompt.includes('a=嗨'))
  assert.ok(prompt.includes('"valence":0.1'))
  assert.ok(prompt.includes('千问'))
})

test('提示词：模板为空时返回空串而不是 undefined', () => {
  assert.equal(buildAnalyzerPrompt({ template: undefined }), '')
})

test('描述：事件能读成一句话', () => {
  assert.equal(describeChange({ type: 'move', who: ['千问'], to: '展馆' }), 'move 千问→展馆')
  assert.equal(describeChange({ type: 'intent', text: '' }), 'intent (clear)')
  assert.equal(describeChange({ type: 'leave', who: ['大肥鱼'] }), 'leave 大肥鱼')
  assert.equal(describeChange(null), '')
})

test('常量：事件类型清单固定', () => {
  assert.deepEqual(CHANGE_TYPES, ['join', 'leave', 'move', 'activity', 'intent'])
})

test('规整：非数组输入返回空结果', () => {
  const result = normalizeChanges(null)
  assert.deepEqual(result.changes, [])
  assert.deepEqual(result.dropped, [])
})
