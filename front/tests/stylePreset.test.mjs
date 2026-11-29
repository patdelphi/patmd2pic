// 样式预设不得包含正文和当前页索引。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStylePreset } from '../src/state/stylePreset.ts'
test('仅保存显示设置，不保存正文', () => {
  const preset = createStylePreset({ markdown: '私有正文', cardThemeId: 'xhs-pro', activeCardIndex: 5, fontScale: 2 })
  assert.equal(preset.cardThemeId, 'xhs-pro')
  assert.equal(preset.fontScale, 2)
  assert.equal('markdown' in preset, false)
  assert.equal('activeCardIndex' in preset, false)
})
