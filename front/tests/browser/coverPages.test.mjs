// 独立封面和结束页插入后均参与预览。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL
test('添加封面和结束页不丢失正文', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    page.on('dialog', dialog => void dialog.accept(dialog.type() === 'prompt' ? '示例标题' : undefined))
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 原正文', splitMode: true })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '添加封面').click())
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 2)
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '添加结束页').click())
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 3)
    const text = await page.$$eval('.markdown-card-body', nodes => nodes.map(node => node.textContent))
    assert.match(text[0], /示例标题/); assert.match(text[1], /原正文/); assert.match(text[2], /示例标题/)
  } finally { await browser.close() }
})
