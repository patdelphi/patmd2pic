// 验证导出面板汇总图表错误并给出页码。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url = process.env.MD2CARD_TEST_URL, executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE
test('导出检查展示图表错误所在页', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: 'shell' })
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1500, height: 1000 })
    await page.evaluateOnNewDocument(() => { if (!sessionStorage.seed) { sessionStorage.seed = '1'; localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '```echarts\n不是 JSON\n```', fullHeight: true, logo: { dataUrl: null } })) } })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForSelector('[data-diagram-state="error"]')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent === '检查导出问题').click())
    await page.waitForFunction(() => document.body.textContent.includes('第 1 页：图表渲染失败'))
    assert.match(await page.$eval('[role="status"]', node => node.textContent), /第 1 页：图表渲染失败/)
    await page.evaluate(() => { HTMLElement.prototype.scrollIntoView = function () { this.setAttribute('data-test-scrolled', 'yes') } })
    await page.evaluate(() => [...document.querySelectorAll('[role="status"] button')].find(button => button.textContent.includes('图表渲染失败')).click())
    assert.equal(await page.$eval('.card-export-root', node => node.getAttribute('data-test-scrolled')), 'yes')
  } finally { await browser.close() }
})
