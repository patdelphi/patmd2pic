// 使用真实浏览器验证多尺寸分页与 PNG 文件尺寸；仅连接本机测试服务。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const appUrl = process.env.MD2CARD_TEST_URL

test('四种尺寸分页完整，PNG 打包数量和像素尺寸与预览一致', { skip: appUrl ? false : '未设置本地测试地址', timeout: 180000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), '测试只允许连接本机服务')
  const { default: puppeteer } = await import('puppeteer')
  const { default: JSZip } = await import('jszip')
  const browser = await puppeteer.launch({ headless: true })
  const text = Array.from({ length: 200 }, (_, index) => `序${String(index).padStart(4, '0')}字`).join('')
  const source = `# 分页测试\n\n${text}`
  try {
    for (const [width, height] of [[320, 426], [320, 569], [320, 320], [375, 500]]) {
      const page = await browser.newPage()
      try {
        await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 })
        await page.setRequestInterception(true)
        page.on('request', (request) => {
          const target = new URL(request.url())
          if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
          else void request.abort()
        })
        await page.evaluateOnNewDocument((saved) => localStorage.setItem('md2card_editor_state', JSON.stringify(saved)), {
          markdown: source, cardWidth: width, cardHeight: height, lockRatio35: false,
          autoPagination: true, splitHeadings: false, splitMode: true, exportScale: 1,
          logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
        })
        await page.goto(url.href, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(() => {
          const cards = document.querySelectorAll('.card-export-root')
          return cards.length > 1 && !document.body.textContent?.includes('正在自动分页') &&
            !document.body.textContent?.includes('自动分页失败')
        }, { timeout: 45000 })
        const preview = await page.$$eval('.card-export-root', (cards) => cards.map((card) => {
          const body = card.querySelector('.markdown-card-body')
          const box = body?.parentElement
          if (!body || !box) throw new Error('卡片正文缺失')
          return { text: body.textContent ?? '', fits: box.scrollHeight <= box.clientHeight + 1 }
        }))
        assert.ok(preview.every((card) => card.fits), `${width}x${height} 内容溢出`)
        assert.equal(preview.map((card) => card.text).join('').replace(/\s/g, ''), `分页测试${text}`)

        const folder = await mkdtemp(join(tmpdir(), 'md2card-export-'))
        const cdp = await page.createCDPSession()
        await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
        await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent?.includes('下载 PNG') && !button.disabled))
        await page.evaluate(() => {
          const button = [...document.querySelectorAll('button')].find((node) => node.textContent?.includes('下载 PNG'))
          if (!button) throw new Error('未找到 PNG 导出按钮')
          button.click()
        })
        let zipPath
        const until = Date.now() + 30000
        while (Date.now() < until) {
          const files = await readdir(folder)
          const zip = files.find((name) => name.endsWith('.zip'))
          if (zip) { zipPath = join(folder, zip); break }
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        assert.ok(zipPath, 'PNG ZIP 下载未完成')
        const archive = await JSZip.loadAsync(await readFile(zipPath))
        const pngs = Object.values(archive.files).filter((entry) => !entry.dir && entry.name.endsWith('.png'))
        assert.equal(pngs.length, preview.length)
        for (const png of pngs) {
          const bytes = await png.async('nodebuffer')
          assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
          assert.equal(bytes.readUInt32BE(16), width)
          assert.equal(bytes.readUInt32BE(20), height)
        }
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
})

test('快速编辑期间旧分页不能覆盖最新正文', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
      markdown: 'oldcontent '.repeat(1000), cardWidth: 320, cardHeight: 426,
      autoPagination: true, splitMode: false, lockRatio35: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.cm-content')
    await page.focus('.cm-content')
    await page.keyboard.down('Control')
    await page.keyboard.press('a')
    await page.keyboard.up('Control')
    await page.keyboard.type('LATEST CONTENT')
    try {
      await page.waitForFunction(() => {
        const body = document.querySelector('.card-export-root .markdown-card-body')
        return body && body.textContent.includes('LATEST CONTENT') && !document.body.textContent.includes('正在自动分页')
      }, { timeout: 10000 })
    } catch (cause) {
      const state = await page.evaluate(() => ({ editorLength: document.querySelector('.cm-content')?.textContent?.length, hasLatest: document.querySelector('.cm-content')?.textContent?.includes('LATEST CONTENT'), active: document.activeElement?.outerHTML.slice(0, 150), preview: document.querySelector('.card-export-root .markdown-card-body')?.textContent?.slice(0, 100) }))
      throw new Error(`分页未完成：${JSON.stringify(state)}`, { cause })
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
    const text = await page.$$eval('.card-export-root .markdown-card-body', nodes => nodes.map(node => node.textContent).join(''))
    assert.match(text, /LATEST CONTENT/)
    assert.doesNotMatch(text, /oldcontent/)
  } finally { await browser.close() }
})

