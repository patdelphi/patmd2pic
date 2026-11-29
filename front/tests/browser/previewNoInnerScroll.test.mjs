// 验证分页与全文预览只由外层预览区滚动。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const appUrl = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('手动卡片内容过长时自动增高，正文完整且可导出', { skip: !(appUrl && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 起点\n\n' + '长正文测试。\n\n'.repeat(30) + '结束标记', cardWidth: 440, cardHeight: 300, autoPagination: false, splitMode: false, fullHeight: false, hideOverflow: false })))
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root .markdown-card-body')
    const result = await page.evaluate(async () => {
      const card = document.querySelector('.card-export-root'); const body = card.querySelector('.markdown-card-body'); const area = body.parentElement
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const image = new Image(); image.src = await exportNodeToPng(card, 1); await image.decode()
      return { overflow: getComputedStyle(area).overflowY, height: card.offsetHeight, imageHeight: image.height, bottom: body.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom, text: body.textContent }
    })
    assert.notEqual(result.overflow, 'auto'); assert.notEqual(result.overflow, 'scroll')
    assert.ok(result.height > 300 && result.bottom && result.text.includes('结束标记'))
    assert.equal(result.height, result.imageHeight)
  } finally { await browser.close() }
})


test('手动拆分的不同高度卡片按实际高度导出 PDF', { skip: !(appUrl && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 短页\n\n===\n\n# 长页\n\n' + '长内容\n\n'.repeat(35), cardWidth: 440, cardHeight: 300, autoPagination: false, splitMode: true, hideOverflow: false })))
    const folder = await mkdtemp(join(tmpdir(), 'md2card-variable-pdf-'))
    const cdp = await page.createCDPSession(); await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 2)
    const heights = await page.$$eval('.card-export-root', cards => cards.map(card => card.offsetHeight))
    await page.evaluate(async () => { const { exportCardsToPdf } = await import('/src/export/exportPdf.ts'); await exportCardsToPdf([...document.querySelectorAll('.card-export-root')], 440, 300, 1, 'pages.pdf') })
    for (let i = 0; i < 100 && !(await readdir(folder)).includes('pages.pdf'); i++) await new Promise(resolve => setTimeout(resolve, 100))
    const info = execFileSync('pdfinfo', ['-f', '1', '-l', '2', join(folder, 'pages.pdf')], { encoding: 'utf8' })
    const pageHeights = [...info.matchAll(/Page\s+\d+ size:\s+[\d.]+ x ([\d.]+)/g)].map(match => Number(match[1]))
    assert.equal(pageHeights.length, 2); assert.ok(heights[1] > heights[0]); assert.ok(pageHeights[1] > pageHeights[0])
  } finally { await browser.close() }
})
