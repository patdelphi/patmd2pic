// 对比实际预览截图与导出 PNG 的像素，允许浏览器抗锯齿差异。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('富内容预览和 PNG 导出的主要像素一致', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 1 })
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '# 对比\n\n文字 $x^2$\n\n```mermaid\ngraph LR\nA[输入] --> B[输出]\n```\n\n```echarts\n{"color":["#ff0000"],"xAxis":{"type":"category","data":["甲","乙"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[2,5]}]}\n```',
      cardWidth: 440, cardHeight: 733, lockRatio35: false, autoPagination: false, splitMode: false, previewZoom: 1,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-diagram-kind="mermaid"][data-diagram-state="ready"] svg')
    await page.waitForSelector('[data-diagram-kind="echarts"][data-diagram-state="ready"] svg')
    await page.evaluate(() => document.fonts.ready)
    const card = await page.$('.card-export-root')
    const screenshot = await card.screenshot({ encoding: 'base64' })
    const result = await page.evaluate(async screenshot => {
      const root = document.querySelector('.card-export-root')
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const preview = new Image(); preview.src = `data:image/png;base64,${screenshot}`; await preview.decode()
      const exported = new Image(); exported.src = await exportNodeToPng(root, 1); await exported.decode()
      const canvas = document.createElement('canvas'); canvas.width = 440; canvas.height = 733
      const ctx = canvas.getContext('2d')
      ctx.drawImage(preview, 0, 0)
      const a = ctx.getImageData(0, 0, 440, 733).data
      ctx.clearRect(0, 0, 440, 733); ctx.drawImage(exported, 0, 0)
      const b = ctx.getImageData(0, 0, 440, 733).data
      let close = 0
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) < 20 && Math.abs(a[i + 1] - b[i + 1]) < 20 && Math.abs(a[i + 2] - b[i + 2]) < 20) close++
      }
      return { preview: [preview.naturalWidth, preview.naturalHeight], exported: [exported.naturalWidth, exported.naturalHeight], ratio: close / (440 * 733) }
    }, screenshot)
    assert.deepEqual(result.preview, [440, 733])
    assert.deepEqual(result.exported, [440, 733])
    assert.ok(result.ratio > 0.95, `预览与导出匹配比例 ${result.ratio}`)
  } finally { await browser.close() }
})
