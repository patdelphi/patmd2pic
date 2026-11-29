// 兼容旧草稿并只接受布尔类型的全文高度设置。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeFullHeight } from '../src/state/fullHeightMode.ts'
test('旧草稿默认关闭，只有明确的 true 才启用全文高度', () => {
  assert.equal(normalizeFullHeight({}), false)
  assert.equal(normalizeFullHeight({ fullHeight: true }), true)
  assert.equal(normalizeFullHeight({ fullHeight: false }), false)
  assert.equal(normalizeFullHeight({ fullHeight: 'true' }), false)
})
