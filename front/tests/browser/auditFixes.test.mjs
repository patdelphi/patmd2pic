// 验证审查发现的导出时序、签名图片和 AI 设置恢复。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('输入后预览尚未同步时不导出旧卡片', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# BEFORE', autoPagination: false, splitMode: false, hideOverflow: false })))
    await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.card-export-root')
    await page.focus('.cm-content'); await page.keyboard.press('End'); await page.keyboard.type('NEW')
    await page.evaluate(() => document.querySelector('[aria-label="下载这张卡片"]').click())
    await page.waitForFunction(() => document.body.textContent.includes('预览尚未更新'), { timeout: 3000 })
    await page.waitForFunction(() => document.querySelector('.card-export-root')?.textContent.includes('BEFORENEW'))
  } finally { await browser.close() }
})

test('签名图片地址在捕获时不被追加参数', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); const requests = []; await page.setRequestInterception(true)
    page.on('request', request => { const u = new URL(request.url()); if (u.pathname === '/signed-audit') { requests.push(u.search); if ([...u.searchParams.keys()].some(key => key !== 'sig')) void request.respond({ status: 403, body: 'bad signature' }); else void request.respond({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="red"/></svg>' }) } else void request.continue() })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const color = await page.evaluate(async () => {
      const root = document.createElement('div'); root.className='card-full-height'; Object.assign(root.style,{width:'50px',height:'50px'}); root.innerHTML='<div class="markdown-card-body"><img src="/signed-audit?sig=abc" style="display:block;width:50px;height:50px"></div>'; document.body.appendChild(root)
      await root.querySelector('img').decode(); const { exportNodeToPng } = await import('/src/export/exportPng.ts'); const { exportNodeToJpeg } = await import('/src/export/exportJpeg.ts'); const { exportNodeToSvg } = await import('/src/export/exportSvg.ts'); const image = new Image(); image.src = await exportNodeToPng(root,1); await image.decode(); await exportNodeToJpeg(root,1); await exportNodeToSvg(root)
      const canvas=document.createElement('canvas');canvas.width=50;canvas.height=50;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);return [...ctx.getImageData(25,25,1,1).data]
    })
    assert.deepEqual(color,[255,0,0,255]); assert.ok(requests.every(query => query === '?sig=abc'))
  } finally { await browser.close() }
})

test('异常 AI 配置不会使编辑器崩溃', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    for (const [key, value] of [['md2card_ai_templates','[]'], ['md2card_provider','old-provider'], ['md2card_ai_templates','{bad']]) {
      const context = await browser.createBrowserContext(); const page = await context.newPage()
      try {
        await page.evaluateOnNewDocument(({key,value}) => localStorage.setItem(key,value), {key,value})
        await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.click('button[title="AI 生成 ⌘⇧A"]')
        await page.waitForSelector('#ai-question'); await new Promise(resolve => setTimeout(resolve, 300))
        assert.equal(await page.evaluate(() => document.body.textContent.includes('页面出了点问题')), false, key)
        assert.equal(await page.evaluate(key => localStorage.getItem(key), key), value, '不应静默覆盖原设置')
      } finally { await context.close() }
    }
  } finally { await browser.close() }
})


test('输入后预览未同步时整体导出也不会下载旧内容', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# BEFORE', autoPagination: false, splitMode: false, hideOverflow: false })))
    await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.card-export-root')
    await page.focus('.cm-content'); await page.keyboard.press('End'); await page.keyboard.type('NEW')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('下载 PNG')).click())
    await page.waitForFunction(() => document.body.textContent.includes('预览尚未更新'), { timeout: 3000 })
    await page.waitForFunction(() => document.querySelector('.card-export-root')?.textContent.includes('BEFORENEW'))
  } finally { await browser.close() }
})
