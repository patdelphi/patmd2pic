// 验证 JPG 和长 PNG 的真实导出尺寸及页面顺序。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const appUrl = process.env.MD2CARD_TEST_URL

test('多页 JPG 与长 PNG 尺寸匹配预览', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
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
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '# 第一页\n\n甲\n===\n# 第二页\n\n乙', cardWidth: 320, cardHeight: 426,
      lockRatio35: false, autoPagination: false, splitMode: true,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 2)
    const result = await page.evaluate(async () => {
      const cards = [...document.querySelectorAll('.card-export-root')]
      const { exportNodeToJpeg } = await import('/src/export/exportJpeg.ts')
      const { exportCardsToLongPng } = await import('/src/export/exportLongPng.ts')
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const jpg = new Image()
      const jpgData = await exportNodeToJpeg(cards[0], 1)
      jpg.src = jpgData
      await jpg.decode()
      const blob = await exportCardsToLongPng(cards, 1)
      const png = new Image()
      const objectUrl = URL.createObjectURL(blob)
      try {
        png.src = objectUrl
        await png.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 320; canvas.height = 852
        const context = canvas.getContext('2d')
        context.drawImage(png, 0, 0)
        const stitched = context.getImageData(0, 0, 320, 852).data
        const matches = []
        for (let index = 0; index < cards.length; index++) {
          const single = new Image()
          single.src = await exportNodeToPng(cards[index], 1)
          await single.decode()
          context.clearRect(0, 0, 320, 852)
          context.drawImage(single, 0, 0)
          const pixels = context.getImageData(0, 0, 320, 426).data
          let same = 0
          for (let i = 0; i < pixels.length; i += 4) {
            const offset = i + index * 320 * 426 * 4
            if (pixels[i] === stitched[offset] && pixels[i + 1] === stitched[offset + 1] && pixels[i + 2] === stitched[offset + 2]) same++
          }
          matches.push(same / (320 * 426))
        }
        return { jpgType: jpgData.slice(0, 16), jpgWidth: jpg.naturalWidth, jpgHeight: jpg.naturalHeight,
          pngType: blob.type, pngWidth: png.naturalWidth, pngHeight: png.naturalHeight, matches }
      } finally { URL.revokeObjectURL(objectUrl) }
    })
    assert.deepEqual({ ...result, matches: undefined }, { jpgType: 'data:image/jpeg;', jpgWidth: 320, jpgHeight: 426,
      pngType: 'image/png', pngWidth: 320, pngHeight: 852, matches: undefined })
    assert.ok(result.matches.every(ratio => ratio > 0.99), '长 PNG 各区域应与对应卡片一致')
  } finally {
    await browser.close()
  }
})

