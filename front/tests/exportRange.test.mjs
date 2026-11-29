// 指定页范围的顺序、去重和错误处理。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseExportRange } from '../src/export/exportRange.ts'
test('支持页码及范围，按页面顺序去重', () => {
  assert.deepEqual(parseExportRange('3,1-2,2', 4), [0, 1, 2])
  assert.deepEqual(parseExportRange('', 2), [0, 1])
  for (const range of ['0', '3-1', '2-9', '1,,2', 'x']) assert.throws(() => parseExportRange(range, 4))
})
