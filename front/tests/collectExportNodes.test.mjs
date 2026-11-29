// 导出前核对全部卡片引用，防止跳页或导出旧页。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collectExportNodes } from '../src/export/collectExportNodes.ts'

test('引用完整且顺序一致时允许导出', () => {
  const first = {}, second = {}
  assert.deepEqual(collectExportNodes([first, second, null], 2), [first, second])
})

test('缺页、空内容或残留旧页时停止导出', () => {
  assert.throws(() => collectExportNodes([], 0), /卡片/)
  assert.throws(() => collectExportNodes([{}, null], 2), /分页/)
  const sparse = [1, 2, 3]
  delete sparse[1]
  assert.throws(() => collectExportNodes(sparse, 3), /分页/)
  assert.throws(() => collectExportNodes([{}, {}], 1), /分页/)
})
