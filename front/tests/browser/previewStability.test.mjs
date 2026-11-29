// 检查旧水印迁移与缩放后预览的滚动布局。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('旧站点水印不显示，长图预览位置保持稳定', { skip: !(appUrl && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1200, height: 700 })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 标题\n\n' + '长段落测试。\n\n'.repeat(90), fullHeight: true, cardWidth: 640, watermark: { enabled: true, text: 'power by mdcard.cn', position: 'bottom-left' } })))
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-full-height')
    await new Promise(resolve => setTimeout(resolve, 1200))
    const first = await page.$eval('.card-full-height', n => ({ x: n.getBoundingClientRect().x, y: n.getBoundingClientRect().y, width: n.getBoundingClientRect().width, text: n.textContent, overflow: getComputedStyle(n).overflowY }))
    await new Promise(resolve => setTimeout(resolve, 800))
    const second = await page.$eval('.card-full-height', n => ({ x: n.getBoundingClientRect().x, y: n.getBoundingClientRect().y, width: n.getBoundingClientRect().width }))
    assert.ok(!first.text.includes('power by mdcard.cn'))
    assert.equal(first.overflow, 'hidden')
    assert.ok(Math.abs(first.x-second.x) < 1 && Math.abs(first.y-second.y) < 1 && Math.abs(first.width-second.width) < 1)
    assert.equal(await page.$('#mdcard-watermark'), null)
  } finally { await browser.close() }
})
