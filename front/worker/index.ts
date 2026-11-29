/** Cloudflare Worker：验证授权、保护静态资源并代理受控的 AI 请求。 */
import { generateAi } from '../server/aiProxy.ts'

type Store = {
  get(key: string): Promise<unknown>
  put(key: string, value: unknown): Promise<void>
  deleteAll(): Promise<void>
  setAlarm(time: number): Promise<void>
}
type Namespace = { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } }
type Limit = { limit(options: { key: string }): Promise<{ success: boolean }> }
type Env = Record<string, unknown> & { APP_AUTH_CODE?: string; ASSETS: { fetch(request: Request): Promise<Response> }; SESSIONS: Namespace; LOGIN_LIMIT: Limit; AI_LIMIT: Limit }
const COOKIE = '__Host-md2pic_session'
const TTL = 12 * 60 * 60 * 1000
const json = (value: object, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
const loginPage = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>授权登录 - MD2Card</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f8f6f1;color:#29231e;font:16px system-ui,sans-serif}main{background:white;border:1px solid #e8e3da;border-radius:12px;padding:32px;width:min(320px,calc(100vw - 80px))}input,button{box-sizing:border-box;width:100%;padding:12px;font-size:16px}button{margin-top:16px;background:#ff5c28;color:white;border:0;border-radius:6px}p{color:#b42318}</style></head><body><main><h1>MD2Card 授权登录</h1><form id="login"><label for="code">请输入 20 位授权码</label><input id="code" type="password" maxlength="20" autocomplete="current-password" required><button>登录</button><p id="error" role="alert"></p></form></main><script>document.querySelector('#login').onsubmit=async e=>{e.preventDefault();try{const r=await fetch('/api/local-auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:document.querySelector('#code').value})});if(r.ok)location.reload();else document.querySelector('#error').textContent=(await r.json()).error||'登录失败'}catch{document.querySelector('#error').textContent='连接失败，请重试'}};</script></body></html>`

/** 每个会话单独存储，退出时立即撤销，过期后由告警清理。 */
export class AuthSession {
  private storage: Store
  constructor(state: { storage: Store }) { this.storage = state.storage }
  async fetch(request: Request): Promise<Response> {
    const action = new URL(request.url).pathname
    if (action === '/create') {
      const data = await request.json() as { digest: string; expires: number }
      await this.storage.put('session', data)
      await this.storage.setAlarm(data.expires)
      return json({ ok: true })
    }
    if (action === '/logout') { await this.storage.deleteAll(); return json({ ok: true }) }
    if (action === '/check') {
      const data = await this.storage.get('session') as { digest: string; expires: number } | undefined
      const digest = request.headers.get('x-auth-digest')
      return json({ authenticated: Boolean(data && data.expires > Date.now() && data.digest === digest) })
    }
    return json({ error: 'not found' }, 404)
  }
  async alarm(): Promise<void> { await this.storage.deleteAll() }
}

async function digest(text: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(x => x.toString(16).padStart(2, '0')).join('')
}
function tokenOf(request: Request): string {
  const found = request.headers.get('cookie')?.split(';').map(x => x.trim()).find(x => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? ''
  return /^[a-f0-9]{64}$/.test(found) ? found : ''
}
function session(env: Env, token: string) { return env.SESSIONS.get(env.SESSIONS.idFromName(token)) }
async function sessionRequest(env: Env, token: string, path: string, data?: object): Promise<Response> {
  return session(env, token).fetch(new Request(`https://session.internal${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-auth-digest': await digest(env.APP_AUTH_CODE!) }, ...(data ? { body: JSON.stringify(data) } : {}) }))
}
async function readJson(request: Request, limit: number): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) throw new Error('请求格式无效')
  if (Number(request.headers.get('content-length')) > limit) throw new Error('请求过大')
  const reader = request.body?.getReader(); if (!reader) throw new Error('请求内容为空')
  const chunks: Uint8Array[] = []; let size = 0
  try { while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > limit) { await reader.cancel(); throw new Error('请求过大') }; chunks.push(part.value) } } finally { reader.releaseLock() }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  try { return JSON.parse(new TextDecoder().decode(bytes)) } catch { throw new Error('请求内容无效') }
}
function sameOrigin(request: Request): boolean { return request.headers.get('origin') === new URL(request.url).origin }
async function limit(binding: Limit | undefined, key: string): Promise<boolean | null> {
  if (!binding || !key) return null
  try { return (await binding.limit({ key })).success } catch { return null }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url); const path = url.pathname
    if (!/^[A-Za-z0-9_-]{20}$/.test(env.APP_AUTH_CODE ?? '') || !env.SESSIONS || !env.ASSETS) return json({ error: '服务尚未配置授权' }, 503)
    const token = tokenOf(request)
    try {
      if (path === '/api/local-auth/login') {
        if (request.method !== 'POST' || !sameOrigin(request)) return json({ error: '请求来源无效' }, 403)
        const allowed = await limit(env.LOGIN_LIMIT, request.headers.get('cf-connecting-ip') ?? '')
        if (allowed === null) return json({ error: '登录保护不可用' }, 503)
        if (!allowed) return json({ error: '尝试次数过多，请稍后再试' }, 429)
        const input = await readJson(request, 4096) as { code?: unknown }
        const given = typeof input?.code === 'string' ? input.code : ''
        // 利用 Web Crypto 的签名验证比较授权码，避免引入 Node 兼容层。
        const encoder = new TextEncoder()
        const suppliedKey = await crypto.subtle.importKey('raw', encoder.encode(await digest(given)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
        const expectedKey = await crypto.subtle.importKey('raw', encoder.encode(await digest(env.APP_AUTH_CODE!)), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
        const challenge = encoder.encode('md2pic authorization')
        const signature = await crypto.subtle.sign('HMAC', suppliedKey, challenge)
        if (!(await crypto.subtle.verify('HMAC', expectedKey, signature, challenge))) return json({ error: '授权码错误' }, 401)
        const value = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join('')
        const created = await sessionRequest(env, value, '/create', { digest: await digest(env.APP_AUTH_CODE!), expires: Date.now() + TTL })
        if (!created.ok) throw new Error('授权服务不可用')
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${TTL / 1000}` } })
      }
      if (path === '/api/local-auth/logout') {
        if (request.method !== 'POST' || !sameOrigin(request)) return json({ error: '请求来源无效' }, 403)
        if (token && !(await sessionRequest(env, token, '/logout')).ok) throw new Error('授权服务不可用')
        return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0` } })
      }
      const check = token ? await sessionRequest(env, token, '/check') : null
      if (check && !check.ok) throw new Error('授权服务不可用')
      const authorized = check ? (await check.json() as { authenticated: boolean }).authenticated : false
      if (path === '/api/local-auth/status') return json({ authenticated: authorized }, authorized ? 200 : 401)
      if (!authorized) {
        if (request.method === 'GET' && request.headers.get('accept')?.includes('text/html')) return new Response(loginPage, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
        return json({ error: '请先输入授权码登录' }, 401)
      }
      if (path === '/api/ai/generate') {
        if (request.method !== 'POST' || !sameOrigin(request)) return json({ error: '请求来源无效' }, 403)
        const allowed = await limit(env.AI_LIMIT, token)
        if (allowed === null) return json({ error: 'AI 调用保护不可用' }, 503)
        if (!allowed) return json({ error: 'AI 调用过于频繁，请稍后再试' }, 429)
        const input = await readJson(request, 1024 * 1024)
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json({ error: '请求内容无效' }, 400)
        return json(await generateAi(input, env as Record<string, string | undefined>))
      }
      if (path.startsWith('/api/')) return json({ error: '接口不存在' }, 404)
      const asset = await env.ASSETS.fetch(request)
      const headers = new Headers(asset.headers); headers.set('Cache-Control', 'private, no-store'); headers.set('X-Content-Type-Options', 'nosniff')
      return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers })
    } catch (error) { return json({ error: error instanceof Error ? error.message : '请求处理失败' }, 400) }
  },
}
