// 云端读取期间的本地编辑不能被迟到的响应覆盖。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideCloudMerge } from '../src/state/cloudMergeDecision.ts'

test('读取期间发生编辑时停止自动合并和推送', () => {
  assert.equal(decideCloudMerge({ requestRevision: 4, currentRevision: 5, localTimestamp: 10, cloudTimestamp: 20, hasCloudState: true }), 'conflict')
})

test('登录前有本地编辑且云端有草稿时要求用户解决冲突', () => {
  assert.equal(decideCloudMerge({ requestRevision: 3, currentRevision: 3, localTimestamp: 30, cloudTimestamp: 20, hasCloudState: true }), 'conflict')
})

test('没有并发编辑时按已保存和未保存编辑的最新时间比较', () => {
  assert.equal(decideCloudMerge({ requestRevision: 0, currentRevision: 0, localTimestamp: 10, cloudTimestamp: 20, hasCloudState: true }), 'cloud')
  assert.equal(decideCloudMerge({ requestRevision: 0, currentRevision: 0, localTimestamp: 30, cloudTimestamp: 20, hasCloudState: true }), 'local')
  assert.equal(decideCloudMerge({ requestRevision: 1, currentRevision: 1, localTimestamp: 0, cloudTimestamp: 20, hasCloudState: false }), 'local')
})
