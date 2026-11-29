// 云端草稿读取失败或数据不完整时不能进入可写状态。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readCloudWorkspace, parseWorkspacePayload } from '../src/state/readCloudWorkspace.ts'

const response = (ok, value) => ({ ok, status: ok ? 200 : 503, json: async () => value })

test('正常工作区可读取', async () => {
  const workspace = { updatedAt: '2026-11-27T00:00:00.000Z', editorState: { markdown: '云端' }, aiTemplates: [] }
  assert.deepEqual(await readCloudWorkspace(response(true, { workspace })), workspace)
})

test('HTTP 错误、缺字段和无效时间不能当作成功读取', async () => {
  await assert.rejects(readCloudWorkspace(response(false, { workspace: null })), /读取/)
  await assert.rejects(readCloudWorkspace(response(true, { error: 'failed' })), /数据/)
  await assert.rejects(readCloudWorkspace(response(true, { workspace: null })), /数据/)
  await assert.rejects(readCloudWorkspace(response(true, { workspace: { updatedAt: 'invalid' } })), /数据/)
  await assert.rejects(readCloudWorkspace(response(true, { workspace: { updatedAt: '2026-11-27T00:00:00Z' } })), /数据/)
  await assert.rejects(readCloudWorkspace(response(true, { workspace: { updatedAt: '2026-11-27T00:00:00Z', editorState: 'bad' } })), /数据/)
  await assert.rejects(readCloudWorkspace(response(true, { workspace: { updatedAt: '2026-11-27T00:00:00Z', editorState: { markdown: '正文', logo: null } } })), /数据/)
})

test('冲突响应必须携带可验证的云端快照', () => {
  const workspace = { updatedAt: '2026-11-27T00:00:00.001Z', editorState: { markdown: '远端' }, aiTemplates: [] }
  assert.deepEqual(parseWorkspacePayload({ workspace }), workspace)
  assert.throws(() => parseWorkspacePayload({ error: 'conflict' }), /数据/)
})

test('同步内容过大时提供可操作的错误提示', async () => {
  await assert.rejects(readCloudWorkspace({ ok: false, status: 413 }), /草稿过大/)
})
