// 损坏的本地草稿必须保留，不能被默认内容或云同步覆盖。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const appUrl = process.env.MD2CARD_TEST_URL

test('本地草稿损坏时停止自动保存和云同步', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setRequestInterception(true)
    let workspaceRequests = 0
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin && target.pathname === '/api/me') {
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'test', name: '测试', email: 'test@example.invalid', plan: 'free', createdAt: '2026-11-28T00:00:00Z' } }) })
      } else if (target.origin === url.origin && target.pathname === '/api/workspace') {
        workspaceRequests++
        void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ workspace: { updatedAt: '2026-11-28T00:00:00Z', editorState: null, aiTemplates: [] } }) })
      } else if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('md2card.token', 'test-token')
      localStorage.setItem('md2card_editor_state', '{"markdown":')
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.body.textContent.includes('本地草稿无法读取'))
    await new Promise(done => setTimeout(done, 2200))
    assert.equal(await page.evaluate(() => localStorage.getItem('md2card_editor_state')), '{"markdown":')
    assert.equal(workspaceRequests, 0)
    assert.equal(await page.evaluate(() => document.body.textContent.includes('下载原始草稿')), true)
    const folder = await mkdtemp(join(tmpdir(), 'md2card-corrupt-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === '下载原始草稿').click())
    let backup
    const end = Date.now() + 10000
    while (Date.now() < end) {
      const name = (await readdir(folder)).find(file => file.endsWith('.json'))
      if (name) { backup = join(folder, name); break }
      await new Promise(done => setTimeout(done, 100))
    }
    assert.ok(backup, '损坏草稿备份未下载')
    const bytes = await readFile(backup)
    assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf')
    assert.equal(JSON.parse(bytes.subarray(3).toString('utf8')).raw, '{"markdown":')
    assert.equal(await page.evaluate(() => localStorage.getItem('md2card_editor_state')), '{"markdown":')
  } finally { await browser.close() }
})

test('损坏草稿阻止保存时保留分享链接，刷新仍可恢复', { skip: '分享链接功能已停用', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { default: LZString } = await import('lz-string')
  url.searchParams.set('s', LZString.compressToEncodedURIComponent(JSON.stringify({ markdown: '分享中的草稿' })))
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', '{"markdown":'))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.body.textContent.includes('本地草稿无法读取'))
    assert.ok(new URL(page.url()).searchParams.has('s'), '无法保存时必须保留分享链接')
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /分享中的草稿/)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.markdown-card-body')
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /分享中的草稿/)
  } finally { await browser.close() }
})

test('分享草稿保存失败时链接不被提前清除', { skip: '分享链接功能已停用', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { default: LZString } = await import('lz-string')
  url.searchParams.set('s', LZString.compressToEncodedURIComponent(JSON.stringify({ markdown: '尚未保存的分享草稿' })))
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function(key, value) {
        if (key === 'md2card_editor_state') throw new DOMException('模拟空间不足', 'QuotaExceededError')
        return original.call(this, key, value)
      }
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.markdown-card-body')
    await new Promise(done => setTimeout(done, 2000))
    assert.ok(new URL(page.url()).searchParams.has('s'), '保存失败时需要保留分享链接')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.markdown-card-body')
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /尚未保存的分享草稿/)
  } finally { await browser.close() }
})

test('移动端损坏草稿提示不会挤出页面', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', '{"markdown":'))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[role="alert"]')
    const box = await page.$eval('[role="alert"]', node => {
      const rect = node.getBoundingClientRect()
      return { left: rect.left, right: rect.right, width: window.innerWidth }
    })
    assert.ok(box.left >= 0 && box.right <= box.width, '提示及备份按钮应位于屏幕内')
  } finally { await browser.close() }
})

test('无效分享数据不会覆盖本地草稿或使编辑器崩溃', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { default: LZString } = await import('lz-string')
  url.searchParams.set('s', LZString.compressToEncodedURIComponent(JSON.stringify({ markdown: 42 })))
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '有效本地草稿' })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.markdown-card-body', { timeout: 8000 })
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /有效本地草稿/)
    assert.ok(new URL(page.url()).searchParams.has('s'))
  } finally { await browser.close() }
})

test('错误的嵌套设置不应导致草稿被覆盖', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    const raw = JSON.stringify({ markdown: '需要保留', logo: null })
    await page.evaluateOnNewDocument(source => localStorage.setItem('md2card_editor_state', source), raw)
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.body.textContent.includes('本地草稿无法读取'), { timeout: 8000 })
    await new Promise(done => setTimeout(done, 2000))
    assert.equal(await page.evaluate(() => localStorage.getItem('md2card_editor_state')), raw)
  } finally { await browser.close() }
})

test('旧草稿缺失部分嵌套设置时补充默认值', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '旧版内容', logo: { size: 40 }, watermark: { enabled: false } })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.markdown-card-body')
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /旧版内容/)
    assert.equal(await page.evaluate(() => document.body.textContent.includes('本地草稿无法读取')), false)
  } finally { await browser.close() }
})
