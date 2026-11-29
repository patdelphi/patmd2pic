// 单卡样式仅应用于原始页码和完全一致的正文。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findCardOverride, setCardOverride } from '../src/features/preview/cardOverrides.ts'
test('页面内容变化或顺序变化后不误用旧样式', () => {
  const rows = setCardOverride([], 0, '正文', { theme: 'blueprint-grid' })
  assert.equal(findCardOverride(rows, 0, '正文').theme, 'blueprint-grid')
  assert.equal(findCardOverride(rows, 1, '正文'), null)
  assert.equal(findCardOverride(rows, 0, '新正文'), null)
  assert.throws(() => setCardOverride(rows, 0, 'x'.repeat(200001), {}))
})
