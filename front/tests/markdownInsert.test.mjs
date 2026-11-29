// 工具栏应操作当前完整行并保留用户选中的文字。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { insertLinesAround, insertMarkdownLink } from '../src/features/editor/markdownInsert.ts'
function view(doc, from, to = from) {
  const v = { state: EditorState.create({ doc, selection: { anchor: from, head: to } }), focus() {}, dispatch(spec) { this.state = this.state.update(spec).state } }
  return v
}
test('行中光标插入列表前缀时保留整行内容', () => {
  const v=view('这是一段正文', 3); insertLinesAround(v, '- ', '列表项')
  assert.equal(v.state.doc.toString(), '- 这是一段正文')
})
test('跨行部分选择操作整行，不处理落在下一行开头的空选区', () => {
  const v=view('第一行\n第二行\n第三行', 1, 8); insertLinesAround(v, '> ')
  assert.equal(v.state.doc.toString(), '> 第一行\n> 第二行\n第三行')
})
test('链接按钮保留选择的文字', () => {
  const v=view('选择文字', 0, 4); insertMarkdownLink(v)
  assert.equal(v.state.doc.toString(), '[选择文字](url)')
})