test('卡片 PDF 输出两页', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { mkdtemp, readdir, readFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 1 })
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '# 第一页\n===\n# 第二页', cardWidth: 320, cardHeight: 426,
      lockRatio35: false, autoPagination: false, splitMode: true,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 2)
    const previews = []
    for (const card of await page.$$('.card-export-root')) previews.push(await card.screenshot({ encoding: 'base64' }))
    const folder = await mkdtemp(join(tmpdir(), 'md2card-pdf-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(async () => {
      const { exportCardsToPdf } = await import('/src/export/exportPdf.ts')
      await exportCardsToPdf([...document.querySelectorAll('.card-export-root')], 320, 426, 1, 'cards.pdf')
    })
    let target
    const until = Date.now() + 15000
    while (Date.now() < until) {
      if ((await readdir(folder)).includes('cards.pdf')) { target = join(folder, 'cards.pdf'); break }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(target, 'PDF 下载未完成')
    const pdf = (await readFile(target)).toString('latin1')
    assert.ok(pdf.startsWith('%PDF-'))
    assert.equal((pdf.match(/\/Type\s*\/Page\b/g) ?? []).length, 2)
    if (process.env.MD2CARD_PDFTOPPM) {
      const { execFileSync } = await import('node:child_process')
      const prefix = join(folder, 'page')
      execFileSync(process.env.MD2CARD_PDFTOPPM, ['-png', '-r', '96', target, prefix])
      for (let index = 0; index < previews.length; index++) {
        const rendered = (await readFile(`${prefix}-${index + 1}.png`)).toString('base64')
        const ratio = await page.evaluate(async (beforeBase64, afterBase64) => {
          const beforeImage = new Image(); beforeImage.src = `data:image/png;base64,${beforeBase64}`; await beforeImage.decode()
          const afterImage = new Image(); afterImage.src = `data:image/png;base64,${afterBase64}`; await afterImage.decode()
          if (afterImage.naturalWidth !== 320 || afterImage.naturalHeight !== 426) return 0
          const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 426
          const context = canvas.getContext('2d')
          context.drawImage(beforeImage, 0, 0); const before = context.getImageData(0, 0, 320, 426).data
          context.clearRect(0, 0, 320, 426); context.drawImage(afterImage, 0, 0); const after = context.getImageData(0, 0, 320, 426).data
          let close = 0
          for (let i = 0; i < before.length; i += 4) {
            if (Math.abs(before[i] - after[i]) < 30 && Math.abs(before[i + 1] - after[i + 1]) < 30 && Math.abs(before[i + 2] - after[i + 2]) < 30) close++
          }
          return close / (320 * 426)
        }, previews[index], rendered)
        assert.ok(ratio > 0.95, `第 ${index + 1} 页 PDF 与预览匹配比例 ${ratio}`)
      }
    }
  } finally {
    await browser.close()
  }
})

test('SVG 导出包含公式和图表元素', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '$x^2$\n\n```mermaid\ngraph TD\nA[开始] --> B[结束]\n```\n\n```echarts\n{"color":["#ff0000"],"xAxis":{"type":"category","data":["甲"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[3]}]}\n```\n\n![图](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=)',
      autoPagination: false, splitMode: false, fullHeight: true,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-diagram-kind="mermaid"][data-diagram-state="ready"] svg')
    await page.waitForSelector('[data-diagram-kind="echarts"][data-diagram-state="ready"] svg')
    const result = await page.evaluate(async () => {
      const { exportNodeToSvg } = await import('/src/export/exportSvg.ts')
      const markup = await exportNodeToSvg(document.querySelector('.card-export-root'))
      const data = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
      const image = new Image()
      image.src = data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      let red = 0
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 220 && pixels[i + 1] < 40 && pixels[i + 2] < 40) red++
      return { markup, red }
    })
    assert.match(result.markup, /<svg/)
    assert.match(result.markup, /katex/)
    assert.match(result.markup, /md2card-diagram/)
    assert.match(result.markup, /data-diagram-kind="echarts"/)
    assert.match(result.markup, /data:image\/png/)
    assert.ok(result.red > 100, 'SVG 渲染结果应包含 ECharts 柱形')
  } finally { await browser.close() }
})

test('含公式与图表的 A4 PDF 可以生成', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { mkdtemp, readdir, readFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    const folder = await mkdtemp(join(tmpdir(), 'md2card-a4-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(async () => {
      const { exportMarkdownToA4Pdf } = await import('/src/export/exportPdf.ts')
      const source = '一级标题\n===\n\n行内 $x^2$\n\n```mermaid\ngraph TD\nA-->B\n```'
      await exportMarkdownToA4Pdf(source, { '--card-bg': '#ffffff', '--card-fg': '#111111' }, {}, 1, 'document.pdf', false)
    })
    let target
    const until = Date.now() + 15000
    while (Date.now() < until) {
      if ((await readdir(folder)).includes('document.pdf')) { target = join(folder, 'document.pdf'); break }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(target, 'A4 PDF 下载未完成')
    const pdf = (await readFile(target)).toString('latin1')
    assert.ok(pdf.startsWith('%PDF-'))
    assert.ok((pdf.match(/\/Type\s*\/Page\b/g) ?? []).length >= 1)
  } finally { await browser.close() }
})

