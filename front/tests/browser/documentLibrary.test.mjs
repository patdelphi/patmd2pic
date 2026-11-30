// 验证本地文档切换、复制和版本恢复。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('文档切换和历史恢复保留正文', { skip: !appUrl, timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: process.env.MD2CARD_BROWSER_EXECUTABLE ? 'shell' : true, ...(process.env.MD2CARD_BROWSER_EXECUTABLE ? { executablePath: process.env.MD2CARD_BROWSER_EXECUTABLE } : {}) })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1500, height: 1000 })
    page.on('dialog', dialog => void dialog.accept(dialog.type() === 'prompt' ? '副本' : undefined))
    await page.evaluateOnNewDocument(() => {
      if (!sessionStorage.getItem('test-init')) {
        sessionStorage.setItem('test-init', '1')
        localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 文档甲' }))
      }
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForSelector('button[aria-controls="documents"]')
    await page.click('button[aria-controls="documents"]')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '复制').click())
    await page.waitForFunction(() => document.querySelector('#local-documents')?.options.length === 2)
    await page.click('.cm-content')
    await page.keyboard.press('End')
    await page.keyboard.type(' recent')
    await page.select('#local-documents', 'initial')
    await page.waitForFunction(() => document.querySelector('.markdown-card-body')?.textContent.includes('文档甲'))
    const copyId = await page.$eval('#local-documents', node => node.options[1].value)
    await page.select('#local-documents', copyId)
    await page.waitForFunction(() => document.querySelector('.markdown-card-body')?.textContent.includes('recent'))
    await page.select('#local-documents', 'initial')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '保存历史版本').click())
    assert.equal(await page.$eval('select[aria-label="恢复历史版本"]', node => node.options.length), 2)
    await page.select('select[aria-label="恢复历史版本"]', '1')
    assert.match(await page.$eval('[aria-label="历史正文对照"]', node => node.value), /文档甲/)
    assert.match(await page.$eval('[aria-label="当前正文对照"]', node => node.value), /文档甲/)
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '恢复选中版本').click())
    await page.waitForFunction(() => document.querySelector('select[aria-label="恢复历史版本"]')?.options.length === 3)
    await page.evaluate(() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function(key, value) {
        if (key === 'md2card_document_library_v1') throw new DOMException('模拟存储空间不足', 'QuotaExceededError')
        return original.call(this, key, value)
      }
    })
    await page.select('#local-documents', copyId)
    await page.waitForFunction(() => document.body.textContent.includes('本地存储失败'))
    assert.equal(await page.$eval('#local-documents', node => node.value), 'initial')
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /文档甲/)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelector('#local-documents')?.options.length === 2)
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /文档甲/)
  } finally { await browser.close() }
})
