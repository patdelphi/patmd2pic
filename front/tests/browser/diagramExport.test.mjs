// 真实浏览器验证 Mermaid、ECharts 在预览和 PNG 导出中的可用性。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('图表渲染完成后参与 PNG 导出', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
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
    const markdown = '```mermaid\ngraph TD\nA[开始] --> B[结束]\n```\n\n```echarts\n{"animation":true,"color":["#ff0000"],"xAxis":{"type":"category","data":["A","B"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[1,2]}]}\n```'
    await page.evaluateOnNewDocument((source) => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: source, cardWidth: 440, cardHeight: 1000, lockRatio35: false,
      autoPagination: true, splitMode: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })), markdown)
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root [data-diagram-kind="mermaid"] svg', { timeout: 30000 })
    await page.waitForSelector('.card-export-root [data-diagram-kind="echarts"] svg', { timeout: 30000 })
    const result = await page.evaluate(async () => {
      const card = document.querySelector('.card-export-root')
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const { exportNodeToJpeg } = await import('/src/export/exportJpeg.ts')
      const image = new Image()
      image.src = await exportNodeToPng(card, 1)
      await image.decode()
      const diagrams = [...card.querySelectorAll('[data-diagram-kind] svg')]
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const visiblePixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      let redPixels = 0
      for (let i = 0; i < visiblePixels.length; i += 4) {
        if (visiblePixels[i] > 220 && visiblePixels[i + 1] < 40 && visiblePixels[i + 2] < 40) redPixels++
      }
      const jpeg = new Image()
      jpeg.src = await exportNodeToJpeg(card, 1)
      await jpeg.decode()
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(jpeg, 0, 0)
      const jpegPixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      let jpegRedPixels = 0
      for (let i = 0; i < jpegPixels.length; i += 4) {
        if (jpegPixels[i] > 200 && jpegPixels[i + 1] < 60 && jpegPixels[i + 2] < 60) jpegRedPixels++
      }
      const changes = []
      for (const diagram of diagrams) {
        diagram.style.visibility = 'hidden'
        const hidden = new Image()
        hidden.src = await exportNodeToPng(card, 1)
        await hidden.decode()
        diagram.style.visibility = ''
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.drawImage(hidden, 0, 0)
        const hiddenPixels = context.getImageData(0, 0, canvas.width, canvas.height).data
        let changed = 0
        for (let i = 0; i < visiblePixels.length; i += 4) {
          if (visiblePixels[i] !== hiddenPixels[i] || visiblePixels[i + 1] !== hiddenPixels[i + 1] || visiblePixels[i + 2] !== hiddenPixels[i + 2]) changed++
        }
        changes.push(changed)
      }
      return { width: image.naturalWidth, height: image.naturalHeight, diagrams: diagrams.length, changes, redPixels, jpegRedPixels }
    })
    assert.equal(result.width, 440)
    assert.equal(result.height, 1000)
    assert.equal(result.diagrams, 2)
    assert.ok(result.changes.every(count => count > 100), 'PNG 应分别包含每个图表的像素')
    assert.ok(result.redPixels > 200, 'PNG 应包含 ECharts 柱形，而不只是坐标轴')
    assert.ok(result.jpegRedPixels > 200, 'JPG 应包含 ECharts 柱形')
  } finally {
    await browser.close()
  }
})

test('无效图表保留源码并给出错误提示', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '```mermaid\nnot a valid diagram\n```\n\n```echarts\nnot json\n```',
      autoPagination: false, splitMode: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-diagram-kind="mermaid"][data-diagram-state="error"]')
    await page.waitForSelector('[data-diagram-kind="echarts"][data-diagram-state="error"]')
    const errors = await page.$$eval('.card-export-root [data-diagram-state="error"]', nodes => nodes.map(node => node.textContent))
    assert.ok(errors.some(text => text.includes('not a valid diagram')))
    assert.ok(errors.some(text => text.includes('not json')))
  } finally {
    await browser.close()
  }
})

test('Mermaid 标签中的脚本事件不执行', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => {
      window.__diagramXss = false
      localStorage.setItem('md2card_editor_state', JSON.stringify({
        markdown: '```mermaid\ngraph TD\nA["<img src=x onerror=window.__diagramXss=true>"]\n```',
        autoPagination: false, splitMode: false,
        logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
      }))
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-diagram-kind="mermaid"][data-diagram-state="ready"]')
    assert.equal(await page.evaluate(() => window.__diagramXss), false)
    const unsafe = await page.$$eval('[data-diagram-kind="mermaid"] [onerror]', nodes => nodes.length)
    assert.equal(unsafe, 0)
  } finally { await browser.close() }
})

test('ECharts 文本中的 HTML 事件不会执行', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
    const option = { title: { text: '<img src=x onerror=window.__chartXss=true>' }, series: [{ type: 'pie', data: [1, 2] }] }
    await page.evaluateOnNewDocument(option => {
      window.__chartXss = false
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '```echarts\n' + JSON.stringify(option) + '\n```', autoPagination: false, splitMode: false }))
    }, option)
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-diagram-kind="echarts"][data-diagram-state="ready"] svg')
    assert.equal(await page.evaluate(() => window.__chartXss), false)
    assert.equal(await page.$$eval('[data-diagram-kind="echarts"] [onerror]', nodes => nodes.length), 0)
  } finally { await browser.close() }
})
