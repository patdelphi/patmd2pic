// 恢复旧草稿或无效数据时，页眉页脚保持安全默认值。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCardMetadata } from '../src/state/cardMetadata.ts'

test('旧草稿和非字符串字段使用空文本', () => {
  assert.deepEqual(normalizeCardMetadata({}), { headerText: '', footerText: '' })
  assert.deepEqual(normalizeCardMetadata({ headerText: 123, footerText: null }), { headerText: '', footerText: '' })
})

test('有效文本保留，超长文本限制长度', () => {
  assert.deepEqual(normalizeCardMetadata({ headerText: '作者', footerText: '末尾' }), { headerText: '作者', footerText: '末尾' })
  assert.equal(normalizeCardMetadata({ headerText: '字'.repeat(121) }).headerText.length, 120)
})
