// 验证授权码、会话、跨站请求和服务端资源保护。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createAuthMiddleware } from '../server/localAuth.ts'

async function start(code = 'test-code-1234567890') {
  const auth = createAuthMiddleware({ APP_AUTH_CODE: code })
  const server = createServer((req,res) => { void auth(req,res,() => { res.writeHead(200); res.end('protected') }) })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  return { server, base: `http://127.0.0.1:${server.address().port}` }
}

test('登录前编辑器资源及 AI 接口不可访问，正确登录后可访问，退出后失效', async () => {
  const {server,base} = await start()
  try {
    const get = (path, cookie) => fetch(base+path, { headers: cookie ? { cookie } : {} })
    const login = (code,origin=base) => fetch(base+'/api/local-auth/login', { method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({code}) })
    assert.equal((await get('/src/main.tsx')).status,401)
    assert.equal((await get('/api/ai/generate')).status,401)
    assert.equal((await login('wrong')).status,401)
    assert.equal((await login('test-code-1234567890','http://evil.invalid')).status,403)
    const success=await login('test-code-1234567890'); assert.equal(success.status,200)
    const cookie=success.headers.get('set-cookie'); assert.match(cookie,/HttpOnly/); assert.match(cookie,/SameSite=Strict/)
    assert.equal((await get('/src/main.tsx',cookie)).status,200)
    assert.equal((await get('/api/local-auth/status',cookie)).status,200)
    const logout=await fetch(base+'/api/local-auth/logout',{method:'POST',headers:{origin:base,cookie}});assert.equal(logout.status,200)
    assert.equal((await get('/src/main.tsx',cookie)).status,401)
  } finally { await new Promise(resolve => server.close(resolve)) }
})

test('缺少授权码时默认拒绝，登录页面不包含授权码', async () => {
  const {server,base} = await start('')
  try {
    const page=await fetch(base+'/', { headers:{accept:'text/html'} }); assert.equal(page.status,503)
    assert.doesNotMatch(await page.text(),/test-code-1234567890/)
    assert.equal((await fetch(base+'/src/main.tsx')).status,503)
  } finally { await new Promise(resolve => server.close(resolve)) }
})


test('连续错误尝试会暂时限制登录', async () => {
  const {server,base} = await start()
  try {
    const login = () => fetch(base+'/api/local-auth/login',{method:'POST',headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({code:'wrong'})})
    for (let i=0; i<5; i++) assert.equal((await login()).status,401)
    assert.equal((await login()).status,429)
  } finally { await new Promise(resolve => server.close(resolve)) }
})
