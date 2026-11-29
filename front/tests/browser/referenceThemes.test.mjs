// 使用参考 Markdown 检查六种主题的全文预览和 PNG 导出。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const appUrl = process.env.MD2CARD_TEST_URL
const samplePath = process.env.MD2CARD_SAMPLE_PATH
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('六种主题的全文内容可以预览并导出', { skip: !(appUrl && samplePath && executablePath), timeout: 180000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const markdown = (await readFile(samplePath, 'utf8')).replace('https://via.placeholder.com/600x150.png?text=Markdown+Image+Preview', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=')
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    for (const theme of ['apple-memo', 'ink-paper', 'report-notebook', 'orange-business', 'blue-modern', 'dream-gradient']) {
      const page = await browser.newPage()
      try {
        await page.setRequestInterception(true)
        page.on('request', req => { const target = new URL(req.url()); if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void req.continue(); else void req.abort() })
        await page.evaluateOnNewDocument(({ markdown, theme }) => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown, cardThemeId: theme, fullHeight: true, cardWidth: 440, logo: { dataUrl: null } })), { markdown, theme })
        await page.goto(url.href, { waitUntil: 'domcontentloaded' })
        await page.waitForSelector(`.card-${theme}.card-full-height`, { timeout: 30000 })
        await page.waitForSelector('.card-full-height .katex', { timeout: 30000 })
        await page.waitForSelector('.card-full-height [data-diagram-state="ready"]', { timeout: 30000 })
        const result = await page.evaluate(async () => {
          const node = document.querySelector('.card-full-height')
          const { exportNodeToPng } = await import('/src/export/exportPng.ts')
          const png = new Image(); png.src = await exportNodeToPng(node, 1); await png.decode()
          return { width: png.naturalWidth, height: png.naturalHeight, cardHeight: node.offsetHeight, hasEnd: node.textContent.includes('甘特图') }
        })
        assert.equal(result.width, 440, theme)
        assert.equal(result.height, result.cardHeight, theme)
        assert.ok(result.height > 1000 && result.hasEnd, theme)
      } finally { await page.close() }
    }
  } finally { await browser.close() }
})
