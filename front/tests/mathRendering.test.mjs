// 验证应用的实际插件顺序：公式与不可信原始 HTML 清理共同工作。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import { markdownRemarkPlugins, markdownRehypePlugins } from '../src/features/preview/markdownPlugins.ts'

function render(source) {
  return renderToStaticMarkup(React.createElement(Markdown, {
    remarkPlugins: markdownRemarkPlugins,
    rehypePlugins: markdownRehypePlugins,
  }, source))
}

test('行内与块公式都渲染，脚本被清除', () => {
  const html = render('行内 $x^2$\n\n$$\ny=2\n$$\n\n<script>alert(1)</script>')
  assert.match(html, /class="katex"/)
  assert.match(html, /class="katex-display"/)
  assert.doesNotMatch(html, /<script|alert\(1\)/)
})

test('非法公式保留可识别的错误内容', () => {
  const html = render('$\\frac{1$')
  assert.match(html, /katex-error/)
  assert.match(html, /frac/)
})

test('公式不能生成脚本链接或不受信任的 HTML', () => {
  const html = render('$\\href{javascript:alert(1)}{点我}$')
  assert.doesNotMatch(html, /<a\s|href="javascript:/i)
})

test('普通美元金额不会互相配对成公式，数学公式仍正常渲染', () => {
  const html = render('价格 $5 和 $10，公式 $5/km$、$x^2$。')
  assert.match(html, /价格 \$5 和 \$10/)
  assert.equal((html.match(/class="katex"/g) ?? []).length, 2)
})
