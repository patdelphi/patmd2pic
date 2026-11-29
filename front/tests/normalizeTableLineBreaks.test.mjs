// 验证跨空行的表格单元格换行兼容处理及代码块边界。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { marked } from 'marked'
import { normalizeTableLineBreaks } from '../src/features/preview/normalizeTableLineBreaks.ts'

test('合并表格单元格内被空行拆开的 br 行', () => {
  const source = '| 标的 | 判断 |\n| --- | --- |\n| **甲**<br>\n\n<br>*说明* | 内容 |\n| **乙**<br>\n\n<br>*说明二* | 内容二 |\n\n后文'
  const result = normalizeTableLineBreaks(source)
  const table = marked.lexer(result).find(token => token.type === 'table')
  assert.equal(table?.rows.length, 2)
  assert.match(table.rows[0][0].text, /甲.*<br><br>.*说明/)
  assert.match(result, /后文$/)
})

test('保持代码块与普通段落中的原始换行', () => {
  const source = '```md\n| 甲 | 乙 |\n| --- | --- |\n| 甲<br>\n\n<br>乙 | 丙 |\n```\n\n普通<br>\n\n<br>段落'
  assert.equal(normalizeTableLineBreaks(source), source)
})

test('Windows 换行不会把合并后的表格重新拆成两行', () => {
  const source = '| 标的 | 判断 |\r\n| --- | --- |\r\n| **甲**<br>\r\n\r\n<br>*说明* | 内容 |\r\n'
  const table = marked.lexer(normalizeTableLineBreaks(source)).find(token => token.type === 'table')
  assert.equal(table?.rows.length, 1)
  assert.match(table.rows[0][0].text, /甲.*<br><br>.*说明/)
})

test('表格中的美元单价保留为文本，公式仍可解析', () => {
  const source = '| 项目 | 价格 |\n| --- | --- |\n| 算力 | **$/kWh**、$1-2/kWh、$5.50/kWh 和 $x^2$ |\n'
  const result = normalizeTableLineBreaks(source)
  assert.match(result, /\\\$\/kWh/)
  assert.match(result, /\\\$1-2\/kWh/)
  assert.match(result, /\$x\^2\$/)
})

test('无前导竖线的表格支持单元格内跨空行的 br 标签', () => {
  const source = '标的 | 判断\n--- | ---\n**甲**<br>\n\n<br>说明 | 内容\n'
  const table = marked.lexer(normalizeTableLineBreaks(source)).find(token => token.type === 'table')
  assert.equal(table?.rows.length, 1)
  assert.match(table.rows[0][0].text, /甲.*<br><br>.*说明/)
})

test('表格中合法的行内数学公式不被价格兼容处理改变', () => {
  const source = '| 项目 | 公式 |\n| --- | --- |\n| 速率 | $5/km$ |\n'
  assert.equal(normalizeTableLineBreaks(source), source)
})

test('带空格和运算符的数学公式不被修改', () => {
  const source = '| 项目 | 公式 |\n| --- | --- |\n| 速率 | $5/km + 2$ |\n'
  assert.equal(normalizeTableLineBreaks(source), source)
})
