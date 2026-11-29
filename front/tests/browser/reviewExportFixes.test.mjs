// 验证固定卡片溢出保护和带参数网络图片的连续导出。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('固定卡片正文溢出时提示并阻止单卡导出', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 标题\n\n' + '文本\n\n'.repeat(70), cardWidth: 440, cardHeight: 300, autoPagination: false, splitMode: false, hideOverflow: true })))
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')].some(n => n.textContent.includes('内容超出卡片')))
    assert.equal(await page.$eval('[aria-label="下载这张卡片"]', n => n.disabled), true)
    const error = await page.evaluate(async () => { try { const { exportNodeToPng } = await import('/src/export/exportPng.ts'); await exportNodeToPng(document.querySelector('.card-export-root'), 1); return '' } catch (e) { return e.message } })
    assert.match(error, /超出/)
  } finally { await browser.close() }
})

test('连续导出不同查询参数的图片不会错图', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); await page.setRequestInterception(true)
    page.on('request', request => { const u = new URL(request.url()); if (u.pathname === '/review-fixture') { const color = u.searchParams.get('c') === 'red' ? 'red' : 'blue'; void request.respond({ status: 200, contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="${color}"/></svg>` }) } else void request.continue() })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const colors = await page.evaluate(async () => {
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      async function capture(color) {
        const root = document.createElement('div'); root.className = 'card-full-height'; root.style.width='50px'; root.style.height='50px'
        root.innerHTML = `<div class="markdown-card-body"><img src="/review-fixture?c=${color}" style="display:block;width:50px;height:50px"></div>`
        document.body.appendChild(root); await root.querySelector('img').decode()
        const image = new Image(); image.src = await exportNodeToPng(root, 1); await image.decode()
        const canvas = document.createElement('canvas'); canvas.width=50; canvas.height=50; const context=canvas.getContext('2d'); context.drawImage(image, 0, 0)
        const result = [...context.getImageData(25,25,1,1).data]; root.remove(); return result
      }
      return [await capture('red'), await capture('blue')]
    })
    assert.deepEqual(colors, [[255,0,0,255], [0,0,255,255]])
  } finally { await browser.close() }
})
