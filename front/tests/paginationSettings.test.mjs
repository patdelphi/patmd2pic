// 旧草稿、分享链接与云端状态的分页设置兼容性。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizePaginationSettings } from '../src/state/paginationSettings.ts'

test('旧数据缺失字段时保留原来的手动分页行为', () => {
  assert.deepEqual(normalizePaginationSettings({ markdown: '内容' }), { autoPagination: false, splitHeadings: false })
  assert.deepEqual(normalizePaginationSettings(null), { autoPagination: false, splitHeadings: false })
})

test('只接受布尔值，防止异常数据触发分页', () => {
  assert.deepEqual(normalizePaginationSettings({ autoPagination: true, splitHeadings: true }), { autoPagination: true, splitHeadings: true })
  assert.deepEqual(normalizePaginationSettings({ autoPagination: 'true', splitHeadings: 1 }), { autoPagination: false, splitHeadings: false })
})
