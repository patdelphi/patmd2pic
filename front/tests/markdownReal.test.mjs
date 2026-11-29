// 用项目 Markdown 解析器验证真实词法结果与分页配合。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paginateDocument } from '../src/features/preview/paginateDocument.ts'

let marked
try {
  const moduleName = process.env.MD2CARD_MARKED_TEST_MODULE || 'marked'
  ;({ marked } = await import(moduleName))
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || process.env.MD2CARD_MARKED_TEST_MODULE) throw error
}
const options = { skip: marked ? false : 'marked 依赖尚未安装' }

test('真实有序列表在续页保持编号', options, async () => {
  const pages = await paginateDocument('3. 甲\n1. 乙\n1. 丙', marked.lexer, async (s) => s.split('\n').filter(Boolean).length <= 1)
  assert.deepEqual(pages.map((page) => marked.lexer(page.content)[0].start), [3, 4, 5])
  assert.ok(pages.every((page) => !page.oversize))
})

test('真实代码块拆页后保留语言和全部代码行', options, async () => {
  const source = '```js\nconst a = 1\nconst b = 2\nconst c = 3\nconst d = 4\n```'
  const pages = await paginateDocument(source, marked.lexer, async (s) => {
    const code = marked.lexer(s).filter((token) => token.type === 'code')
    return code.reduce((count, token) => count + token.text.split('\n').length, 0) <= 2
  })
  const codeTokens = pages.flatMap((page) => marked.lexer(page.content).filter((token) => token.type === 'code'))
  assert.ok(codeTokens.every((token) => token.type === 'code' && token.lang === 'js'))
  assert.equal(codeTokens.map((token) => token.text).join('\n'), 'const a = 1\nconst b = 2\nconst c = 3\nconst d = 4')
})

test('真实引用定义不会被拆散', options, async () => {
  const source = '[说明][target]\n\n[target]: https://example.com'
  const pages = await paginateDocument(source, marked.lexer, async () => false)
  assert.deepEqual(pages, [{ content: source, oversize: true }])
})

test('旧式回车换行文档可以按实际解析器分页', options, async () => {
  const source = '第一段\r\r第二段\r===\r尾页'
  const pages = await paginateDocument(source, marked.lexer, async () => true)
  assert.deepEqual(pages.map((page) => page.content), ['第一段\n\n第二段', '尾页'])
})

test('关闭手动分页时保留 Setext 一级标题', options, async () => {
  const source = '标题\n===\n\n正文'
  const pages = await paginateDocument(source, marked.lexer, async () => true, undefined, false, false)
  assert.equal(pages.length, 1)
  const tokens = marked.lexer(pages[0].content)
  assert.equal(tokens[0].type, 'heading')
  assert.equal(tokens[0].depth, 1)
  assert.equal(tokens[0].text, '标题')
})
