// 封面与结束页插入后使用现有分页符，保留正文。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addCoverPage, addEndPage } from '../src/features/editor/coverPages.ts'
test('在正文两端插入独立页且不丢正文', () => {
  assert.equal(addCoverPage('正文', '标题', '说明'), '# 标题\n\n说明\n\n===\n\n正文')
  assert.equal(addEndPage('正文', '结束', ''), '正文\n\n===\n\n# 结束')
  assert.throws(() => addCoverPage('正文', '', ''))
})
