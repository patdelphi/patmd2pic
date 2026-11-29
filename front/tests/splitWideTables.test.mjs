// 验证宽表按列拆分，保留 Markdown 内容和原始文档。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { marked } from 'marked'
import { splitWideTables } from '../src/features/preview/splitWideTables.ts'

test('宽表按尺寸拆列，每组保留首列、对齐和转义字符', () => {
 const source='前言\n\n| 名称 | 甲 | 乙 | 丙 | 丁 | 戊 |\n| :--- | ---: | :---: | --- | --- | --- |\n| 一 | a\\|b | **粗体** | `代码` | [链接](https://example.com) | 末尾 |\n\n结尾'
 const output=splitWideTables(source,320);const tables=marked.lexer(output).filter(token=>token.type==='table')
 assert.equal(tables.length,3);assert.deepEqual(tables.map(t=>t.header.length),[3,3,2]);assert.ok(tables.every(t=>t.header[0].text==='名称'&&t.rows[0][0].text==='一'))
 assert.match(output,/a\\\|b/);assert.match(output,/\*\*粗体\*\*/);assert.match(output,/\[链接\]\(https:\/\/example\.com\)/);assert.ok(output.startsWith('前言'));assert.ok(output.endsWith('结尾'))
})

test('短表和代码块保持原样', () => {
 const source='```md\n| a | b | c | d | e |\n| --- | --- | --- | --- | --- |\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |'
 assert.equal(splitWideTables(source,320),source)
})

test('缺少单元格的合法 GFM 行按空单元格补齐', () => {
 const source='| 名称 | A | B | C | D |\n| --- | --- | --- | --- | --- |\n| 一 | 值 |'
 const tables=marked.lexer(splitWideTables(source,320)).filter(token=>token.type==='table')
 assert.equal(tables.length,2);assert.deepEqual(tables.map(table=>table.rows[0].map(cell=>cell.text)),[['一','值',''],['一','','']])
})