test('富内容多页自动分页完整且每页可导出', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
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
    const long = '正文内容'.repeat(220)
    const markdown = `# 富内容多页\n\n${long}\n\n- 列表甲\n- 列表乙\n\n\`\`\`js\nconst a = 1\nconst b = 2\n\`\`\`\n\n|列A|列B|\n|---|---|\n|甲|乙|\n\n![图片](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=)\n\n公式 $x^2$\n\n\`\`\`mermaid\ngraph LR\nA[输入] --> B[输出]\n\`\`\`\n\n结束标记`
    await page.evaluateOnNewDocument(source => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown: source, cardWidth: 440, cardHeight: 733, lockRatio35: false,
      autoPagination: true, splitMode: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })), markdown)
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => {
      const roots = [...document.querySelectorAll('.card-export-root')]
      return roots.length > 1 && roots.some(root => root.querySelector('[data-diagram-state="ready"] svg')) &&
        roots.some(root => root.textContent.includes('结束标记')) && !document.body.textContent.includes('正在自动分页')
    }, { timeout: 45000 })
    const result = await page.evaluate(async () => {
      const cards = [...document.querySelectorAll('.card-export-root')]
      const { exportNodeToPng } = await import('/src/export/exportPng.ts')
      const texts = cards.map(card => card.querySelector('.markdown-card-body').textContent).join('')
      const fits = cards.every(card => {
        const area = card.querySelector('.markdown-card-body').parentElement
        return area.scrollHeight <= area.clientHeight + 1 && area.scrollWidth <= area.clientWidth + 1
      })
      const outputs = []
      for (const card of cards) {
        const image = new Image()
        image.src = await exportNodeToPng(card, 1)
        await image.decode()
        outputs.push([image.naturalWidth, image.naturalHeight])
      }
      return { count: cards.length, fits, outputs, texts,
        images: document.querySelectorAll('.card-export-root .markdown-card-body img').length,
        formulas: document.querySelectorAll('.card-export-root .katex').length,
        diagrams: document.querySelectorAll('.card-export-root [data-diagram-state="ready"] svg').length }
    })
    assert.ok(result.count > 1)
    assert.equal(result.fits, true)
    assert.ok(result.outputs.every(size => size[0] === 440 && size[1] === 733))
    assert.equal(result.images, 1)
    assert.equal(result.formulas, 1)
    assert.equal(result.diagrams, 1)
    for (const token of ['富内容多页', '列表甲', '列表乙', 'const a', 'const b', '列A', '结束标记']) assert.ok(result.texts.includes(token), token)
  } finally { await browser.close() }
})

test('无法拆分的超高表格显示警告并阻止截断导出', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
      markdown: '|名称|数值|\n|---|---|\n|项目|**' + '超长内容'.repeat(500) + '**|', cardWidth: 320, cardHeight: 320,
      autoPagination: true, splitMode: false, lockRatio35: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.body.textContent.includes('该内容超出卡片'))
    const state = await page.evaluate(() => ({
      rowCount: document.querySelectorAll('.card-export-root table tr').length,
      perCardDisabled: document.querySelector('button[aria-label="下载这张卡片"]')?.disabled,
      exportDisabled: [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载 PNG'))?.disabled,
    }))
    assert.equal(state.rowCount, 2)
    assert.equal(state.perCardDisabled, true)
    assert.equal(state.exportDisabled, true)
  } finally { await browser.close() }
})

test('快速切换主题与尺寸后只显示最新分页', { skip: appUrl ? false : '未设置本地测试地址', timeout: 45000 }, async () => {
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
      markdown: '# 切换测试\n\n' + '正文'.repeat(400), cardWidth: 320, cardHeight: 426,
      autoPagination: true, splitMode: false, lockRatio35: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('button[title="蓝图工坊"]')
    await page.$eval('button[title="蓝图工坊"]', button => button.click())
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === '布局与排版').click())
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === '1:1 方形').click())
    await page.waitForFunction(() => {
      const cards = [...document.querySelectorAll('.card-export-root')]
      return cards.length > 0 && cards.every(card => card.classList.contains('card-blueprint-grid') && card.offsetWidth === 440 && card.offsetHeight === 440) && !document.body.textContent.includes('正在自动分页')
    }, { timeout: 30000 })
    await new Promise(resolve => setTimeout(resolve, 1000))
    assert.equal(await page.$$eval('.card-export-root', cards => cards.every(card => card.classList.contains('card-blueprint-grid') && card.offsetWidth === 440 && card.offsetHeight === 440)), true)
  } finally { await browser.close() }
})
