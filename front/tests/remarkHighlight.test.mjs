// 验证 == 高亮、行内格式与转义边界。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import ReactMarkdown from 'react-markdown'
import { renderToStaticMarkup } from 'react-dom/server'
import { remarkHighlight } from '../src/features/preview/remarkHighlight.ts'
const render=async text=>renderToStaticMarkup(React.createElement(ReactMarkdown,{remarkPlugins:[remarkHighlight]},text))
test('高亮保留加粗和行内代码，代码块内不处理',async()=>{
 const html=await render('==文字== 和 ==**加粗**与 `代码`==\n\n`==代码==`')
 assert.match(html,/<mark>文字<\/mark>/);assert.match(html,/<mark><strong>加粗<\/strong>与 <code>代码<\/code><\/mark>/);assert.match(html,/<code>==代码==<\/code>/)
})
test('转义和未配对的等号保持原样',async()=>{
 const html=await render('\\==不高亮== 和 ==高亮==，未配对 ==符号')
 assert.match(html,/==不高亮==/);assert.match(html,/<mark>高亮<\/mark>/);assert.match(html,/未配对 ==符号/)
})
