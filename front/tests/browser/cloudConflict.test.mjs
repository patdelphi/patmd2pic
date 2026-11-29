// 使用拦截的本地假接口验证云端读取期间的编辑冲突。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('读取云端期间编辑会暂停同步，选择本地后才写入', { skip: '云同步功能已停用', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setRequestInterception(true)
    let releaseGet
    const getArrived = new Promise(resolve => { releaseGet = resolve })
    let putBody
    let putVersion
    let held
    const cloud = { updatedAt: '2026-11-28T00:00:00.000Z', editorState: { markdown: '云端正文' }, aiTemplates: [] }
    page.on('dialog', dialog => void dialog.accept())
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin && target.pathname === '/api/me') {
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'test', name: '测试', email: 'test@example.invalid', plan: 'free', createdAt: cloud.updatedAt } }) })
      } else if (target.origin === url.origin && target.pathname === '/api/workspace' && request.method() === 'GET') {
        held = request; releaseGet()
      } else if (target.origin === url.origin && target.pathname === '/api/workspace' && request.method() === 'PUT') {
        putBody = JSON.parse(request.postData())
        putVersion = request.headers()['x-workspace-version']
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ workspace: { ...cloud, updatedAt: '2026-11-28T00:00:00.001Z', editorState: putBody.editorState } }) })
      } else if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('md2card.token', 'test-token')
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '本地正文', splitMode: false, autoPagination: false }))
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await getArrived
    await page.waitForSelector('.cm-content')
    await page.click('.cm-content')
    await page.keyboard.press('End')
    await page.keyboard.type(' modified')
    await held.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ workspace: cloud }) })
    await page.waitForFunction(() => document.body.textContent.includes('草稿冲突'))
    assert.equal(putBody, undefined)
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === '保留本地').click())
    const end = Date.now() + 12000
    while (!putBody && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 100))
    assert.ok(putBody, '未收到用户确认后的写入')
    assert.match(putBody.editorState.markdown, /modified/)
    assert.equal(putVersion, cloud.updatedAt)
  } finally { await browser.close() }
})

test('大草稿同步被拒绝时显示原因并保留本地内容', { skip: '云同步功能已停用', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 390, height: 844 })
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin && target.pathname === '/api/me') {
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'test', name: '测试', email: 'test@example.invalid', plan: 'free', createdAt: '2026-11-28T00:00:00.000Z' } }) })
      } else if (target.origin === url.origin && target.pathname === '/api/workspace' && request.method() === 'GET') {
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ workspace: { updatedAt: '2026-11-28T00:00:00.000Z', editorState: null, aiTemplates: [] } }) })
      } else if (target.origin === url.origin && target.pathname === '/api/workspace' && request.method() === 'PUT') {
        void request.respond({ status: 413, contentType: 'application/json', body: JSON.stringify({ error: 'payload_too_large' }) })
      } else if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('md2card.token', 'test-token')
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '需要保留的草稿', splitMode: false, autoPagination: false }))
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.body.textContent.includes('草稿过大，请缩小图片后重试'), { timeout: 15000 })
    const visible = await page.evaluate(() => {
      const node = [...document.querySelectorAll('span,div')].find(element => element.textContent.trim() === '草稿过大，请缩小图片后重试重试')
      const rect = node.getBoundingClientRect()
      return rect.left >= 0 && rect.right <= innerWidth
    })
    assert.equal(visible, true, '移动端同步提示应位于屏幕内')
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /需要保留的草稿/)
  } finally { await browser.close() }
})

test('云端读取失败时不写入，重试成功后再同步', { skip: '云同步功能已停用', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setRequestInterception(true)
    let getCount = 0
    let putBody
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin && target.pathname === '/api/me') {
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'test', name: '测试', email: 'test@example.invalid', plan: 'free', createdAt: '2026-11-28T00:00:00.000Z' } }) })
      } else if (target.origin === url.origin && target.pathname === '/api/workspace' && request.method() === 'GET') {
        getCount++
        if (getCount === 1) void request.respond({ status: 503, contentType: 'application/json', body: '{}' })
        else void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ workspace: { updatedAt: '2026-11-28T00:00:00.000Z', editorState: null, aiTemplates: [] } }) })
      } else if (target.origin === url.origin && target.pathname === '/api/workspace' && request.method() === 'PUT') {
        putBody = JSON.parse(request.postData())
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ workspace: { updatedAt: '2026-11-28T00:00:00.001Z', editorState: putBody.editorState, aiTemplates: [] } }) })
      } else if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('md2card.token', 'test-token')
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '离线草稿', splitMode: false, autoPagination: false }))
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.body.textContent.includes('云端草稿读取失败（503）'))
    await new Promise(resolve => setTimeout(resolve, 5500))
    assert.equal(putBody, undefined)
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === '重试').click())
    const end = Date.now() + 12000
    while (!putBody && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 100))
    assert.ok(putBody, '重试后未收到写入')
    assert.equal(putBody.editorState.markdown, '离线草稿')
  } finally { await browser.close() }
})
