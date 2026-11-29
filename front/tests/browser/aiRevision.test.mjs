// 模拟 AI 响应，确认预览前不修改正文。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL
test('AI 结果需用户确认后才修改文档', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 原正文' }))
      localStorage.setItem('md2card_provider', 'openai')
      const original = window.fetch
      window.fetch = (url, options) => String(url).startsWith('/api/ai/generate')
        ? Promise.resolve(new Response(JSON.stringify({ text: '# AI 结果' }), { status: 200 }))
        : original(url, options)
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.click('button[title="AI 生成 ⌘⇧A"]')
    await page.type('#ai-question', '测试主题')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('生成并预览')).click())
    await page.waitForFunction(() => document.body.textContent.includes('生成结果预览'))
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /原正文/)
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent === '追加到文末').click())
    await page.waitForFunction(() => document.querySelector('.markdown-card-body')?.textContent.includes('AI 结果'))
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /原正文/)
  } finally { await browser.close() }
})

test('摘要读取当前正文，服务失败不会修改正文', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 待摘要正文' }))
      localStorage.setItem('md2card_provider', 'openai')
      const original = window.fetch
      window.fetch = (url, options) => {
        if (!String(url).startsWith('/api/ai/generate')) return original(url, options)
        window.__testBody = options.body
        return Promise.resolve(new Response(JSON.stringify({ error: '模拟服务失败' }), { status: 400 }))
      }
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.click('button[title="AI 生成 ⌘⇧A"]')
    await page.select('[role="dialog"] select', 'summary')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('生成并预览')).click())
    await page.waitForFunction(() => document.body.textContent.includes('模拟服务失败'))
    assert.match(await page.evaluate(() => window.__testBody), /待摘要正文/)
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /待摘要正文/)
    assert.equal(await page.evaluate(() => document.body.textContent.includes('生成结果预览')), false)
  } finally { await browser.close() }
})

test('请求进行中关闭对话框，迟到结果不能修改文档', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 原文' }))
      localStorage.setItem('md2card_provider', 'openai')
      const original = window.fetch
      window.fetch = (url, options) => {
        if (!String(url).startsWith('/api/ai/generate')) return original(url, options)
        return new Promise(resolve => { window.__resolveAi = () => resolve(new Response(JSON.stringify({ text: '迟到结果' }), { status: 200 })) })
      }
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.click('button[title="AI 生成 ⌘⇧A"]')
    await page.type('#ai-question', '主题')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('生成并预览')).click())
    await page.waitForFunction(() => typeof window.__resolveAi === 'function')
    await page.keyboard.press('Escape')
    await page.evaluate(() => window.__resolveAi())
    await page.click('button[title="AI 生成 ⌘⇧A"]')
    await new Promise(resolve => setTimeout(resolve, 300))
    assert.equal(await page.evaluate(() => document.body.textContent.includes('生成结果预览')), false)
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /原文/)
  } finally { await browser.close() }
})
