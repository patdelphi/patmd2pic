// 自动分页测量不能撑开网页根滚动区域。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('切换主题时屏幕外测量不产生根滚动条', { skip: !(url && executablePath), timeout: 60000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 700 })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 内容\n\n' + '分页文字。\n\n'.repeat(50), cardWidth: 440, cardHeight: 1600, lockRatio35: false, autoPagination: true, splitMode: false })))
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelector('.card-export-root') && !document.body.textContent.includes('正在自动分页'), { timeout: 45000 })
    const stats = await page.evaluate(async () => {
      const root = document.scrollingElement; const initial = { width: root.clientWidth, height: root.clientHeight, overflow: getComputedStyle(root).overflowY }
      let max = 0; let minWidth = Infinity; let count = 0; let running = true
      const sample = () => { max = Math.max(max, root.scrollHeight - root.clientHeight); minWidth = Math.min(minWidth, root.clientWidth); count++; if (running) requestAnimationFrame(sample) }
      requestAnimationFrame(sample); document.querySelector('button[title="水墨纸笺"]').click()
      await new Promise(resolve => setTimeout(resolve, 1600)); running = false
      return { initial, max, minWidth, count }
    })
    assert.equal(stats.initial.overflow, 'hidden', '编辑器页面不应产生根滚动条')
    assert.ok(stats.count > 5)
    assert.ok(stats.max <= 1, `根页面多出了 ${stats.max}px 竖向溢出`)
    assert.equal(stats.minWidth, stats.initial.width)
  } finally { await browser.close() }
})


test('离开编辑器后文档页面恢复正常页面滚动', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 700 })
    await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.cm-editor')
    await page.evaluate(() => { window.location.hash = '#/docs' })
    await page.waitForFunction(() => !document.documentElement.classList.contains('editor-workspace'))
    const result = await page.evaluate(() => ({ overflow: getComputedStyle(document.scrollingElement).overflowY, scrollable: document.scrollingElement.scrollHeight > document.scrollingElement.clientHeight }))
    assert.notEqual(result.overflow, 'hidden'); assert.equal(result.scrollable, true)
  } finally { await browser.close() }
})
