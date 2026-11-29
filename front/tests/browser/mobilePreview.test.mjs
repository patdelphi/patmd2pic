// 本地网页的移动端预览布局回归。需先启动应用并设置 MD2CARD_TEST_URL。
import { test } from 'node:test'
import assert from 'node:assert/strict'

const appUrl = process.env.MD2CARD_TEST_URL

test('移动端切换到设置时，导出卡片仍保持布局', { skip: appUrl ? false : '未设置本地测试地址' }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), '测试只允许连接本机服务')
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 })
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root')
    await page.evaluate(() => {
      const button = [...document.querySelectorAll('nav button')].find((node) => node.textContent?.includes('设置'))
      if (!button) throw new Error('未找到移动端设置按钮')
      button.click()
    })
    const rect = await page.$eval('.card-export-root', (node) => {
      const bounds = node.getBoundingClientRect()
      return { width: bounds.width, height: bounds.height }
    })
    assert.ok(rect.width > 0 && rect.height > 0, '设置面板打开后卡片必须保持可测量')
  } finally {
    await browser.close()
  }
})
