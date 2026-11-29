/** 本地 AI 代理：从服务端环境读取密钥，只访问固定服务商。 */
import type { IncomingMessage, ServerResponse } from 'node:http'

const PROVIDERS = {
  anthropic: { env: 'ANTHROPIC_API_KEY', url: 'https://api.anthropic.com/v1/messages' },
  openai: { env: 'OPENAI_API_KEY', url: 'https://api.openai.com/v1/chat/completions' },
  doubao: { env: 'DOUBAO_API_KEY', url: 'https://ark.volces.com/api/v3/chat/completions' },
  qianwen: { env: 'QIANWEN_API_KEY', url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions' },
} as const
type Input = { provider?: unknown; model?: unknown; systemPrompt?: unknown; question?: unknown }
type Env = Record<string, string | undefined>
const MAX_BYTES = 1024 * 1024

export function rejectPublicSecrets(env: Env): void {
  const names = Object.keys(env).filter(name => /^VITE_.*(?:API_KEY|SECRET|TOKEN|PASSWORD)/i.test(name) && env[name]?.trim())
  if (names.length) throw new Error(`密钥变量不能使用 VITE_ 前缀：${names.join(', ')}`)
}

export function isAllowedOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin || !host || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) return false
  return origin === `http://${host}`
}

export async function generateAi(input: Input, env: Env, fetcher: typeof fetch = fetch): Promise<{ text: string }> {
  const provider = typeof input.provider === 'string' && Object.hasOwn(PROVIDERS, input.provider) ? input.provider as keyof typeof PROVIDERS : null
  if (!provider) throw new Error('不支持的 AI 服务商')
  const config = PROVIDERS[provider]
  const key = env[config.env]?.trim()
  if (!key) throw new Error(`请在 front/.env 中设置 ${config.env}`)
  if (typeof input.model !== 'string' || !/^[\w.:-]{1,128}$/.test(input.model) ||
      typeof input.systemPrompt !== 'string' || !input.systemPrompt.trim() || input.systemPrompt.length > 100000 ||
      typeof input.question !== 'string' || !input.question.trim() || input.question.length > 500000) throw new Error('AI 请求参数无效')
  const anthropic = provider === 'anthropic'
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (anthropic) { headers['x-api-key'] = key; headers['anthropic-version'] = '2023-06-01' }
  else headers.Authorization = `Bearer ${key}`
  const body = anthropic
    ? { model: input.model, max_tokens: 4096, system: input.systemPrompt, messages: [{ role: 'user', content: input.question }] }
    : { model: input.model, max_tokens: 4096, messages: [{ role: 'system', content: input.systemPrompt }, { role: 'user', content: input.question }] }
  let response: Response
  try { response = await fetcher(config.url, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(60000) }) }
  catch { throw new Error('无法连接 AI 服务，请检查网络和服务商配置') }
  if (!response.ok) throw new Error(`AI 服务请求失败（HTTP ${response.status}），请检查密钥和模型`)
  if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('AI 响应过大')
  const reader = response.body?.getReader()
  if (!reader) throw new Error('AI 响应为空')
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      size += next.value.length
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error('AI 响应过大') }
      chunks.push(next.value)
    }
  } finally { reader.releaseLock() }
  let data: { content?: { type?: string; text?: string }[]; choices?: { message?: { content?: string } }[] }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  try { data = JSON.parse(new TextDecoder().decode(bytes)) } catch { throw new Error('AI 响应格式无效') }
  const text = anthropic ? data.content?.find(item => item.type === 'text')?.text : data.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) throw new Error('AI 未返回内容')
  return { text: text.trim() }
}

export function createAiMiddleware(env: Env, fetcher: typeof fetch = fetch) {
  return async (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    if (request.url?.split('?')[0] !== '/api/ai/generate') return next()
    const send = (status: number, message: object) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      response.end(JSON.stringify(message))
    }
    const remote = request.socket.remoteAddress ?? ''
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote) || !isAllowedOrigin(request.headers.origin, request.headers.host)) return send(403, { error: '仅允许本机同源访问' })
    if (request.method !== 'POST' || !/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) return send(400, { error: '请求格式无效' })
    try {
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of request) {
        const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        size += data.length
        if (size > MAX_BYTES) return send(413, { error: 'AI 请求过大' })
        chunks.push(data)
      }
      const input: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!input || typeof input !== 'object' || Array.isArray(input)) return send(400, { error: '请求内容无效' })
      return send(200, await generateAi(input as Input, env, fetcher))
    } catch (error) {
      return send(400, { error: error instanceof Error ? error.message : 'AI 请求失败' })
    }
  }
}
