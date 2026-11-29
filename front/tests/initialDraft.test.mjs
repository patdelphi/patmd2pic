// 分享内容属于当前用户主动打开的草稿，不能被迟到的云端读取覆盖。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialDraft } from '../src/state/initialDraft.ts'
import { decideCloudMerge } from '../src/state/cloudMergeDecision.ts'

test('分享草稿优先并作为本地编辑参与冲突判断', () => {
  const initial = initialDraft({ markdown: '分享内容' }, { markdown: '本地' }, { markdown: '默认' }, 100)
  assert.equal(initial.state.markdown, '分享内容')
  assert.deepEqual(initial.edit, { revision: 1, timestamp: 100 })
  assert.equal(decideCloudMerge({ requestRevision: initial.edit.revision, currentRevision: initial.edit.revision, localTimestamp: initial.edit.timestamp, cloudTimestamp: 200, hasCloudState: true }), 'conflict')
})

test('普通恢复不会被误认为本次编辑', () => {
  const initial = initialDraft(null, { markdown: '本地' }, { markdown: '默认' }, 100)
  assert.equal(initial.state.markdown, '本地')
  assert.deepEqual(initial.edit, { revision: 0, timestamp: 0 })
  assert.equal(initialDraft(null, null, { markdown: '默认' }, 100).state.markdown, '默认')
})
