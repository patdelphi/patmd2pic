// 验证样式预设保留正文和分页设置。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL
test('保存并应用样式不会覆盖正文或关闭自动分页', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    page.on('dialog', dialog => void dialog.accept('我的样式'))
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 保留正文', autoPagination: true })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.markdown-card-body')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent === '保存样式预设').click())
    await page.waitForFunction(() => document.querySelector('select[aria-label="应用样式预设"]')?.options.length === 2)
    const id = await page.$eval('select[aria-label="应用样式预设"]', node => node.options[1].value)
    await page.select('select[aria-label="应用样式预设"]', id)
    await page.waitForFunction(() => document.querySelector('.markdown-card-body')?.textContent.includes('保留正文'))
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('md2card_editor_state')).autoPagination === true)
  } finally { await browser.close() }
})
