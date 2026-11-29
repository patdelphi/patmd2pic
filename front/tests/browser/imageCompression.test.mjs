// 在真实浏览器验证图片压缩输出与尺寸。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('静态图片可压缩并保留有效图像', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    const result = await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 2000; canvas.height = 1000
      canvas.getContext('2d').fillRect(0, 0, canvas.width, canvas.height)
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
      const { compressImage } = await import('/src/features/editor/imageCompression.ts')
      const file = await compressImage(new File([blob], 'test.png', { type: 'image/png' }))
      const bitmap = await createImageBitmap(file)
      const info = { width: bitmap.width, height: bitmap.height, size: file.size, original: blob.size }
      bitmap.close()
      return info
    })
    assert.ok(result.size <= result.original)
    assert.ok(result.width === 1600 || result.width === 2000)
    assert.equal(result.width / result.height, 2)
  } finally { await browser.close() }
})

test('选择图片目录只替换匹配的相对图片', { skip: !appUrl, timeout: 30000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '![匹配](img/a.png)\n\n![缺失](img/missing.png)' })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => {
      const file = new File([new Uint8Array([137,80,78,71])], 'a.png', { type: 'image/png' })
      Object.defineProperty(file, 'webkitRelativePath', { value: '文章/img/a.png' })
      const transfer = new DataTransfer(); transfer.items.add(file)
      const input = document.querySelector('input[webkitdirectory]')
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await page.waitForFunction(() => document.querySelector('.cm-content')?.textContent.includes('data:image/png'))
    const text = await page.$eval('.cm-content', node => node.textContent)
    assert.match(text, /img\/missing\.png/)
    await page.waitForFunction(() => document.body.textContent.includes('未匹配'))
  } finally { await browser.close() }
})
