// 验证本地图片经文件选择进入 Markdown、预览并实际写入 PNG。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('本地图片导入、预览和 PNG 导出', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => {
      if (sessionStorage.getItem('image-test-initialized')) return
      sessionStorage.setItem('image-test-initialized', '1')
      localStorage.setItem('md2card_editor_state', JSON.stringify({
        markdown: '# 图片\n\n', cardWidth: 440, cardHeight: 733, lockRatio35: false,
        autoPagination: false, splitMode: false,
        logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
      }))
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('input[type="file"][accept="image/*"]')
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 40; canvas.height = 40
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, 40, 40)
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
      const file = new File([blob], 'red.png', { type: 'image/png' })
      const transfer = new DataTransfer()
      transfer.items.add(file)
      const input = document.querySelector('input[type="file"][accept="image/*"]')
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await page.waitForSelector('.card-export-root .markdown-card-body img')
    await page.waitForFunction(() => {
      const raw = localStorage.getItem('md2card_editor_state')
      return raw && JSON.parse(raw).markdown.includes('data:image/png')
    })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root .markdown-card-body img')
    const result = await page.evaluate(async () => {
      const card = document.querySelector('.card-export-root')
      const source = card.querySelector('.markdown-card-body img')
      await source.decode()
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const image = new Image()
      image.src = await exportNodeToPng(card, 1)
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let red = 0
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 220 && pixels[i + 1] < 40 && pixels[i + 2] < 40) red++
      return { source: source.src.startsWith('data:image/png'), red }
    })
    assert.equal(result.source, true)
    assert.ok(result.red > 500, '导出图中应保留导入的红色图片')
  } finally {
    await browser.close()
  }
})

test('远程图片缺少 CORS 时导出明确报错', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === 'http://127.0.0.1:59431') void request.respond({ status: 200, contentType: 'image/png', body: pixel })
      else if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '![远程图片](http://127.0.0.1:59431/red.png)', autoPagination: false, splitMode: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root .markdown-card-body img')
    await page.$eval('.card-export-root .markdown-card-body img', image => image.decode())
    const message = await page.evaluate(async () => {
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      try { await exportNodeToPng(document.querySelector('.card-export-root'), 1); return '' }
      catch (error) { return error.message }
    })
    assert.match(message, /跨域/)
  } finally { await browser.close() }
})

test('远程图片允许 CORS 时可正常导出', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === 'http://127.0.0.1:59431') void request.respond({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: pixel })
      else if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '![远程图片](http://127.0.0.1:59431/red.png)', autoPagination: false, splitMode: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root .markdown-card-body img')
    const result = await page.evaluate(async () => {
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      return (await exportNodeToPng(document.querySelector('.card-export-root'), 1)).startsWith('data:image/png')
    })
    assert.equal(result, true)
  } finally { await browser.close() }
})
