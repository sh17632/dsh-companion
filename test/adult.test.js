import test from 'node:test'
import assert from 'node:assert/strict'

import { resolveConfig } from '../src/core/config.js'
import { compose } from '../src/core/compose.js'
import { createInitialState } from '../src/core/emotion.js'

const NOW = Date.parse('2026-12-06T04:00:00+08:00')

test('成人向：关闭时不注入', () => {
  const config = resolveConfig({ character: { id: 'x' } })
  const text = compose({ state: createInitialState(config, NOW), memories: [], config, nowMs: NOW }).text
  assert.doesNotMatch(text, /\[本会话\]/)
})

test('成人向：开启时注入边界与许可', () => {
  const config = resolveConfig({ character: { id: 'x' }, adult: { enabled: true } })
  const text = compose({ state: createInitialState(config, NOW), memories: [], config, nowMs: NOW }).text
  assert.match(text, /\[本会话\]/)
  assert.match(text, /成年人之间/)
  assert.match(text, /未成年人/)
})
