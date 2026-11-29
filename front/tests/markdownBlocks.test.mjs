// Markdown 解析块转换为分页块时必须保留源文。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { marked } from 'marked'
import { blocksFromTokens, splitMarkdownBlock } from '../src/features/preview/markdownBlocks.ts'

test('保留块顺序、空白和标题类型', () => {
  const tokens = [
    { type: 'heading', depth: 2, raw: '## 标题\n' },
    { type: 'paragraph', raw: '正文\n', tokens: [{ type: 'text', raw: '正文', text: '正文' }] },
    { type: 'space', raw: '\n' },
    { type: 'code', raw: '```\nx\n```\n' },
  ]
  const blocks = blocksFromTokens(tokens)
  assert.equal(blocks.map((b) => b.raw).join(''), tokens.map((t) => t.raw).join(''))
  assert.equal(blocks[0].headingDepth, 2)
  assert.equal(blocks[1].splittable, true)
  assert.equal(blocks[3].splittable, false)
})

test('纯文本按字符边界拆分，行内标记保持完整', () => {
  const [plain, marked] = blocksFromTokens([
    { type: 'paragraph', raw: '你好世界', tokens: [{ type: 'text', raw: '你好世界', text: '你好世界' }] },
    { type: 'paragraph', raw: '**重点**', tokens: [{ type: 'strong', raw: '**重点**' }] },
  ])
  const pieces = splitMarkdownBlock(plain)
  assert.equal(pieces.map((b) => b.raw).join(''), plain.raw)
  assert.equal(splitMarkdownBlock(marked), null)
})

test('长围栏代码可按行分页并保留代码顺序', () => {
  const raw = '```js\nconst a = 1\nconst b = 2\nconst c = 3\n```\n'
  const [block] = blocksFromTokens([{ type: 'code', raw }])
  const parts = splitMarkdownBlock(block)
  assert.ok(parts)
  assert.deepEqual(parts.map((p) => p.raw), [
    '```js\nconst a = 1\n```\n',
    '```js\nconst b = 2\nconst c = 3\n```\n',
  ])
})

test('图表和未闭合的代码围栏保持完整', () => {
  for (const raw of ['```mermaid\na\nb\n```', '```echarts\na\nb\n```', '```js\na\nb']) {
    const [block] = blocksFromTokens([{ type: 'code', raw }])
    assert.equal(splitMarkdownBlock(block), null)
  }
})

test('列表按顶层条目拆分，嵌套列表和复选框保持完整', () => {
  const items = ['- 甲\n', '- [x] 乙\n  - 嵌套\n', '- 丙']
  const [block] = blocksFromTokens([{ type: 'list', raw: items.join(''), ordered: false, items: items.map((raw) => ({ raw })) }])
  const parts = splitMarkdownBlock(block)
  assert.ok(parts)
  assert.equal(parts.map((part) => part.raw).join(''), items.join(''))
  assert.match(parts[1].raw, /\[x\] 乙\n  - 嵌套/)
})

test('有序列表续页沿用实际序号', () => {
  const items = ['3. 甲\n', '1. 乙\n', '1. 丙']
  const [block] = blocksFromTokens([{ type: 'list', raw: items.join(''), ordered: true, start: 3, items: items.map((raw) => ({ raw })) }])
  const parts = splitMarkdownBlock(block)
  assert.ok(parts)
  assert.equal(parts[0].raw, '3. 甲\n')
  assert.equal(parts[1].raw, '4. 乙\n1. 丙')
})

test('拆分纯文本不能让续页变成有序列表或缩进代码', () => {
  for (const raw of ['abcdef1. item', 'abcd    code']) {
    const [block] = blocksFromTokens([{ type: 'paragraph', raw, tokens: [{ type: 'text', raw, text: raw }] }])
    const parts = splitMarkdownBlock(block)
    if (parts) {
      assert.equal(parts.map((part) => part.raw).join(''), raw)
      assert.doesNotMatch(parts[1].raw, /^(?: {4}| {0,3}\d{1,9}[.)]\s)/)
    }
  }
})

test('格式化段落只在完整行内语法之间拆分', () => {
  const inline = [{ type: 'text', raw: '开头 ' }, { type: 'strong', raw: '**重点**' }, { type: 'text', raw: ' 结尾' }]
  const raw = inline.map((token) => token.raw).join('')
  const [block] = blocksFromTokens([{ type: 'paragraph', raw, tokens: inline }])
  const parts = splitMarkdownBlock(block)
  assert.ok(parts)
  assert.deepEqual(parts.map((part) => part.raw), ['开头 ', '**重点** 结尾'])
  assert.equal(parts.map((part) => part.raw).join(''), raw)
})

test('行内拆分不能产生列表或缩进代码', () => {
  const inline = [{ type: 'strong', raw: '**标题**' }, { type: 'text', raw: '    代码' }]
  const raw = inline.map((token) => token.raw).join('')
  const [block] = blocksFromTokens([{ type: 'paragraph', raw, tokens: inline }])
  assert.equal(splitMarkdownBlock(block), null)
})

test('格式化段落拆到单个长文本后仍可继续拆分', () => {
  const text = '很长的前置文字'.repeat(10) + ' '
  const inline = [{ type: 'text', raw: text, text }, { type: 'strong', raw: '**重点**' }]
  const raw = inline.map((item) => item.raw).join('')
  const [block] = blocksFromTokens([{ type: 'paragraph', raw, tokens: inline }])
  const [first, second] = splitMarkdownBlock(block)
  assert.equal(first.raw + second.raw, raw)
  const pieces = splitMarkdownBlock(first)
  assert.ok(pieces)
  assert.equal(pieces.map((part) => part.raw).join(''), text)
})

test('包含公式的段落不可在公式中间拆开', () => {
  const raw = '公式 $x+y$ 与后续文字'
  const [block] = blocksFromTokens([{ type: 'paragraph', raw, tokens: [{ type: 'text', raw, text: raw }] }])
  assert.equal(splitMarkdownBlock(block), null)
})

test('同一列表项的分段可以合并且不会复制列表标记', async () => {
 const {mergeMarkdownContinuation}=await import('../src/features/preview/markdownBlocks.ts')
 const raw='- '+ '甲'.repeat(100), block=blocksFromTokens(marked.lexer(raw))[0]
 const [left,right]=splitMarkdownBlock(block)
 const [middle]=splitMarkdownBlock(right)
 const merged=mergeMarkdownContinuation(left,middle)
 assert.ok(merged);assert.equal(merged.raw.replace(/\n/g,''),'- '+ '甲'.repeat(75))
})
