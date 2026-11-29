/** 本地服务授权：验证授权码并保护所有应用资源和接口。 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isAllowedOrigin } from './aiProxy.ts'

const COOKIE = 'md2card_session'
const LIFETIME_MS = 12 * 60 * 60 * 1000
const MAX_BODY = 4096
const loginPage = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>授权登录 - MD2Card</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f8f6f1;color:#29231e;font:16px system-ui,sans-serif}.box{background:white;border:1px solid #e8e3da;border-radius:12px;padding:32px;width:min(320px,calc(100vw - 80px));box-shadow:0 12px 30px #0001}h1{font-size:22px;margin:0 0 12px}p{color:#6b6560;font-size:14px;line-height:1.6}input,button{box-sizing:border-box;width:100%;padding:12px;border:1px solid #d9d3ca;border-radius:6px;font-size:16px}button{margin-top:16px;background:#ff5c28;color:#fff;border:0;cursor:pointer}#error{color:#b42318;min-height:20px}</style></head><body><main class="box"><h1>MD2Card 授权登录</h1><p>请输入本机配置的 20 位授权码。</p><form id="login"><label for="code">授权码</label><input id="code" name="code" type="password" autocomplete="current-password" maxlength="20" required autofocus><button type="submit">登录</button><p id="error" role="alert"></p></form></main><script>document.querySelector('#login').addEventListener('submit',async function(e){e.preventDefault();const error=document.querySelector('#error');error.textContent='';try{const res=await fetch('/api/local-auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:document.querySelector('#code').value})});if(!res.ok){const data=await res.json();error.textContent=data.error||'登录失败';return}location.reload()}catch{error.textContent='无法连接本地服务，请重试'}})</script></body></html>`

export function createAuthMiddleware(env: Record<string, string | undefined>) {
  const code = env.APP_AUTH_CODE?.trim() ?? ''
  const configured = /^[A-Za-z0-9_-]{20}$/.test(code)
  const sessions = new Map<string, number>()
  let failures = 0
  let blockedUntil = 0

  return async (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const path = request.url?.split('?')[0] ?? '/'
    const remote = request.socket.remoteAddress ?? ''
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)
    const host = request.headers.host
    const send = (status: number, body: string, type = 'application/json; charset=utf-8') => {
      response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      response.end(body)
    }
    if (!local) return send(403, JSON.stringify({ error: '仅允许本机访问' }))
    if (!configured) return send(503, JSON.stringify({ error: '请在 front/.env 中配置 20 位 APP_AUTH_CODE 并重启服务' }))

    const token = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? ''
    const now = Date.now()
    for (const [key, expires] of sessions) if (expires <= now) sessions.delete(key)
    const authenticated = sessions.has(token)

    if (path === '/api/local-auth/login') {
      if (request.method !== 'POST' || !isAllowedOrigin(request.headers.origin, host)) return send(403, JSON.stringify({ error: '请求来源无效' }))
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) return send(400, JSON.stringify({ error: '请求格式无效' }))
      if (now < blockedUntil) return send(429, JSON.stringify({ error: '尝试次数过多，请稍后再试' }))
      try {
        const chunks: Buffer[] = []; let size = 0
        for await (const chunk of request) {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
          size += buffer.length
          if (size > MAX_BODY) return send(413, JSON.stringify({ error: '请求过大' }))
          chunks.push(buffer)
        }
        const input: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        const supplied = input && typeof input === 'object' && 'code' in input ? input.code : null
        const given = typeof supplied === 'string' ? Buffer.from(supplied) : Buffer.alloc(0)
        const expected = Buffer.from(code)
        if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
          if (++failures >= 5) { failures = 0; blockedUntil = now + 60_000 }
          return send(401, JSON.stringify({ error: '授权码错误' }))
        }
        failures = 0
        const session = randomBytes(32).toString('base64url')
        if (sessions.size >= 100) sessions.delete(sessions.keys().next().value!)
        sessions.set(session, now + LIFETIME_MS)
        response.setHeader('Set-Cookie', `${COOKIE}=${session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${LIFETIME_MS / 1000}`)
        return send(200, JSON.stringify({ ok: true }))
      } catch { return send(400, JSON.stringify({ error: '请求内容无效' })) }
    }
    if (path === '/api/local-auth/logout') {
      if (request.method !== 'POST' || !isAllowedOrigin(request.headers.origin, host)) return send(403, JSON.stringify({ error: '请求来源无效' }))
      sessions.delete(token)
      response.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`)
      return send(200, JSON.stringify({ ok: true }))
    }
    if (path === '/api/local-auth/status') return send(authenticated ? 200 : 401, JSON.stringify({ authenticated }))
    if (authenticated) return next()
    if (request.method === 'GET' && request.headers.accept?.includes('text/html')) return send(200, loginPage, 'text/html; charset=utf-8')
    return send(401, JSON.stringify({ error: '请先输入授权码登录' }))
  }
}
