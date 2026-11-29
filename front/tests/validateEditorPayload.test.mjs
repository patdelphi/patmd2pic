// 旧草稿可缺字段，但已存在的字段必须是可安全读取的类型。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isValidEditorPayload } from '../src/state/validateEditorPayload.ts'

test('兼容缺少新字段和部分嵌套设置的旧草稿', () => {
  assert.equal(isValidEditorPayload({ markdown: '旧稿' }), true)
  assert.equal(isValidEditorPayload({ markdown: '旧稿', logo: { size: 40 }, watermark: { enabled: false } }), true)
})

test('拒绝会导致编辑器崩溃的错误字段', () => {
  for (const item of [null, [], { markdown: 42 }, { logo: null }, { logo: { size: 'large' } }, { watermark: null }, { watermark: { text: 4 } }, { cardWidth: -1 }]) {
    assert.equal(isValidEditorPayload(item), false)
  }
})
