// 验证文档操作与导出设置分区，切换分区不会丢失输入。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url = process.env.MD2CARD_TEST_URL, executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('文档、样式和导出功能位于独立分区', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: 'shell' })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1500, height: 1000 })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForSelector('#documents')
    assert.equal(await page.$eval('#local-documents', el => el.closest('section')?.querySelector('button[aria-controls]')?.textContent.trim()), '文档与备份')
    assert.equal(await page.$eval('[aria-label="应用样式预设"]', el => el.closest('section')?.querySelector('button[aria-controls]')?.textContent.trim()), '外观')
    assert.equal(await page.$eval('[aria-label="导出页码"]', el => el.closest('section')?.querySelector('button[aria-controls]')?.textContent.trim()), '导出')
    await page.click('button[aria-controls="documents"]')
    assert.equal(await page.$eval('button[aria-controls="documents"]', el => el.getAttribute('aria-expanded')), 'true')
    await page.click('button[aria-label="切换文档大纲"]')
    await page.waitForSelector('nav[aria-label="文档大纲"] button')
    await page.click('nav[aria-label="文档大纲"] button')
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('cm-content')), true)
  } finally { await browser.close() }
})
