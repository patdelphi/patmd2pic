// 浏览器图片导入需拒绝无效类型并报告读取失败。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { imageFileToMarkdown } from '../src/features/editor/imageImport.ts'

function readerWith(result, fail = false) {
  return {
    result: null,
    readAsDataURL() {
      queueMicrotask(() => {
        this.result = result
        if (fail) this.onerror?.()
        else this.onload?.()
      })
    },
  }
}

test('图片读取成功后生成可保存的 Markdown', async () => {
  const result = await imageFileToMarkdown({ type: 'image/png' }, () => readerWith('data:image/png;base64,YWJj'))
  assert.equal(result, '![图片](data:image/png;base64,YWJj)')
})

test('非图片、无效读取结果和读取失败均明确拒绝', async () => {
  await assert.rejects(imageFileToMarkdown({ type: 'text/plain' }, () => readerWith('')), /图片/)
  await assert.rejects(imageFileToMarkdown({ type: 'image/png' }, () => readerWith('invalid')), /图片/)
  await assert.rejects(imageFileToMarkdown({ type: 'image/png' }, () => readerWith(null, true)), /读取/)
})
