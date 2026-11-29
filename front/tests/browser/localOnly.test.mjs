// 检查本地工作台、模板及网络请求边界。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('本地草稿和模板可用，旧登录状态不会触发账号请求', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    const requests = []
    page.on('request', request => { if (/\/api\/(me|workspace|auth)|\/track/.test(request.url())) requests.push(request.url()) })
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('md2card.token', 'old-token')
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 本地草稿测试' }))
      localStorage.setItem('md2card_ai_templates', JSON.stringify([{ id: 'local-test', label: '本地模板', prompt: '本地提示词', builtin: false }]))
    })
    await page.goto(url.href, { waitUntil: 'networkidle0' })
    await page.waitForSelector('.markdown-card-body')
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /本地草稿测试/)
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].some(b => /^(登录|分享)$/.test(b.textContent.trim()))), false)
    await page.keyboard.down('Control'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyA'); await page.keyboard.up('Shift'); await page.keyboard.up('Control')
    await page.waitForFunction(() => document.body.textContent.includes('本地模板'))
    await new Promise(resolve => setTimeout(resolve, 1800))
    assert.deepEqual(requests, [])
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md2card_ai_templates'))[0].prompt), '本地提示词')
  } finally { await browser.close() }
})

test('AI 服务连接保留并向所选服务商发送请求', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    const result = await page.evaluate(async () => {
      let request
      window.fetch = async (url, options) => {
        request = { url, body: options.body }
        return new Response(JSON.stringify({ text: '模拟结果' }), { status: 200 })
      }
      const { generateContent } = await import('/src/features/ai/generateContent.ts')
      const text = await generateContent({ provider: 'openai', systemPrompt: '模拟提示', question: '模拟问题' })
      return { text, request }
    })
    assert.equal(result.text, '模拟结果')
    assert.equal(result.request.url, '/api/ai/generate')
    assert.match(result.request.body, /模拟问题/)
    assert.doesNotMatch(result.request.body, /test-only|apiKey/)
  } finally { await browser.close() }
})
