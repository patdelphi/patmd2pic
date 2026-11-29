// 检查默认图标及旧草稿迁移，保留用户自定义 Logo。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const appUrl = process.env.MD2CARD_TEST_URL

test('新草稿及旧默认 Logo 不显示图标，自定义 Logo 保留', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const svg = await readFile(new URL('../../src/assets/logo-1.svg', import.meta.url), 'utf8')
  const legacy = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  const custom = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
  const browser = await puppeteer.launch({ headless: true })
  try {
    for (const [name, logo, expected] of [['新草稿', null, false], ['旧默认图标', legacy, false], ['用户 Logo', custom, true]]) {
      const page = await browser.newPage()
      await page.evaluateOnNewDocument((value) => {
        localStorage.clear()
        if (value) localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 测试', logo: { dataUrl: value } }))
      }, logo)
      await page.goto(url.href, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('.card-export-root')
      assert.equal(await page.$eval('.card-export-root', node => Boolean(node.querySelector('img[data-card-bounds]'))), expected, name)
      await page.close()
    }
  } finally { await browser.close() }
})
