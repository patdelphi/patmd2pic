// 单张全文图片必须随内容增长，不能受卡片高度和分页设置截断。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const appUrl = process.env.MD2CARD_TEST_URL

test('自适应全文高度预览和 PNG 包含全部正文', { skip: !appUrl, timeout: 90000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1400, height: 900 })
    await page.evaluateOnNewDocument(() => {
      const content = '# 起始\n\n' + Array.from({ length: 160 }, (_, i) => `第 ${i + 1} 段：这是一段用于验证长文内容的示例文字。`).join('\n\n') + '\n\n===\n\n# 最后标记'
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: content, cardWidth: 440, cardHeight: 300, splitMode: true, autoPagination: true, hideOverflow: true, exportScale: 1 }))
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.click('button[aria-controls="size"]')
    await new Promise(resolve => setTimeout(resolve, 350))
    await page.waitForSelector('#full-height')
    await page.click('#full-height')
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 1 && document.querySelector('.card-export-root')?.textContent.includes('最后标记'))
    assert.equal(await page.$eval('#auto-pagination', node => node.disabled), true)
    assert.equal(await page.$eval('#split', node => node.disabled), true)
    const result = await page.evaluate(async () => {
      const node = document.querySelector('.card-export-root')
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const image = new Image()
      image.src = await exportNodeToPng(node, 1)
      await image.decode()
      const body = node.querySelector('.markdown-card-body')
      const marker = [...body.querySelectorAll('h1')].find(item => item.textContent.includes('最后标记'))
      const cardRect = node.getBoundingClientRect(); const markRect = marker.getBoundingClientRect()
      const scale = node.offsetWidth / cardRect.width
      const left = Math.floor((markRect.left - cardRect.left) * scale)
      const top = Math.floor((markRect.top - cardRect.top) * scale)
      const width = Math.min(image.naturalWidth - left, Math.ceil(markRect.width * scale))
      const height = Math.min(image.naturalHeight - top, Math.ceil(markRect.height * scale))
      const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0)
      const pixels = context.getImageData(left, top, width, height).data
      const colors = new Set()
      for (let i = 0; i < pixels.length; i += 4) colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]},${pixels[i + 3]}`)
      return { height: node.offsetHeight, imageHeight: image.naturalHeight, bottom: body.getBoundingClientRect().bottom, cardBottom: node.getBoundingClientRect().bottom, cards: document.querySelectorAll('.card-export-root').length, colors: colors.size }
    })
    assert.equal(result.cards, 1)
    assert.ok(result.height > 4000)
    assert.equal(result.imageHeight, result.height)
    assert.ok(result.bottom <= result.cardBottom)
    assert.ok(result.colors > 30, '导出的图片末尾应实际包含标题像素')
    const folder = await mkdtemp(join(tmpdir(), 'md2card-fullheight-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载 PNG')).click())
    let output
    for (let i = 0; i < 120; i++) {
      const name = (await readdir(folder)).find(file => file.endsWith('.png'))
      if (name) { output = join(folder, name); break }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(output, '全文 PNG 未下载')
    const bytes = await readFile(output)
    assert.equal(bytes.readUInt32BE(16), 440)
    assert.equal(bytes.readUInt32BE(20), result.height)
  } finally { await browser.close() }
})

test('切换和刷新保留全文模式，关闭后恢复原分页设置', { skip: !appUrl, timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1400, height: 900 })
    await page.evaluateOnNewDocument(() => {
      if (!sessionStorage.getItem('full-height-init')) {
        sessionStorage.setItem('full-height-init', '1')
        localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 甲\n\n===\n\n# 乙', splitMode: true, autoPagination: false, cardHeight: 600 }))
      }
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.click('button[aria-controls="size"]')
    await new Promise(resolve => setTimeout(resolve, 350))
    await page.click('#full-height')
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 1)
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('md2card_editor_state')).fullHeight === true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 1)
    await page.click('button[aria-controls="size"]')
    await new Promise(resolve => setTimeout(resolve, 350))
    await page.click('#full-height')
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 2)
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem('md2card_editor_state')))
    assert.equal(state.cardHeight, 600)
    assert.equal(state.splitMode, true)
  } finally { await browser.close() }
})

test('全文模式中的长代码与表格不会横向裁切', { skip: !appUrl, timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => {
      const word = 'a'.repeat(180)
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: `# 代码\n\n\`\`\`js\n${word}\n\`\`\`\n\n| 左列 | 右列 |\n| --- | --- |\n| ${word} | 内容 |`, fullHeight: true, cardWidth: 440 }))
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-full-height pre')
    const result = await page.evaluate(async () => {
      const node = document.querySelector('.card-full-height')
      const elements = [...node.querySelectorAll('pre, table, td')]
      const fits = elements.every(element => element.scrollWidth <= element.clientWidth + 1)
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      return { fits, png: (await exportNodeToPng(node, 1)).startsWith('data:image/png') }
    })
    assert.deepEqual(result, { fits: true, png: true })
  } finally { await browser.close() }
})

test('全文模式等待公式、流程图和图片渲染后导出', { skip: !appUrl, timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => {
      const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
      const markdown = `# 图文\n\n公式 $x^2$\n\n\`\`\`mermaid\ngraph TD\n A[开始] --> B[结束]\n\`\`\`\n\n![图](${picture})\n\n末尾正文`
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown, fullHeight: true, cardWidth: 440, logo: { dataUrl: null } }))
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.card-full-height .katex')
    await page.waitForSelector('.card-full-height [data-diagram-state="ready"]', { timeout: 30000 })
    const result = await page.evaluate(async () => {
      const node = document.querySelector('.card-full-height')
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const before = node.offsetHeight
      const image = new Image(); image.src = await exportNodeToPng(node, 1); await image.decode()
      const { exportNodeToJpeg } = await import('/src/export/exportJpeg.ts')
      const jpeg = new Image(); jpeg.src = await exportNodeToJpeg(node, 1); await jpeg.decode()
      const body = node.querySelector('.markdown-card-body')
      return { imageHeight: image.naturalHeight, jpegHeight: jpeg.naturalHeight, nodeHeight: node.offsetHeight, before, text: body.textContent, pictures: body.querySelectorAll('img').length }
    })
    assert.equal(result.imageHeight, result.nodeHeight)
    assert.equal(result.jpegHeight, result.nodeHeight)
    assert.match(result.text, /末尾正文/)
    assert.equal(result.pictures, 1)
  } finally { await browser.close() }
})
