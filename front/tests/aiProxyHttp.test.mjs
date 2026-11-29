// 使用本机临时端口和模拟 AI 服务验证同源代理。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { createAiMiddleware } from '../server/aiProxy.ts'

test('本地代理只允许同源并且不暴露密钥', async () => {
  let upstream = 0
  const proxy = createAiMiddleware({ OPENAI_API_KEY: 'unit-test-private-key' }, async () => {
    upstream++
    return new Response(JSON.stringify({ choices: [{ message: { content: '模拟输出' } }] }), { status: 200 })
  })
  const server = createServer((req, res) => { void proxy(req, res, () => { res.writeHead(404); res.end() }) })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const port = server.address().port
    const send = (origin) => new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path: '/api/ai/generate', method: 'POST', headers: { origin, 'content-type': 'application/json' } }, res => {
        let body = ''; res.setEncoding('utf8'); res.on('data', chunk => { body += chunk }); res.on('end', () => resolve({ status: res.statusCode, body }))
      })
      req.on('error', reject)
      req.end(JSON.stringify({ provider: 'openai', model: 'gpt-4o', systemPrompt: '示例', question: '正文' }))
    })
    const rejected = await send('https://evil.invalid')
    assert.equal(rejected.status, 403)
    assert.equal(upstream, 0)
    const allowed = await send(`http://127.0.0.1:${port}`)
    assert.equal(allowed.status, 200)
    assert.deepEqual(JSON.parse(allowed.body), { text: '模拟输出' })
    assert.doesNotMatch(allowed.body, /unit-test-private-key/)
    assert.equal(upstream, 1)
  } finally { await new Promise(resolve => server.close(resolve)) }
})
