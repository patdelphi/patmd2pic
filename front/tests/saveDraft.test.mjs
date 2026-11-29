// 页面加载或云端恢复不应把旧草稿伪装成刚刚编辑过的新草稿。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { saveDraft } from '../src/state/saveDraft.ts'

function storage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return { values, setItem(key, value) { values.set(key, value) } }
}

test('未发生本地编辑时保存正文但保留原修改时间', () => {
  const db = storage({ ts: '100' })
  saveDraft(db, 'draft', 'ts', { markdown: '旧草稿' }, 0)
  assert.equal(db.values.get('ts'), '100')
  assert.equal(db.values.get('draft'), '{"markdown":"旧草稿"}')
})

test('本地编辑使用真实编辑时间而不是延迟保存时间', () => {
  const db = storage()
  saveDraft(db, 'draft', 'ts', { markdown: '新草稿' }, 1234)
  assert.equal(db.values.get('ts'), '1234')
})

test('正文写入失败时不更新修改时间', () => {
  const db = { setItem() { throw new Error('quota') } }
  assert.throws(() => saveDraft(db, 'draft', 'ts', {}, 1234), /quota/)
})