test('下载 Markdown 文件使用 BOM 和 CRLF', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { mkdtemp, readdir, readFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '第一行\n第二行', autoPagination: false, splitMode: false })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    const folder = await mkdtemp(join(tmpdir(), 'md2card-md-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('导出 Markdown 文本')).click())
    let path
    const end = Date.now() + 10000
    while (Date.now() < end) {
      const name = (await readdir(folder)).find(file => file.endsWith('.md'))
      if (name) { path = join(folder, name); break }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(path)
    const bytes = await readFile(path)
    assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf')
    assert.equal(bytes.subarray(3).toString('utf8'), '第一行\r\n第二行')
  } finally { await browser.close() }
})

test('多卡 JPG 打包包含每张正确尺寸的图片', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { default: JSZip } = await import('jszip')
  const { mkdtemp, readdir, readFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 1 })
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: '# 第一张\n===\n# 第二张', cardWidth: 320, cardHeight: 426, lockRatio35: false,
      autoPagination: false, splitMode: true, exportScale: 1,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 2)
    const previews = []
    for (const card of await page.$$('.card-export-root')) previews.push(await card.screenshot({ encoding: 'base64' }))
    const folder = await mkdtemp(join(tmpdir(), 'md2card-jpg-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载 JPG')).click())
    let path
    const end = Date.now() + 15000
    while (Date.now() < end) {
      const name = (await readdir(folder)).find(file => file.endsWith('.zip'))
      if (name) { path = join(folder, name); break }
      await new Promise(done => setTimeout(done, 100))
    }
    assert.ok(path)
    const zip = await JSZip.loadAsync(await readFile(path))
    const images = Object.values(zip.files).filter(entry => !entry.dir && entry.name.endsWith('.jpg'))
    assert.equal(images.length, 2)
    for (const [index, image] of images.entries()) {
      const data = await image.async('nodebuffer')
      assert.equal(data.subarray(0, 3).toString('hex'), 'ffd8ff')
      const result = await page.evaluate(async (base64, previewBase64) => {
        const img = new Image()
        img.src = `data:image/jpeg;base64,${base64}`
        await img.decode()
        const preview = new Image()
        preview.src = `data:image/png;base64,${previewBase64}`
        await preview.decode()
        const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 426
        const context = canvas.getContext('2d')
        context.drawImage(preview, 0, 0)
        const before = context.getImageData(0, 0, 320, 426).data
        context.clearRect(0, 0, 320, 426); context.drawImage(img, 0, 0)
        const after = context.getImageData(0, 0, 320, 426).data
        let close = 0
        for (let i = 0; i < before.length; i += 4) {
          if (Math.abs(before[i] - after[i]) < 30 && Math.abs(before[i + 1] - after[i + 1]) < 30 && Math.abs(before[i + 2] - after[i + 2]) < 30) close++
        }
        return { dimensions: [img.naturalWidth, img.naturalHeight], ratio: close / (320 * 426) }
      }, data.toString('base64'), previews[index])
      assert.deepEqual(result.dimensions, [320, 426])
      assert.ok(result.ratio > 0.95, `第 ${index + 1} 张 JPG 与预览匹配比例 ${result.ratio}`)
    }
  } finally { await browser.close() }
})

test('透明画布转换 JPG 时使用白底', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', request => {
      const target = new URL(request.url())
      if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
      else void request.abort()
    })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    const pixel = await page.evaluate(async () => {
      const { canvasToJpeg } = await import('/src/export/canvasToJpeg.ts')
      const source = document.createElement('canvas')
      source.width = 20; source.height = 20
      const image = new Image()
      image.src = canvasToJpeg(source)
      await image.decode()
      const output = document.createElement('canvas')
      output.width = 20; output.height = 20
      const context = output.getContext('2d')
      context.drawImage(image, 0, 0)
      return [...context.getImageData(10, 10, 1, 1).data]
    })
    assert.ok(pixel[0] > 245 && pixel[1] > 245 && pixel[2] > 245 && pixel[3] === 255)
  } finally { await browser.close() }
})
