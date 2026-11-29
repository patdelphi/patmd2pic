// 使用独立临时后端和虚构账号，验证图片草稿跨会话同步。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, cp, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
const appUrl = process.env.MD2CARD_TEST_URL
const backend = fileURLToPath(new URL('../../../backend/', import.meta.url))

test('图片草稿可经隔离后端同步到新会话', { skip: '云同步功能已停用', timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const folder = await mkdtemp(join(tmpdir(), 'md2card-sync-'))
  await cp(join(backend, 'src'), join(folder, 'src'), { recursive: true })
  await cp(join(backend, 'package.json'), join(folder, 'package.json'))
  await symlink(resolve(backend, 'node_modules'), join(folder, 'node_modules'), 'junction')
  const reservation = createServer()
  await new Promise((done, reject) => reservation.once('error', reject).listen(0, '127.0.0.1', done))
  const port = reservation.address().port
  await new Promise(done => reservation.close(done))
  const child = spawn(process.execPath, [join(folder, 'src', 'server.js')], {
    cwd: folder, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: 'ignore',
  })
  const base = `http://127.0.0.1:${port}`
  let browser
  try {
    let ready = false
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(`测试服务退出：${child.exitCode}`)
      try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
      await new Promise(done => setTimeout(done, 100))
    }
    assert.ok(ready)
    const signup = await fetch(`${base}/api/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '测试用户', email: 'image@example.invalid', password: 'test-password' }) })
    assert.equal(signup.status, 201)
    const { token } = await signup.json()
    const { default: puppeteer } = await import('puppeteer')
    browser = await puppeteer.launch({ headless: true })
    async function setupPage(page, markdown) {
      await page.setRequestInterception(true)
      page.on('request', request => {
        const target = new URL(request.url())
        if (target.origin === url.origin && target.pathname.startsWith('/api/')) {
          void (async () => {
            try {
              const headers = {}
              for (const key of ['authorization', 'content-type', 'x-workspace-version']) {
                if (request.headers()[key]) headers[key] = request.headers()[key]
              }
              const res = await fetch(`${base}${target.pathname}${target.search}`, { method: request.method(), headers, body: request.postData() })
              await request.respond({ status: res.status, contentType: 'application/json', body: await res.text() })
            } catch { await request.abort() }
          })()
        } else if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
        else void request.abort()
      })
      await page.evaluateOnNewDocument(({ token, markdown }) => {
        localStorage.setItem('md2card.token', token)
        localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown, splitMode: false, autoPagination: false,
          logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 } }))
      }, { token, markdown })
    }
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
    const markdown = `# 图片同步\n\n![图](${image})`
    const first = await browser.newPage()
    await setupPage(first, markdown)
    await first.goto(url.href, { waitUntil: 'domcontentloaded' })
    await first.waitForSelector('.card-export-root .markdown-card-body img')
    let stored
    const end = Date.now() + 20000
    while (Date.now() < end) {
      const response = await fetch(`${base}/api/workspace`, { headers: { Authorization: `Bearer ${token}` } })
      stored = (await response.json()).workspace.editorState?.markdown
      if (stored === markdown) break
      await new Promise(done => setTimeout(done, 150))
    }
    assert.equal(stored, markdown)
    const context = await browser.createBrowserContext()
    const second = await context.newPage()
    await setupPage(second, '旧本地内容')
    await second.goto(url.href, { waitUntil: 'domcontentloaded' })
    try {
      await second.waitForFunction(() => document.querySelector('.card-export-root .markdown-card-body img')?.getAttribute('src')?.startsWith('data:image/png'), { timeout: 8000 })
    } catch (cause) {
      const state = await second.evaluate(() => ({ text: document.body.innerText.slice(0, 500), saved: localStorage.getItem('md2card_editor_state')?.slice(0, 160), timestamp: localStorage.getItem('md2card_editor_ts') }))
      throw new Error(`新会话未恢复图片：${JSON.stringify(state)}`, { cause })
    }
    assert.match(await second.$eval('.markdown-card-body', node => node.textContent), /图片同步/)
    await context.close()
  } finally {
    await browser?.close()
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(done => child.once('exit', done))
      child.kill()
      await exited
    }
  }
})
