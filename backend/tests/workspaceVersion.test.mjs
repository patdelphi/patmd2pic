// 同一云端版本被多个设备编辑时，旧版本不得覆盖较新的草稿。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prepareWorkspaceUpdate } from '../src/workspaceVersion.js'

test('相同版本可写入，旧版本产生冲突且保留原数据', () => {
  const current = { userId: 'u', updatedAt: '2026-11-27T00:00:00.000Z', editorState: { markdown: '原文' } }
  const first = prepareWorkspaceUpdate(current, { editorState: { markdown: '设备一' } }, current.updatedAt, Date.parse(current.updatedAt))
  assert.equal(first.conflict, false)
  assert.equal(first.workspace.editorState.markdown, '设备一')
  const second = prepareWorkspaceUpdate(first.workspace, { editorState: { markdown: '设备二' } }, current.updatedAt, Date.parse(current.updatedAt))
  assert.equal(second.conflict, true)
  assert.equal(second.workspace.editorState.markdown, '设备一')
  assert.equal(current.editorState.markdown, '原文')
})

test('同毫秒更新仍生成不同版本，不能覆盖用户标识', () => {
  const current = { userId: 'u', updatedAt: '2026-11-27T00:00:00.000Z' }
  const result = prepareWorkspaceUpdate(current, { userId: 'other', updatedAt: 'fake' }, current.updatedAt, Date.parse(current.updatedAt))
  assert.equal(result.workspace.userId, 'u')
  assert.equal(result.workspace.updatedAt, '2026-11-27T00:00:00.001Z')
})
