// 冲突解决时，云端选择不得重新发送本地待同步模板。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveTemplateConflict } from '../src/state/resolveTemplateConflict.ts'

test('选择云端时丢弃待同步模板并显示云端版本', () => {
  const local = [{ name: '本地' }]
  const cloud = [{ name: '云端' }]
  assert.deepEqual(resolveTemplateConflict('cloud', local, cloud), { pending: null, displayed: cloud })
})

test('选择本地时保留待同步模板并显示本地版本', () => {
  const local = [{ name: '本地' }]
  const cloud = [{ name: '云端' }]
  assert.deepEqual(resolveTemplateConflict('local', local, cloud), { pending: local, displayed: local })
  assert.deepEqual(resolveTemplateConflict('local', null, cloud), { pending: null, displayed: cloud })
})
