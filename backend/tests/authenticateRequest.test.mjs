// 未授权请求必须在发送 401 后停止，不能继续读取工作区。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authenticateRequest } from '../src/authenticateRequest.js'

function response() {
  return { status: null, body: null, code(status) { this.status = status; return this }, send(body) { this.body = body; return this } }
}

test('缺少或无效凭据返回 null 并发送 401', async () => {
  for (const header of ['', 'Bearer invalid']) {
    const reply = response()
    const result = await authenticateRequest({ headers: { authorization: header } }, reply, async () => ({ users: [], sessions: [] }), 1000, 30000)
    assert.equal(result, null)
    assert.equal(reply.status, 401)
    assert.equal(reply.body.error, 'unauthorized')
  }
})

test('有效且未过期的会话返回用户，过期会话被拒绝', async () => {
  const db = { users: [{ id: 'u' }], sessions: [{ token: 'ok', userId: 'u', createdAt: new Date(1000).toISOString() }] }
  const request = { headers: { authorization: 'Bearer ok' } }
  assert.equal((await authenticateRequest(request, response(), async () => db, 2000, 30000)).user.id, 'u')
  assert.equal(await authenticateRequest(request, response(), async () => db, 32000, 30000), null)
})
