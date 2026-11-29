// 验证公式在真实网页预览中渲染，且可生成具有正确尺寸的 PNG。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('公式预览与 PNG 导出', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '# 公式\n\n行内 $x^2$\n\n$$\ny=2\n$$', cardWidth: 440, cardHeight: 733,
      lockRatio35: false, autoPagination: false, splitMode: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root .katex-display')
    const result = await page.evaluate(async () => {
      const card = document.querySelector('.card-export-root')
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const image = new Image()
      image.src = await exportNodeToPng(card, 1)
      await image.decode()
      const formulas = [...card.querySelectorAll('.katex')]
      formulas.forEach((formula) => { formula.style.visibility = 'hidden' })
      const hidden = new Image()
      hidden.src = await exportNodeToPng(card, 1)
      await hidden.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const visiblePixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(hidden, 0, 0)
      const hiddenPixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      let changed = 0
      for (let i = 0; i < visiblePixels.length; i += 4) {
        if (visiblePixels[i] !== hiddenPixels[i] || visiblePixels[i + 1] !== hiddenPixels[i + 1] || visiblePixels[i + 2] !== hiddenPixels[i + 2]) changed++
      }
      return { width: image.naturalWidth, height: image.naturalHeight, formulas: formulas.length, changed }
    })
    assert.equal(result.width, 440)
    assert.equal(result.height, 733)
    assert.equal(result.formulas, 2)
    assert.ok(result.changed > 25, 'PNG 应包含公式像素')
  } finally {
    await browser.close()
  }
})
