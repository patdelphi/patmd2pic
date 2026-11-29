// 用真实 Markdown 和浏览器验证编辑器换行、字体及表格预览。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE
const sample = process.env.MD2CARD_SAMPLE_PATH

test('原始文档的表格完整渲染，编辑器换行开关生效', { skip: !(url && executablePath && sample), timeout: 60000 }, async () => {
  const markdown = await readFile(sample, 'utf8')
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1600, height: 1200 })
    await page.evaluateOnNewDocument(markdown => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown, fullHeight: true, cardWidth: 440, previewZoom: 1, logo: { dataUrl: null } })), markdown)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForSelector('.card-full-height table tbody tr', { timeout: 30000 })
    const rows = await page.$$eval('.card-full-height table tbody tr', nodes => nodes.map(node => node.textContent))
    assert.equal(rows.length, 4, JSON.stringify(rows.map(row => row.slice(0, 30))))
    for (const value of ['Anthropic', '存储芯片', '现货算力', '通用机器人']) assert.ok(rows.some(row => row.includes(value)), value)
    const families = await page.evaluate(() => {
      const card = document.querySelector('.card-full-height'); card.style.setProperty('--body-font', 'YouYuan')
      return ['p', 'li', 'td'].map(selector => getComputedStyle(card.querySelector(selector)).fontFamily)
    })
    assert.ok(families.every(family => family.includes('YouYuan')), JSON.stringify(families))
    const exported = await page.evaluate(async () => {
      const card = document.querySelector('.card-full-height')
      const table = card.querySelector('table')
      const bad = [...card.querySelectorAll('.markdown-card-body, .markdown-card-body pre, .markdown-card-body table, .markdown-card-body table *')].filter(x => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1).map(x => [x.tagName,x.clientWidth,x.scrollWidth,x.textContent.slice(0,35)])
      if (bad.length) throw new Error(JSON.stringify(bad))
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const image = new Image(); image.src = await exportNodeToPng(card, 1); await image.decode()
      return { fits: table.scrollWidth <= table.clientWidth + 1, height: image.height, cardHeight: card.offsetHeight }
    })
    assert.equal(exported.fits, true)
    assert.equal(exported.height, exported.cardHeight)
    const checkbox = await page.$('input[type=checkbox][aria-label="编辑器自动换行"]')
    assert.ok(checkbox)
    assert.ok(['pre-wrap', 'break-spaces'].includes(await page.$eval('.cm-content', node => getComputedStyle(node).whiteSpace)))
    await checkbox.click()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.cm-content')).whiteSpace === 'pre')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.cm-content')
    assert.equal(await page.$eval('input[aria-label="编辑器自动换行"]', node => node.checked), false)
    assert.equal(await page.evaluate(() => localStorage.getItem('md2card_editor_line_wrap')), 'false')
    const widths = await page.evaluate(() => {
      const canvas=document.createElement('canvas'); const ctx=canvas.getContext('2d');
      ctx.font='32px "Microsoft YaHei"'; ctx.fillText('圆体字体测试', 0, 40); const a=canvas.toDataURL()
      ctx.clearRect(0,0,canvas.width,canvas.height); ctx.font='32px "YouYuan"'; ctx.fillText('圆体字体测试',0,40); const b=canvas.toDataURL()
      return [a===b,document.fonts.check('32px "YouYuan"')]
    })
    assert.equal(widths[1], true)
    assert.equal(widths[0], false, '测试机器上的圆体应与黑体使用不同字体')
  } finally { await browser.close() }
})
