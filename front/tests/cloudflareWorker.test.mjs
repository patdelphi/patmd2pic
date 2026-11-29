// 模拟 Cloudflare 绑定验证授权及 AI 请求边界，不连接真实服务。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker, { AuthSession } from '../worker/index.ts'

function environment() {
  const sessions = new Map()
  const state = () => { const map = new Map(); return { storage: { get: async k => map.get(k), put: async (k,v) => map.set(k,v), deleteAll: async () => map.clear(), setAlarm: async () => {} } } }
  const env = { APP_AUTH_CODE:'test-code-1234567890', ASSETS:{ fetch: async () => new Response('asset') }, LOGIN_LIMIT:{ limit:async () => ({success:true})}, AI_LIMIT:{limit:async () => ({success:true})}, SESSIONS: { idFromName: name => name, get: id => { if(!sessions.has(id)) sessions.set(id,new AuthSession(state())); return { fetch: request => sessions.get(id).fetch(request) } } } }
  return env
}
const origin='https://md2pic.patdelphi.xyz'
function req(path, options = {}) { return new Request(origin+path, options) }

test('未登录不能访问资源或 AI，登录后可以访问，退出立即撤销', async () => {
  const env=environment(); const handler=worker.fetch
  assert.equal((await handler(req('/assets/main.js'),env)).status,401)
  assert.equal((await handler(req('/api/ai/generate',{method:'POST'}),env)).status,401)
  const html=await handler(req('/',{headers:{accept:'text/html'}}),env); assert.match(await html.text(),/授权登录/)
  const login=(code,from=origin)=>handler(req('/api/local-auth/login',{method:'POST',headers:{origin:from,'content-type':'application/json','cf-connecting-ip':'127.0.0.1'},body:JSON.stringify({code})}),env)
  assert.equal((await login('wrong')).status,401); assert.equal((await login('test-code-1234567890','https://evil.invalid')).status,403)
  const result=await login('test-code-1234567890'); assert.equal(result.status,200)
  const cookie=result.headers.get('set-cookie'); assert.match(cookie,/Secure/); assert.match(cookie,/HttpOnly/)
  assert.equal((await handler(req('/assets/main.js',{headers:{cookie}}),env)).status,200)
  assert.equal((await handler(req('/api/local-auth/status',{headers:{cookie}}),env)).status,200)
  assert.equal((await handler(req('/api/local-auth/logout',{method:'POST',headers:{cookie,origin}}),env)).status,200)
  assert.equal((await handler(req('/api/local-auth/status',{headers:{cookie}}),env)).status,401)
})

test('配置缺失、限流不可用时默认拒绝', async () => {
  const env=environment(); delete env.APP_AUTH_CODE
  assert.equal((await worker.fetch(req('/'),env)).status,503)
  env.APP_AUTH_CODE='test-code-1234567890'; delete env.LOGIN_LIMIT
  const response=await worker.fetch(req('/api/local-auth/login',{method:'POST',headers:{origin,'content-type':'application/json','cf-connecting-ip':'127.0.0.1'},body:JSON.stringify({code:env.APP_AUTH_CODE})}),env)
  assert.equal(response.status,503)
})

test('已登录的 AI 请求使用固定服务商并返回模拟结果', async () => {
  const env=environment(); env.OPENAI_API_KEY='test-key'; const handler=worker.fetch
  const login=await handler(req('/api/local-auth/login',{method:'POST',headers:{origin,'content-type':'application/json','cf-connecting-ip':'127.0.0.1'},body:JSON.stringify({code:env.APP_AUTH_CODE})}),env)
  const cookie=login.headers.get('set-cookie'); const original=globalThis.fetch
  try {
    globalThis.fetch=async (url) => { assert.equal(url,'https://api.openai.com/v1/chat/completions'); return Response.json({choices:[{message:{content:'测试结果'}}]}) }
    const call=()=>handler(req('/api/ai/generate',{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify({provider:'openai',model:'test',systemPrompt:'system',question:'question'})}),env)
    const response=await call(); assert.equal(response.status,200); assert.deepEqual(await response.json(),{text:'测试结果'})
    env.AI_LIMIT={limit:async()=>({success:false})}; assert.equal((await call()).status,429)
    env.APP_AUTH_CODE='another-code-1234567'; assert.equal((await call()).status,401)
  } finally { globalThis.fetch=original }
})
