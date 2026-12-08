/** 仅在本机只读提供指定 Markdown，供长文档浏览器回归测试使用。 */
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const sourcePath = process.env.MD2CARD_LONG_MD_PATH
const allowedOrigin = 'http://127.0.0.1:5173'
const port = Number(process.env.MD2CARD_LONG_MD_PORT || 4317)

if (!sourcePath) throw new Error('缺少 MD2CARD_LONG_MD_PATH')

const server = createServer(async (request, response) => {
  const headers = {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Cache-Control': 'no-store',
    'Content-Type': 'text/plain; charset=utf-8',
  }
  if (request.method === 'OPTIONS') {
    response.writeHead(204, headers).end()
    return
  }
  if (request.method !== 'GET' || request.url !== '/manual.md') {
    response.writeHead(404, headers).end('Not found')
    return
  }
  try {
    const source = await readFile(sourcePath)
    response.writeHead(200, { ...headers, 'Content-Length': String(source.byteLength) })
    response.end(source)
  } catch (error) {
    response.writeHead(500, headers)
    response.end(error instanceof Error ? error.message : '读取 Markdown 失败')
  }
})

server.listen(port, '127.0.0.1')
