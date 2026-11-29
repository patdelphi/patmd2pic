// 导出必须在任一页面失败时停止，不能保存缺页文件。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { captureCardPages } from '../src/export/captureCardPages.ts'

test('依次捕获每一页', async () => {
  const seen = []
  const pages = await captureCardPages(['a', 'b'], async (value) => { seen.push(value); return value.toUpperCase() })
  assert.deepEqual(seen, ['a', 'b'])
  assert.deepEqual(pages, ['A', 'B'])
})

test('空结果和异常标明失败页，且不继续捕获', async () => {
  const seen = []
  await assert.rejects(captureCardPages(['a', 'b', 'c'], async (value) => {
    seen.push(value)
    return value === 'b' ? null : value
  }), /第 2 张/)
  assert.deepEqual(seen, ['a', 'b'])
  await assert.rejects(captureCardPages(['a'], async () => { throw Error('bad') }), /第 1 张/)
})

test('导出失败时同时提示页码和图片跨域原因', async () => {
  await assert.rejects(
    captureCardPages(['a', 'b'], async (value) => {
      if (value === 'b') throw new Error('图片无法读取或受跨域限制，请更换图片后重试')
      return value
    }),
    /第 2 张.*图片无法读取或受跨域限制/,
  )
})
