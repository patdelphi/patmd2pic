// Markdown 文件使用 UTF-8 BOM 和 Windows 换行，保留正文。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markdownFileText } from '../src/export/markdownFileText.ts'

test('统一换行并避免重复 BOM', () => {
  assert.equal(markdownFileText('第一行\n第二行\r第三行\r\n第四行'), '\ufeff第一行\r\n第二行\r\n第三行\r\n第四行')
  assert.equal(markdownFileText('\ufeff标题'), '\ufeff标题')
})
