// 验证同一角落的署名元素不会互相遮挡。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('同角落 Logo、水印和页码互不遮挡', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '# 标题', cardWidth: 320, cardHeight: 426, showPageNumbers: true,
      lockRatio35: false, autoPagination: false, splitMode: false,
      watermark: { enabled: true, text: '水印', position: 'bottom-right', opacity: 0.6, fontSize: 16, color: null, rotate: 0 },
      logo: { dataUrl: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="40"%3E%3Crect width="40" height="40" fill="red"/%3E%3C/svg%3E', position: 'bottom-right', size: 40, radius: 0, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root img[aria-hidden="true"]')
    const bounds = await page.$eval('.card-export-root', root => {
      const logo = root.querySelector('img[aria-hidden="true"]').getBoundingClientRect()
      const mark = [...root.querySelectorAll('div')].find(node => node.textContent.trim() === '水印').getBoundingClientRect()
      const badge = [...root.querySelectorAll('div')].find(node => node.textContent.trim() === '1 / 1').getBoundingClientRect()
      return { logoLeft: logo.left, markRight: mark.right, markLeft: mark.left, badgeRight: badge.right }
    })
    assert.ok(bounds.markRight <= bounds.logoLeft, '水印不应覆盖 Logo')
    assert.ok(bounds.badgeRight <= bounds.markLeft, '页码不应覆盖水印')
  } finally { await browser.close() }
})

test('过长的角落水印超出卡片时提示并阻止导出', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '# 标题', cardWidth: 320, cardHeight: 426, showPageNumbers: true,
      lockRatio35: false, autoPagination: true, splitMode: false,
      watermark: { enabled: true, text: 'W'.repeat(100), position: 'bottom-right', opacity: 0.6, fontSize: 24, color: null, rotate: 0 },
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.body.textContent.includes('该内容超出卡片'), { timeout: 8000 })
    assert.equal(await page.$eval('button[aria-label="下载这张卡片"]', button => button.disabled), true)
  } finally { await browser.close() }
})
