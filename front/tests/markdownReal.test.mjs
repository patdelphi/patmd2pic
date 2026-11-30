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

test('引用式链接可以分页，每页都能解析定义', options, async () => {
  const source = '[甲][target]\n\n[乙][target]\n\n[target]: https://example.com'
  const pages = await paginateDocument(source, marked.lexer, async text => (text.match(/\[甲\]|\[乙\]/g) ?? []).length <= 1, undefined, false, false)
  assert.equal(pages.length, 2);assert.ok(pages.every(page => !page.oversize))
  for(const page of pages) assert.equal(marked.parse(page.content).includes('href="https://example.com"'), true)
})

test('长高亮文字跨页时保留每页完整的高亮语法', options, async () => {
  const value='高亮内容'.repeat(25);const source=`==${value}==`
  const pages=await paginateDocument(source,marked.lexer,async text=>text.length<=40,undefined,false,false)
  assert.ok(pages.length>1);assert.ok(pages.every(page=>!page.oversize&&page.content.startsWith('==')&&page.content.endsWith('==')))
  assert.equal(pages.map(page=>page.content.slice(2,-2)).join(''),value)
})

test('超长粗体和高亮粗体跨页保持行内格式与文字', options, async () => {
  const value = '长文内容'.repeat(30)
  for (const [open, close] of [['**', '**'], ['==**', '**==']]) {
    const pages = await paginateDocument(`${open}${value}${close}`, marked.lexer, async text => text.length <= 45, undefined, false, false)
    assert.ok(pages.length > 1)
    assert.ok(pages.every(page => !page.oversize && page.content.startsWith(open) && page.content.endsWith(close)))
    assert.equal(pages.map(page => page.content.slice(open.length, -close.length)).join(''), value)
  }
})

test('超长普通链接跨页保留目标和全部文字', options, async () => {
  const value = '链接文字'.repeat(30), target = 'https://example.com/path'
  const pages = await paginateDocument(`[${value}](${target})`, marked.lexer, async text => text.length <= 65, undefined, false, false)
  assert.ok(pages.length > 1)
  assert.ok(pages.every(page => !page.oversize && page.content.startsWith('[') && page.content.endsWith(`](${target})`)))
  assert.equal(pages.map(page => page.content.slice(1, -target.length - 3)).join(''), value)
})

test('旧式回车换行文档可以按实际解析器分页', options, async () => {
  const source = '第一段\r\r第二段\r\r===\r\r尾页'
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

test('长表格按数据行拆页，续页重复表头并保持全部单元格', async () => {
  const source = '| 名称 | 说明 |\n| :--- | ---: |\n| 甲 | **粗体**和\\|符号 |\n| 乙 | [链接](https://example.com) |\n| 丙 | 最后一行 |'
  const pages = await paginateDocument(source, marked.lexer, async content => {
    const table = marked.lexer(content).find(token => token.type === 'table')
    return (table?.rows.length ?? 0) <= 1
  }, undefined, false, false)
  assert.equal(pages.length, 3)
  assert.ok(pages.every(page => !page.oversize))
  const tables = pages.map(page => marked.lexer(page.content).find(token => token.type === 'table'))
  assert.ok(tables.every(table => table && table.header[0].text === '名称' && table.align[1] === 'right'))
  assert.deepEqual(tables.flatMap(table => table.rows.map(row => row[0].text)), ['甲','乙','丙'])
  assert.match(pages[0].content, /\\\|符号/)
})

test('单行超大表格保留原文和超出提示', async () => {
  const source = '| 名称 | 说明 |\n| --- | --- |\n| 甲 | 过长内容 |'
  const pages = await paginateDocument(source, marked.lexer, async () => false, undefined, false, false)
  assert.equal(pages.length, 1); assert.equal(pages[0].content, source); assert.equal(pages[0].oversize, true)
})

test('单个表格行超高时拆分长文本，保留各列文本与格式', async () => {
  const textA = '甲内容'.repeat(25), textB = '乙内容'.repeat(25)
  const source = `| 项目 | 说明 | 补充 |\n| --- | --- | --- |\n| **名称** | ${textA} | ${textB} |`
  const pages = await paginateDocument(source, marked.lexer, async content => {
    const table=marked.lexer(content).find(token=>token.type==='table')
    return table.rows.every(row=>row.every(cell=>cell.text.length<=50))
  }, undefined, false, false)
  assert.ok(pages.length>1);assert.ok(pages.every(page=>!page.oversize))
  const rows=pages.flatMap(page=>marked.lexer(page.content).find(token=>token.type==='table').rows)
  assert.equal(rows.map(row=>row[0].text).join(''),'**名称**')
  assert.equal(rows.map(row=>row[1].text).join(''),textA)
  assert.equal(rows.map(row=>row[2].text).join(''),textB)
})

test('拆分跨页表格时不破坏转义竖线、链接或代码', async () => {
 const content='安全文本'.repeat(30)
 const source=`| 名称 | 说明 |\n| --- | --- |\n| [甲\\|乙](https://example.com) | \`代码\\|值\` ${content} |`
 const pages=await paginateDocument(source,marked.lexer,async value=>{const t=marked.lexer(value).find(x=>x.type==='table');return t.rows[0][1].text.length<95},undefined,false,false)
 assert.ok(pages.length>1);assert.ok(pages.every(page=>!page.oversize));assert.match(pages[0].content,/\[甲\\\|乙\]/);assert.match(pages[0].content,/`代码\\\|值`/)
 const cells=pages.flatMap(page=>marked.lexer(page.content).find(x=>x.type==='table').rows).map(row=>row[1].text).join('')
 assert.equal(cells.replace('`代码|值` ',''),content)
})

test('单个超长列表项按文字边界续页并保留加粗', async () => {
 const first='甲内容'.repeat(35),last='乙内容'.repeat(35),source=`- ${first} **重点** ${last}`
 const pages=await paginateDocument(source,marked.lexer,async value=>value.length<=150,undefined,false,false)
 assert.ok(pages.length>1);assert.ok(pages.every(page=>!page.oversize))
 const joined=pages.map(page=>marked.lexer(page.content)[0].items[0].text).join('')
 assert.equal(joined.replace(/\s/g,''),`${first}**重点**${last}`)
})

test('跨页拆分表格行时，按列读取的文字顺序不变', async () => {
 const a='甲'.repeat(120), b='乙'.repeat(120), source=`| 第一列 | 第二列 | 第三列 |\n| --- | --- | --- |\n| 名称 | ${a} | ${b} |`
 const pages=await paginateDocument(source,marked.lexer,async value=>marked.lexer(value)[0].rows[0].map(cell=>cell.text).join('').length<130,undefined,false,false)
 const actual=pages.flatMap(page=>marked.lexer(page.content)[0].rows).flatMap(row=>row.map(cell=>cell.text)).join('')
 assert.equal(actual,`名称${a}${b}`)
})

test('同一列表项的续段可合并到当前页，避免生成只有一行的卡片', async () => {
 const text='甲'.repeat(100), source=`前文\n\n- ${text}`
 const pages=await paginateDocument(source,marked.lexer,async value=>value.length<=35,undefined,false,false)
 assert.equal(pages.map(page=>page.content.replace(/^- /gm,'').replace(/\s/g,'')).join(''),`前文${text}`)
 assert.ok(pages.slice(0,-1).every(page=>page.content.replace(/\s/g,'').length>=20),JSON.stringify(pages.map(page=>page.content.length)))
})
