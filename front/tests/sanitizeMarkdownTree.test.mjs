// 不可信 Markdown HTML 不能生成脚本、事件处理器或危险 URL。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizeMarkdownTree } from '../src/features/preview/sanitizeMarkdownTree.ts'

const el = (tagName, properties = {}, children = []) => ({ type: 'element', tagName, properties, children })

test('移除可执行节点及事件、样式和危险地址', () => {
  const tree = { type: 'root', children: [
    el('script', {}, [{ type: 'text', value: 'alert(1)' }]),
    el('iframe', { src: 'https://bad.example' }),
    el('img', { src: 'javascript:alert(1)', onError: 'alert(1)', style: 'position:fixed', alt: '图' }),
    el('a', { href: 'java\nscript:alert(1)', onClick: 'alert(1)' }, [{ type: 'text', value: '链接' }]),
  ] }
  sanitizeMarkdownTree(tree)
  assert.deepEqual(tree.children.map((node) => node.tagName), ['img', 'a'])
  assert.deepEqual(tree.children[0].properties, { alt: '图' })
  assert.deepEqual(tree.children[1].properties, {})
})

test('常用格式、图片和不可编辑任务框保留', () => {
  const tree = { type: 'root', children: [
    el('mark', {}, [{ type: 'text', value: '重点' }]),
    el('u', {}, [{ type: 'text', value: '下划线' }]),
    el('img', { src: 'data:image/png;base64,AA==', alt: '图' }),
    el('input', { type: 'checkbox', checked: true, disabled: false }),
    el('input', { type: 'text', value: 'bad' }),
    el('code', { className: ['language-js', 'dark'] }, [{ type: 'text', value: 'x' }]),
  ] }
  sanitizeMarkdownTree(tree)
  assert.deepEqual(tree.children.map((node) => node.tagName), ['mark', 'u', 'img', 'input', 'code'])
  assert.deepEqual(tree.children[3].properties, { type: 'checkbox', checked: true, disabled: true })
  assert.deepEqual(tree.children[4].properties.className, ['language-js'])
})

test('保留脚注锚点但隔离用户 ID，阻止 DOM 命名冲突', () => {
  const tree = { type: 'root', children: [el('h2', { id: 'location' }), el('a', { href: '#location' }), el('sup', { id: 'user-content-fnref-1' })] }
  sanitizeMarkdownTree(tree)
  assert.equal(tree.children[0].properties.id, 'user-content-location')
  assert.equal(tree.children[1].properties.href, '#user-content-location')
  assert.equal(tree.children[2].properties.id, 'user-content-fnref-1')
})

test('真实 GFM 脚注的描述关联和返回链接保留', () => {
  const tree = { type: 'root', children: [
    el('a', { href: '#user-content-fn-1', ariaDescribedBy: ['footnote-label'], dataFootnoteRef: true }),
    el('h2', { id: 'footnote-label', className: ['sr-only'] }),
    el('a', { href: '#user-content-fnref-1', className: ['data-footnote-backref'], dataFootnoteBackref: '' }),
  ] }
  sanitizeMarkdownTree(tree)
  assert.deepEqual(tree.children[0].properties.ariaDescribedBy, ['user-content-footnote-label'])
  assert.equal(tree.children[1].properties.id, 'user-content-footnote-label')
  assert.deepEqual(tree.children[2].properties.className, ['data-footnote-backref'])
})

test('保留有效图片尺寸和表格合并信息，拒绝越界或非数字值', () => {
  const tree = { type: 'root', children: [
    el('img', { src: '/a.png', width: 320, height: 180 }),
    el('img', { src: '/b.png', width: -1, height: 999999 }),
    el('td', { colSpan: 2, rowSpan: 3 }),
    el('td', { colSpan: 'javascript:bad', rowSpan: -1 }),
  ] }
  sanitizeMarkdownTree(tree)
  assert.deepEqual(tree.children[0].properties, { src: '/a.png', width: 320, height: 180 })
  assert.deepEqual(tree.children[1].properties, { src: '/b.png' })
  assert.deepEqual(tree.children[2].properties, { colSpan: 2, rowSpan: 3 })
  assert.deepEqual(tree.children[3].properties, {})
})

test('允许普通相对链接和图片，同时拒绝危险协议', () => {
  const tree = { type: 'root', children: [el('a', { href: 'notes.md' }), el('img', { src: 'images/a.png' }), el('a', { href: 'javascript:alert(1)' })] }
  sanitizeMarkdownTree(tree)
  assert.equal(tree.children[0].properties.href, 'notes.md')
  assert.equal(tree.children[1].properties.src, 'images/a.png')
  assert.equal(tree.children[2].properties.href, undefined)
})
