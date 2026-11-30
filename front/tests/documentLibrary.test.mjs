// 本地文档库操作保持当前草稿，失败时不切换。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialLibrary, switchDocument, duplicateDocument, addHistory, restoreHistory, deleteDocument, addAutomaticHistory } from '../src/state/documentLibrary.ts'

const a = { markdown: '文档甲' }
const b = { markdown: '文档乙' }
test('自动历史只在正文变化时新增快照', () => {
  const library = initialLibrary(a, 'a')
  const first = addAutomaticHistory(library, a, 100)
  assert.equal(first.documents[0].history.length, 1)
  assert.equal(addAutomaticHistory(first, a, 200), first)
  assert.equal(addAutomaticHistory(first, b, 300).documents[0].history[0].editor.markdown, '文档乙')
})
test('删除当前文档后切换到保留的文档，并禁止删除最后一份', () => {
  const original = initialLibrary(a, 'a')
  assert.throws(() => deleteDocument(original))
  const library = duplicateDocument(original, 'b', '副本')
  const result = deleteDocument(library)
  assert.equal(result.library.activeId, 'b')
  assert.deepEqual(result.library.documents.map(doc => doc.id), ['b'])
  assert.equal(result.editor.markdown, '文档甲')
})
test('切换时保存当前草稿并读取目标文档', () => {
  const library = initialLibrary(a, 'a')
  const duplicated = duplicateDocument(library, 'b', '副本')
  const switched = switchDocument(duplicated, 'b', b)
  assert.equal(switched.library.documents[0].editor.markdown, '文档乙')
  assert.equal(switched.editor.markdown, '文档甲')
  assert.throws(() => switchDocument(library, 'missing', b))
})

test('历史最多保留五份，恢复不会丢掉恢复前内容', () => {
  let library = initialLibrary(a, 'a')
  for (let n = 0; n < 7; n++) library = addHistory(library, { markdown: `版本${n}` }, n)
  assert.equal(library.documents[0].history.length, 5)
  const result = restoreHistory(library, 0, b, 10)
  assert.equal(result.editor.markdown, '版本6')
  assert.equal(result.library.documents[0].history[0].editor.markdown, '文档乙')
})
