// 普通后端的健康接口不能被误认为 AI 代理。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkProxyHealth } from '../src/features/ai/generateContent.ts'

test('仅明确标识为 AI 代理的健康响应可视为可用', async () => {
  const response = data => async () => ({ ok: true, json: async () => data })
  assert.equal(await checkProxyHealth(response({ ok: true, service: 'md2card-backend' })), false)
  assert.equal(await checkProxyHealth(response({ ok: true, service: 'md2card-ai-proxy' })), true)
  assert.equal(await checkProxyHealth(response({ ok: true })), false)
  assert.equal(await checkProxyHealth(async () => ({ ok: false })), false)
  assert.equal(await checkProxyHealth(async () => { throw new Error('离线') }), false)
})
