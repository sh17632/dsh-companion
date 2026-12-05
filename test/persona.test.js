import test from 'node:test'
import assert from 'node:assert/strict'

import {
  applyFactChange,
  defaultProfile,
  detectPending,
  initialsOf,
  matchFacts,
  normalizeProfile,
  renderPersona,
} from '../src/core/persona.js'

function profileWith(facts) {
  return normalizeProfile({
    name: '香雪',
    gender: 'female',
    playerName: '小明',
    persona: '温柔的大二学生',
    brief: '慢热，熟了话多',
    facts,
  })
}

test('归一化：缺字段用默认值，脏数据被丢弃', () => {
  const profile = normalizeProfile({ name: 'A', facts: [{ text: '  ' }, { text: '手机:iPhone', keys: ['手机'] }] })
  assert.equal(profile.name, 'A')
  assert.equal(profile.gender, 'female')
  assert.equal(profile.facts.length, 1)
  assert.equal(profile.facts[0].who, 'her')
  assert.equal(profile.facts[0].enabled, true)
})

test('渲染：名字、原文、基调、命中小目条都在', () => {
  const profile = profileWith([
    { id: '1', text: '手机:iPhone 16', keys: ['手机'], who: 'her', enabled: true },
    { id: '2', text: '你怕吵', keys: ['吵'], who: 'you', enabled: true },
  ])
  const text = renderPersona(profile, { matched: [profile.facts[0]] })
  assert.match(text, /香雪/)
  assert.match(text, /温柔的大二学生/)
  assert.match(text, /慢热/)
  assert.match(text, /iPhone 16/)
  assert.doesNotMatch(text, /怕吵/) // 没命中就不注入
})

test('渲染：没有命中时走兜底条数', () => {
  const profile = profileWith([
    { id: '1', text: 'A', keys: ['a'] },
    { id: '2', text: 'B', keys: ['b'] },
    { id: '3', text: 'C', keys: ['c'] },
  ])
  const text = renderPersona(profile, { fallbackFacts: 2 })
  assert.match(text, /A/)
  assert.match(text, /B/)
  assert.doesNotMatch(text, /C/)
})

test('关键词与拼音首字母都能命中', () => {
  const profile = profileWith([{ id: '1', text: '手机:iPhone', keys: ['手机'] }])
  assert.equal(matchFacts(profile, '我的手机换了').length, 1)
  assert.equal(matchFacts(profile, 'sj').length, 1)
  assert.equal(initialsOf('手机'), 'sj')
  assert.equal(matchFacts(profile, '吃饭').length, 0)
})

test('停用的条目不参与命中与渲染', () => {
  const profile = profileWith([{ id: '1', text: '手机:iPhone', keys: ['手机'], enabled: false }])
  assert.equal(matchFacts(profile, '手机').length, 0)
  assert.doesNotMatch(renderPersona(profile, {}), /iPhone/)
})

test('换新检测：同关键词 + 换新措辞', () => {
  const profile = profileWith([{ id: '1', text: '手机:iPhone 16', keys: ['手机'] }])
  const pending = detectPending(profile, '你手机换成安卓了')
  assert.equal(pending.length, 1)
  assert.equal(pending[0].replaces, '1')
  assert.equal(detectPending(profile, '今天天气不错').length, 0)
})

test('采纳待确认：旧条停用，新条追加', () => {
  const profile = profileWith([{ id: '1', text: '手机:iPhone 16', keys: ['手机'] }])
  const next = applyFactChange(profile, { text: '手机换成安卓', keys: ['手机'], who: 'her', replaces: '1' })
  assert.equal(next.facts.length, 2)
  assert.equal(next.facts[0].enabled, false)
  assert.equal(next.facts[1].enabled, true)
})

test('默认档案可直接渲染', () => {
  assert.ok(renderPersona(defaultProfile('香雪'), {}).includes('香雪'))
})

test('换新检测：我手机换成安卓 → 归属「你」', () => {
  const profile = profileWith([{ id: 'f1', text: '手机：iPhone 16', keys: ['手机'], who: 'you' }])
  const pending = detectPending(profile, '我手机换成安卓了')
  assert.equal(pending.length, 1)
  assert.equal(pending[0].who, 'you')
  assert.equal(pending[0].text, '手机：安卓')
  assert.equal(pending[0].replaces, 'f1')
})

test('换新检测：你手机改成 X → 归属「她」', () => {
  const profile = profileWith([{ id: 'f2', text: '手机：iPhone 16', keys: ['手机'], who: 'her' }])
  const pending = detectPending(profile, '你手机改成小米了')
  assert.equal(pending.length, 1)
  assert.equal(pending[0].who, 'her')
  assert.equal(pending[0].replaces, 'f2')
})

test('口吻字段：自称、口头禅、示例都会渲染', () => {
  const profile = normalizeProfile({
    name: '千问',
    voice: { self: '本小姐', catchphrases: ['好呀好呀'], examples: [{ user: '在吗', her: '本小姐在呢' }] },
  })
  const text = renderPersona(profile, {})
  assert.match(text, /\[口吻\]/)
  assert.match(text, /本小姐/)
  assert.match(text, /好呀好呀/)
  assert.match(text, /\[示例\]/)
  assert.match(text, /本小姐在呢/)
})

test('坏 JSON（带 BOM）也能读', async () => {
  const fs2 = await import('node:fs/promises')
  const os = await import('node:os')
  const path = await import('node:path')
  const { readJson } = await import('../src/adapters/file-store.js')
  const dir = await fs2.mkdtemp(path.join(os.tmpdir(), 'companion-bom-'))
  const file = path.join(dir, 'x.json')
  await fs2.writeFile(file, '\uFEFF{"a":1}', 'utf8')
  const value = await readJson(file)
  assert.equal(value.a, 1)
  await fs2.rm(dir, { recursive: true, force: true })
})
