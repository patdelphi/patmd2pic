// 浏览器中验证卡片页眉、正文和页脚的布局顺序。
import { test } from 'node:test'
import assert from 'node:assert/strict'

const appUrl = process.env.MD2CARD_TEST_URL

test('页眉页脚与正文各占独立空间', { skip: appUrl ? false : '未设置本地测试地址' }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), '测试只允许连接本机服务')
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root')
    await page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find((node) => node.textContent?.trim() === '布局与排版')
      if (!button) throw new Error('未找到布局设置')
      button.click()
    })
    await page.type('#card-header', '页眉测试')
    await page.type('#card-footer', '页脚测试')
    await page.waitForSelector('[data-card-footer]')
    const geometry = await page.$eval('.card-export-root', (root) => {
      const header = root.querySelector('[data-card-header]')?.getBoundingClientRect()
      const footer = root.querySelector('[data-card-footer]')?.getBoundingClientRect()
      const body = root.querySelector('.markdown-card-body')?.parentElement?.getBoundingClientRect()
      if (!header || !footer || !body) throw new Error('卡片内容缺失')
      return { headerBottom: header.bottom, bodyTop: body.top, bodyBottom: body.bottom, footerTop: footer.top }
    })
    assert.ok(geometry.headerBottom <= geometry.bodyTop)
    assert.ok(geometry.bodyBottom <= geometry.footerTop)
  } finally {
    await browser.close()
  }
})

test('顶部 Logo 不覆盖正文标题', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
      markdown: '# 标题与正文\n\n示例', cardWidth: 320, cardHeight: 426,
      lockRatio35: false, autoPagination: true, splitMode: false,
      logo: { dataUrl: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect width="80" height="80" fill="red"/%3E%3C/svg%3E', position: 'top-left', size: 80, radius: 0, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root .markdown-card-body h1')
    const bounds = await page.$eval('.card-export-root', root => {
      const logo = root.querySelector('img[aria-hidden="true"]').getBoundingClientRect()
      const title = root.querySelector('.markdown-card-body h1').getBoundingClientRect()
      return { logoBottom: logo.bottom, titleTop: title.top }
    })
    assert.ok(bounds.logoBottom <= bounds.titleTop, 'Logo 不应遮挡标题')
  } finally { await browser.close() }
})

test('右下角 Logo 不遮挡页码', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
      logo: { dataUrl: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect width="80" height="80" fill="red"/%3E%3C/svg%3E', position: 'bottom-right', size: 80, radius: 0, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-export-root img[aria-hidden="true"]')
    const bounds = await page.$eval('.card-export-root', root => {
      const logo = root.querySelector('img[aria-hidden="true"]').getBoundingClientRect()
      const badge = [...root.querySelectorAll('div')].find(node => node.textContent.trim() === '1 / 1').getBoundingClientRect()
      return { logoLeft: logo.left, badgeRight: badge.right }
    })
    assert.ok(bounds.badgeRight <= bounds.logoLeft, 'Logo 不应遮挡页码')
  } finally { await browser.close() }
})

test('底部角落水印不占用正文排版空间', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
      markdown: '# 标题\n\n正文'.repeat(25), cardWidth: 320, cardHeight: 426,
      lockRatio35: false, autoPagination: true, splitMode: false,
      watermark: { enabled: true, text: '角落水印', position: 'bottom-left', opacity: 0.6, fontSize: 24, color: null, rotate: 0 },
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => [...document.querySelectorAll('.card-export-root')].some(root => root.textContent.includes('角落水印')))
    const bounds = await page.$eval('.card-export-root', root => {
      const mark = [...root.querySelectorAll('div')].find(node => node.textContent.trim() === '角落水印').getBoundingClientRect()
      const area = root.querySelector('.markdown-card-body').parentElement.getBoundingClientRect()
      return { markTop: mark.top, bodyBottom: area.bottom }
    })
    assert.ok(bounds.bodyBottom <= bounds.markTop, '水印不应覆盖正文区域')
  } finally { await browser.close() }
})

test('右下角水印不遮挡页码', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
      watermark: { enabled: true, text: '水印', position: 'bottom-right', opacity: 0.6, fontSize: 24, color: null, rotate: 0 },
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelector('.card-export-root')?.textContent.includes('水印'))
    const bounds = await page.$eval('.card-export-root', root => {
      const mark = [...root.querySelectorAll('div')].find(node => node.textContent.trim() === '水印').getBoundingClientRect()
      const badge = [...root.querySelectorAll('div')].find(node => node.textContent.trim() === '1 / 1').getBoundingClientRect()
      return { markLeft: mark.left, badgeRight: badge.right }
    })
    assert.ok(bounds.badgeRight <= bounds.markLeft, '水印不应遮挡页码')
  } finally { await browser.close() }
})
