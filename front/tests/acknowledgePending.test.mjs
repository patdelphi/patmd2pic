// 模板同步失败或出现新修改时不能丢失待发送内容。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acknowledgePending } from '../src/state/acknowledgePending.ts'

test('仅在对应版本成功后清除待同步模板', () => {
  const sent = [{ name: '旧模板' }]
  const newer = [{ name: '新模板' }]
  assert.equal(acknowledgePending(sent, sent, false), sent)
  assert.equal(acknowledgePending(newer, sent, true), newer)
  assert.equal(acknowledgePending(sent, sent, true), null)
})
