// 本地代理读取服务端配置，阻止自定义目标和密钥泄露。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateAi, isAllowedOrigin, rejectPublicSecrets } from '../server/aiProxy.ts'

test('使用环境变量向固定服务商发请求，不返回密钥', async () => {
  let sent
  const result = await generateAi({ provider: 'openai', model: 'gpt-4o', systemPrompt: '提示', question: '内容' },
    { OPENAI_API_KEY: 'test-secret' }, async (url, options) => {
      sent = { url, options }
      return new Response(JSON.stringify({ choices: [{ message: { content: '输出' } }] }), { status: 200 })
    })
  assert.equal(sent.url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(sent.options.headers.Authorization, 'Bearer test-secret')
  assert.equal(sent.options.redirect, 'error')
  assert.deepEqual(result, { text: '输出' })
  assert.doesNotMatch(JSON.stringify(result), /test-secret/)
})

test('拒绝未知服务商和缺少密钥，服务商错误不回传详情', async () => {
  let called = false
  const fetcher = async () => { called = true; return new Response('test-secret', { status: 401 }) }
  await assert.rejects(generateAi({ provider: 'bad', model: 'a', systemPrompt: 'a', question: 'b' }, {}, fetcher))
  await assert.rejects(generateAi({ provider: 'openai', model: 'a', systemPrompt: 'a', question: 'b' }, {}, fetcher))
  assert.equal(called, false)
  await assert.rejects(generateAi({ provider: 'openai', model: 'a', systemPrompt: 'a', question: 'b' }, { OPENAI_API_KEY: 'test-secret' }, fetcher), error => !error.message.includes('test-secret'))
})

test('仅允许本地同源请求', () => {
  assert.equal(isAllowedOrigin('http://127.0.0.1:5173', '127.0.0.1:5173'), true)
  assert.equal(isAllowedOrigin('http://localhost:5173', 'localhost:5173'), true)
  assert.equal(isAllowedOrigin('https://evil.example', '127.0.0.1:5173'), false)
  assert.equal(isAllowedOrigin('http://evil.example', 'evil.example'), false)
  assert.equal(isAllowedOrigin(undefined, '127.0.0.1:5173'), false)
})

test('拒绝会进入浏览器的密钥变量，错误信息不包含值', () => {
  assert.doesNotThrow(() => rejectPublicSecrets({ OPENAI_API_KEY: 'local-secret', VITE_LANDING_ENABLED: 'false' }))
  assert.throws(() => rejectPublicSecrets({ VITE_OPENAI_API_KEY: 'local-secret' }), error => !error.message.includes('local-secret'))
})
