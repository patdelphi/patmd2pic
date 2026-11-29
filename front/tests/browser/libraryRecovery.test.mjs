// 损坏的文档库可备份并在用户确认后恢复使用。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('文档库损坏时提供备份和恢复操作', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_document_library_v1', '{bad'))
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-library-recovery]')
    assert.ok(await page.$('[data-library-backup]'))
    page.on('dialog', dialog => dialog.accept())
    await page.click('[data-library-reset]')
    await page.waitForFunction(() => !document.querySelector('[data-library-recovery]'))
    const data = await page.evaluate(() => JSON.parse(localStorage.getItem('md2card_document_library_v1')))
    assert.equal(data.version, 1)
  } finally { await browser.close() }
})
