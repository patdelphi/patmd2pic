// 分页编排：手动分页、实际测量和长段落拆分共同工作。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paginateDocument } from '../src/features/preview/paginateDocument.ts'

const lex = (s) => [{ type: 'paragraph', raw: s, tokens: [{ type: 'text', raw: s, text: s }] }]
const fits = async (text) => [...text].length <= 4

test('手动分页范围内进行自动分页并保留正文', async () => {
  const pages = await paginateDocument('甲乙丙丁戊己\n\n===\n\n庚辛', lex, fits)
  assert.equal(pages.map((p) => p.content).join(''), '甲乙丙丁戊己庚辛')
  assert.equal(pages.at(-1).content, '庚辛')
  assert.ok(pages.every((p) => !p.oversize))
})

test('解析器返回不完整源文时停止而不是丢字', async () => {
  await assert.rejects(paginateDocument('正文', () => [], fits), /解析/)
})

test('引用定义与使用位置保持在同一页，超高时提示', async () => {
  const source = '[目标][ref]\n\n[ref]: https://example.com'
  const tokens = [
    { type: 'paragraph', raw: '[目标][ref]\n\n' },
    { type: 'def', raw: '[ref]: https://example.com' },
  ]
  assert.deepEqual(await paginateDocument(source, () => tokens, async () => false), [
    { content: source + '\n', oversize: true },
  ])
})

test('标题分页从二级标题开始新页，保留三级标题和手动分页', async () => {
  const source = '引言\n\n## 第一章\n内容\n### 小节\n内容\n\n## 第二章\n正文\n\n===\n\n尾页'
  const lexHeadings = (section) => section === '尾页' ? [{ type: 'paragraph', raw: section }] : [
    { type: 'paragraph', raw: '引言\n\n' },
    { type: 'heading', depth: 2, raw: '## 第一章\n' },
    { type: 'paragraph', raw: '内容\n' },
    { type: 'heading', depth: 3, raw: '### 小节\n' },
    { type: 'paragraph', raw: '内容\n\n' },
    { type: 'heading', depth: 2, raw: '## 第二章\n' },
    { type: 'paragraph', raw: '正文' },
  ]
  const pages = await paginateDocument(source, lexHeadings, async () => true, undefined, true)
  assert.deepEqual(pages.map((page) => page.content), ['引言\n\n', '## 第一章\n内容\n### 小节\n内容\n\n', '## 第二章\n正文', '尾页'])
})

test('关闭手动分页时自动分页保留分隔线原文', async () => {
  const source = '甲\n===\n乙'
  const pages = await paginateDocument(source, lex, async () => true, undefined, false, false)
  assert.deepEqual(pages.map((page) => page.content), [source])
})
