// 仅替换 Markdown 图片节点，代码中的相同文本保持不变。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findLocalImageSpans, matchDirectoryImage } from '../src/features/editor/relativeImages.ts'

test('识别相对图片，不处理代码或网络图片', () => {
  const source = '![甲](img/a.png)\n\n`![甲](img/a.png)`\n\n![外部](https://example.com/a.png)'
  const spans = findLocalImageSpans(source)
  assert.equal(spans.length, 1)
  assert.equal(source.slice(spans[0].start, spans[0].end), '![甲](img/a.png)')
})

test('按目录相对路径精确匹配，缺失和歧义不猜测', () => {
  const files = [{ webkitRelativePath: '文章/img/a.png' }, { webkitRelativePath: '文章/other/a.png' }]
  assert.equal(matchDirectoryImage('img/a.png', files), files[0])
  assert.equal(matchDirectoryImage('a.png', files), null)
  assert.equal(matchDirectoryImage('../img/a.png', files), null)
})

test('正文嵌套格式中的图片位置正确，代码围栏不修改', () => {
  const source = '**![嵌套](img/a.png)**\n\n```md\n![嵌套](img/a.png)\n```'
  const spans = findLocalImageSpans(source)
  assert.equal(spans.length, 1)
  assert.equal(source.slice(spans[0].start, spans[0].end), '![嵌套](img/a.png)')
})

test('Windows 换行文档中的图片位置正确', () => {
  const source = '# 标题\r\n\r\n![图](img/a.png)\r\n'
  const spans = findLocalImageSpans(source)
  assert.equal(spans.length, 1)
  assert.equal(source.slice(spans[0].start, spans[0].end), '![图](img/a.png)')
})
