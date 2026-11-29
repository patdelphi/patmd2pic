// 单卡样式在预览和导出 DOM 中一致，且不影响其他页。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL
test('单卡主题和页眉只应用于选定页面', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => {
      if (!sessionStorage.getItem('card-test-init')) {
        sessionStorage.setItem('card-test-init', '1')
        localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 甲\n\n===\n\n# 乙', splitMode: true }))
      }
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 2)
    await page.evaluate(() => [...document.querySelectorAll('summary')].find(node => node.textContent === '本张卡片样式')?.click())
    await page.select('select[aria-label="第 1 张主题"]', 'blueprint-grid')
    await page.type('input[aria-label="第 1 张页眉"]', 'OnlyFirst')
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root')[0]?.textContent.includes('OnlyFirst'))
    const cards = await page.$$eval('.card-export-root', nodes => nodes.map(node => ({ text: node.textContent, color: node.style.getPropertyValue('--card-bg') })))
    assert.match(cards[0].text, /OnlyFirst/)
    assert.doesNotMatch(cards[1].text, /OnlyFirst/)
    assert.notEqual(cards[0].color, cards[1].color)
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('md2card_editor_state')).cardOverrides?.length === 1)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelector('.card-export-root')?.textContent.includes('OnlyFirst'))
  } finally { await browser.close() }
})
