// 验证本地模式不再连接账号或云同步，同时保留 AI 与网络图片能力。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8')

test('主应用和 AI 模板不再依赖账号、云同步或分享入口', async () => {
  const app = await source('App.tsx')
  const ai = await source('features/ai/AiGenerateDialog.tsx')
  assert.doesNotMatch(app, /AuthProvider|WorkspaceSyncProvider|UserMenu|handleShareConfirm/)
  assert.doesNotMatch(ai, /useWorkspaceSync|pushTemplates|cloudTemplates/)
  assert.match(ai, /loadTemplates\(\)/)
  assert.match(ai, /generateContent\(/)
})

test('编辑器不读取分享参数且保留本地草稿', async () => {
  const editor = await source('state/EditorContext.tsx')
  assert.doesNotMatch(editor, /decodeShareUrl|shareParam/)
  assert.match(editor, /loadSavedState\(\)/)
  assert.match(editor, /saveDraft\(/)
  assert.match(await source('export/ensureExportImagesReadable.ts'), /https:/)
})
