// 验证工作区备份包含当前草稿，并在写入失败时恢复旧值。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeWorkspace, decodeWorkspace, restoreWorkspace, recoverWorkspace, WORKSPACE_KEYS, RECOVERY_KEY } from '../src/state/workspaceBackup.ts'

function storage(initial = {}) {
  const data = new Map(Object.entries(initial)); let failKey = null
  return { data, failOnce(key) { failKey = key }, getItem: key => data.get(key) ?? null, setItem(key, value) { if (key === failKey) { failKey = null; throw new Error('quota') } data.set(key, value) }, removeItem(key) { data.delete(key) } }
}
test('备份最新编辑内容及文档、历史、预设和文案，不包含密钥', () => {
  const db = storage({ md2card_document_library_v1: JSON.stringify({ version: 1, activeId: 'a', documents: [{ id: 'a', name: '甲', editor: { markdown: '旧' }, history: [] }] }), md2card_style_presets_v1: '[]', md2card_snippets: '[]', secret: 'secret' })
  const backup = decodeWorkspace(encodeWorkspace(db, { markdown: '新', apiKey: '不应导出' }))
  assert.equal(JSON.parse(backup.md2card_editor_state).markdown, '新')
  assert.equal(JSON.parse(backup.md2card_editor_state).apiKey, undefined)
  assert.equal(JSON.parse(backup.md2card_document_library_v1).documents[0].editor.markdown, '新')
  assert.equal(Object.hasOwn(backup, 'secret'), false)
  assert.deepEqual(Object.keys(backup), WORKSPACE_KEYS)
})
test('文件无效或写入失败时不覆盖原工作区', () => {
  const db = storage({ md2card_editor_state: '{"markdown":"原文"}', md2card_snippets: '[]' })
  assert.throws(() => decodeWorkspace('{"format":"md2card-workspace","version":1,"data":{}}'))
  const old = Object.fromEntries(db.data)
  const data = decodeWorkspace(encodeWorkspace(db, { markdown: '新文' }))
  data.md2card_snippets = '[{"id":"x","label":"新","content":"内容"}]'
  db.failOnce('md2card_snippets')
  assert.throws(() => restoreWorkspace(db, data))
  assert.deepEqual(Object.fromEntries(db.data), old)
})

test('存储持续拒绝写入时不删除现有数据', () => {
  const db = storage({ md2card_editor_state: '{"markdown":"原文"}', md2card_snippets: '[]' })
  const data = decodeWorkspace(encodeWorkspace(db, { markdown: '新文' }))
  const before = Object.fromEntries(db.data)
  db.setItem = () => { throw new Error('quota') }
  assert.throws(() => restoreWorkspace(db, data))
  assert.deepEqual(Object.fromEntries(db.data), before)
})

test('中途持续写入失败保留恢复日志，之后可还原', () => {
  const db = storage({ md2card_editor_state: '{"markdown":"原文"}', md2card_snippets: '[]' })
  const original = Object.fromEntries(db.data)
  const next = decodeWorkspace(encodeWorkspace(db, { markdown: '新文' }))
  next.md2card_snippets = '[{"id":"x","label":"新","content":"内容"}]'
  const write = db.setItem.bind(db); let failed = false
  db.setItem = (key, value) => { if (key === 'md2card_snippets') failed = true; if (failed) throw new Error('quota'); write(key, value) }
  assert.throws(() => restoreWorkspace(db, next), /恢复日志/)
  assert.ok(db.getItem(RECOVERY_KEY))
  db.setItem = write
  recoverWorkspace(db)
  assert.deepEqual(Object.fromEntries(db.data), original)
})

test('恢复中断时日志包含尚未自动保存的编辑内容', () => {
  const db = storage({ md2card_editor_state: '{"markdown":"已保存"}', md2card_snippets: '[]' })
  const next = decodeWorkspace(encodeWorkspace(db, { markdown: '导入' }))
  next.md2card_snippets = '[{"id":"x","label":"新","content":"内容"}]'
  const write = db.setItem.bind(db); let failed = false
  db.setItem = (key, value) => { if (key === 'md2card_snippets') failed = true; if (failed) throw new Error('quota'); write(key, value) }
  assert.throws(() => restoreWorkspace(db, next, { markdown: '未保存的编辑' }))
  db.setItem = write; recoverWorkspace(db)
  assert.equal(JSON.parse(db.getItem('md2card_editor_state')).markdown, '未保存的编辑')
})
