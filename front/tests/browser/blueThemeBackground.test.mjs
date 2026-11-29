// 比较蓝青主题的真实预览截图与用户下载的全文 PNG，防止边框渐变铺满正文。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const appUrl = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('蓝青主题全文 PNG 背景与预览一致', { skip: !(appUrl && executablePath), timeout: 90000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')
    await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 1 })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 样例\n\n' + Array.from({ length: 20 }, (_, i) => `第 ${i + 1} 段正文。`).join('\n\n'), cardThemeId: 'blue-modern', backgroundId: 'none', lightOverlayId: 'none', fullHeight: true, cardWidth: 440, previewZoom: 1, exportScale: 1, logo: { dataUrl: null } })))
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
    const code = process.env.MD2CARD_TEST_AUTH_CODE
    if (await page.$('#code')) { assert.ok(code, '需要测试授权码'); await page.type('#code', code); await page.click('#login button') }
    await page.waitForSelector('.card-blue-modern.card-full-height', { timeout: 30000 })
    await page.evaluate(() => document.fonts.ready)
    const card = await page.$('.card-export-root')
    const preview = await card.screenshot({ encoding: 'base64' })
    const folder = await mkdtemp(join(tmpdir(), 'md2pic-background-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载 PNG')).click())
    let output
    for (let i = 0; i < 150; i++) { const name = (await readdir(folder)).find(file => file.endsWith('.png')); if (name) { output = join(folder, name); break }; await new Promise(resolve => setTimeout(resolve, 100)) }
    assert.ok(output, '未下载 PNG')
    const exported = (await readFile(output)).toString('base64')
    const result = await page.evaluate(async ({ preview, exported }) => {
      const images = await Promise.all([preview, exported].map(async data => { const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode(); return image }))
      const [a, b] = images; const canvas = document.createElement('canvas'); canvas.width = a.naturalWidth; canvas.height = a.naturalHeight; const ctx = canvas.getContext('2d')
      const pixels = images.map(image => { ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height); return ctx.getImageData(0, 0, canvas.width, canvas.height).data })
      let close = 0; for (let i = 0; i < pixels[0].length; i += 4) if ([0, 1, 2].every(j => Math.abs(pixels[0][i + j] - pixels[1][i + j]) < 20)) close++
      return { preview: [a.naturalWidth, a.naturalHeight], exported: [b.naturalWidth, b.naturalHeight], ratio: close / (canvas.width * canvas.height) }
    }, { preview, exported })
    assert.deepEqual(result.exported, result.preview)
    assert.ok(result.ratio > 0.95, `预览与导出的像素一致率 ${result.ratio}`)
  } finally { await browser.close() }
})
