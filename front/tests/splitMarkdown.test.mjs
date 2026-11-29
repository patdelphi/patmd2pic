// 手动分页的行为回归测试。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { splitMarkdown, replacePageBreaks } from '../src/features/preview/splitMarkdown.ts'

test('空内容和普通分隔符', () => {
  assert.deepEqual(splitMarkdown(''), [])
  assert.deepEqual(splitMarkdown('第一张\n\n===\n\n第二张'), ['第一张', '第二张'])
  assert.deepEqual(splitMarkdown('标准标题\n===\n\n正文'), ['标准标题\n===\n\n正文'])
  assert.equal(replacePageBreaks('标准标题\n===\n\n正文'), '标准标题\n===\n\n正文')
})

test('代码围栏内的分隔符属于正文', () => {
  const source = '```js\n===\n```\n\n===\n\n结束'
  assert.deepEqual(splitMarkdown(source), ['```js\n===\n```', '结束'])
})

test('不同围栏、未闭合围栏及不匹配的结束符', () => {
  assert.deepEqual(splitMarkdown('~~~\n===\n~~~\n\n===\n\n后文'), ['~~~\n===\n~~~', '后文'])
  assert.deepEqual(splitMarkdown('````\n```\n===\n````\n\n===\n\n后文'), ['````\n```\n===\n````', '后文'])
  assert.deepEqual(splitMarkdown('```\n===\n未闭合'), ['```\n===\n未闭合'])
})

test('连续分隔符忽略空页，保留表格和特殊字符', () => {
  const table = '| 名称 | 值 |\n| --- | --- |\n| 中文 | <&> |'
  assert.deepEqual(splitMarkdown(`===\r\n\r\n${table}\r\n\r\n===\r\n\r\n===\r\n\r\n正文`), [table, '正文'])
})

test('多页验收文档保留代码围栏和所有章节', () => {
  const fixture = readFileSync(new URL('./fixtures/rich-document.md', import.meta.url), 'utf8')
  const pages = splitMarkdown(fixture)
  assert.equal(pages.length, 4)
  assert.match(pages[1], /```text\n===\n保留这一行\n```/)
  assert.match(pages[2], /长段落/)
  assert.match(pages[3], /```mermaid/)
})

test('文档导出只转换代码围栏外的分页符', () => {
  const source = '首段\r\n\r\n===  \r\n\r\n```text\r\n===\r\n```\r\n\r\n===\r\n\r\n尾段'
  assert.match(replacePageBreaks(source), /首段\n\n\n---\n\n\n```text\n===\n```/)
})

test('旧式回车换行的代码围栏与手动分页保持正确', () => {
  const source = '```txt\r===\r代码\r```\r\r===\r\r后续'
  assert.deepEqual(splitMarkdown(source), ['```txt\n===\n代码\n```', '后续'])
})

test('关闭手动分页时 A4 文档保留原文中的标题下划线', () => {
  const source = '一级标题\r\n===\r\n\r\n正文'
  assert.equal(replacePageBreaks(source, false), source)
})
