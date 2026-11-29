// 真实本机服务的授权入口、内部接口和退出流程。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url = process.env.MD2CARD_AUTH_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE
const code = 'test-code-1234567890'

test('授权码保护编辑器和接口，退出后需重新登录', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const target = new URL(url); assert.ok(['127.0.0.1','localhost'].includes(target.hostname))
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); await page.goto(url, { waitUntil:'domcontentloaded' })
    await page.waitForSelector('#code'); assert.equal(await page.$('.cm-editor'),null)
    assert.equal(await page.evaluate(async () => (await fetch('/src/main.tsx')).status),401)
    assert.equal(await page.evaluate(async () => (await fetch('/api/ai/generate',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status),401)
    await page.type('#code','wrong'); await page.click('#login button'); await page.waitForFunction(() => document.querySelector('#error')?.textContent.includes('错误'))
    await page.$eval('#code', el => el.value=''); await page.type('#code',code); await page.click('#login button')
    await page.waitForSelector('.cm-editor',{timeout:15000})
    assert.equal(await page.evaluate(() => document.cookie.includes('md2card_session')),false)
    const envLeaked = await page.evaluate(async () => (await (await fetch('/.env')).text()).includes('APP_AUTH_CODE='))
    assert.equal(envLeaked, false, '服务不能暴露环境文件')
    assert.equal(await page.evaluate(async () => (await fetch('/api/local-auth/status')).status),200)
    const aiStatus=await page.evaluate(async () => (await fetch('/api/ai/generate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({provider:'openai',model:'test',systemPrompt:'test',question:'test'})})).status)
    assert.equal(aiStatus,400)
    await page.click('[aria-label="退出授权登录"]'); await page.waitForSelector('#code')
    assert.equal(await page.evaluate(async () => (await fetch('/src/main.tsx')).status),401)
  } finally { await browser.close() }
})

test('会话被撤销后，回到页面时阻止继续操作', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); await page.goto(url,{waitUntil:'domcontentloaded'}); await page.type('#code',code); await page.click('#login button'); await page.waitForSelector('.cm-editor',{timeout:15000})
    await page.evaluate(async () => { await fetch('/api/local-auth/logout',{method:'POST'}); window.dispatchEvent(new Event('focus')) })
    await page.waitForFunction(() => document.body.textContent.includes('授权已失效或本地服务不可用'))
    assert.equal(await page.$eval('.cm-editor', el => !!el.closest('[inert]')),true)
  } finally { await browser.close() }
})


test('会话已撤销时导出动作重新验证并锁定页面', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); await page.goto(url,{waitUntil:'domcontentloaded'}); await page.type('#code',code); await page.click('#login button'); await page.waitForSelector('.card-export-root',{timeout:15000})
    await page.evaluate(async () => { await fetch('/api/local-auth/logout',{method:'POST'}); document.querySelector('[aria-label="下载这张卡片"]').click() })
    await page.waitForFunction(() => document.body.textContent.includes('授权已失效或本地服务不可用'))
    assert.equal(await page.$eval('.cm-editor', el => !!el.closest('[inert]')),true)
  } finally { await browser.close() }
})
