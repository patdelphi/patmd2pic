// 验证清理插件与 React Markdown 和 GFM 的真实渲染接口。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { rehypeSafeMarkdown } from '../src/features/preview/sanitizeMarkdownTree.ts'

const reactRoot = process.env.MD2CARD_TEST_REACT_ROOT
const gfmRoot = process.env.MD2CARD_TEST_GFM_ROOT
const dependency = async (name, root, entry) => import(root ? pathToFileURL(join(root, name, entry)).href : name)
let React, renderToStaticMarkup, Markdown, remarkGfm
try {
  React = (await dependency('react', reactRoot, 'index.js')).default
  ;({ renderToStaticMarkup } = reactRoot
    ? await dependency('react-dom', reactRoot, 'server.node.js')
    : await import('react-dom/server'))
  Markdown = (await dependency('react-markdown', reactRoot, 'index.js')).default
  remarkGfm = (await dependency('remark-gfm', gfmRoot, 'index.js')).default
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' || reactRoot || gfmRoot) throw error
}

test('React 渲染保留任务列表、编号、代码语言和脚注关联', { skip: React && Markdown && remarkGfm ? false : '项目渲染依赖尚未安装' }, () => {
  const markdown = '- [x] 已完成\n\n3. 三\n4. 四\n\n说明[^1]\n\n[^1]: 脚注\n\n```js\nconst x = 1\n```'
  const html = renderToStaticMarkup(React.createElement(Markdown, { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeSafeMarkdown] }, markdown))
  assert.match(html, /<input[^>]*type="checkbox"[^>]*disabled/)
  assert.match(html, /<ol start="3">/)
  assert.match(html, /class="language-js"/)
  assert.match(html, /aria-describedby="user-content-footnote-label"/)
  assert.match(html, /id="user-content-footnote-label"/)
  assert.match(html, /href="#user-content-fn-1"/)
})
