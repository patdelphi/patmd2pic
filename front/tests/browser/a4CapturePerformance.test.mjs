// 验证 A4 分页裁剪保留原始布局，并减少截图所需的节点数。
import { test } from 'node:test'
import assert from 'node:assert/strict'

const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('逐页裁剪保留跨页表格和正文的截图，并恢复原节点', { skip: !(url && executablePath), timeout: 120000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.goto(url, { waitUntil: 'networkidle0' })
    await page.evaluate(() => document.fonts.ready)
    const result = await page.evaluate(async () => {
      const { pruneA4Offscreen } = await import('/src/export/pruneA4Offscreen.ts')
      const { toPng } = await import('/node_modules/html-to-image/es/index.js')
      const katex = (await import('/node_modules/katex/dist/katex.mjs')).default
      const wrapper = document.createElement('div')
      wrapper.style.cssText = 'position:fixed;top:0;left:0;width:794px;height:1123px;overflow:hidden;z-index:-1'
      const root = document.createElement('div')
      root.style.cssText = 'position:relative;width:794px;padding:56px;box-sizing:border-box;background:linear-gradient(#fff,#eef4ff)'
      root.innerHTML = `<div class="markdown-card-body">
        <h1 style="margin:0 0 24px">长文标题</h1>
        <p style="margin:12px 0">${katex.renderToString("x^2+y^2=z^2")} <svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"><rect width="30" height="20" fill="red" /></svg><img width="12" height="12" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%2712%27%3E%3Crect width=%2712%27 height=%2712%27 fill=%27red%27/%3E%3C/svg%3E" /></p>
        ${Array.from({length: 28}, (_, i) => `<p style="margin:12px 0;line-height:25px">第 ${i} 段 <strong>加粗文字</strong> 和正文</p>`).join('')}
        <blockquote style="margin:16px 0;padding:10px;background:#eee"><p style="margin:12px 0">引用和公式 x²</p></blockquote>
        <div style="margin:12px 0"><table style="width:100%;border-collapse:collapse"><thead><tr><th>项目</th><th>说明</th></tr></thead><tbody>${Array.from({length: 55}, (_, i) => `<tr><td style="border:1px solid #777">第 ${i} 行</td><td style="border:1px solid #777;padding:8px">跨页表格正文 ${i}</td></tr>`).join('')}</tbody></table></div>
        ${Array.from({length: 30}, (_, i) => `<p style="margin:12px 0;line-height:25px">后续内容 ${i}</p>`).join('')}
      </div>`
      wrapper.appendChild(root); document.body.appendChild(wrapper)
      await document.fonts.ready
      await Promise.all([...root.querySelectorAll("img")].map(image => image.decode()))
      const body = root.firstElementChild
      const originalNodes = [...body.childNodes]
      const originalCount = root.querySelectorAll('*').length
      const results = []
      async function pixels(data) {
        const image = new Image(); image.src = data; await image.decode()
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height
        const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0)
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data
      }
      for (const top of [0, 1123, 2246]) {
        root.style.top = `-${top}px`
        const before = await toPng(wrapper, {width:794,height:1123,pixelRatio:1})
        const restore = pruneA4Offscreen(root, top, 1123)
        const remaining = root.querySelectorAll('*').length
        const after = await toPng(wrapper, {width:794,height:1123,pixelRatio:1})
        restore()
        const a = await pixels(before); const b = await pixels(after)
        let changed = 0; let x0=794, y0=1123, x1=0, y1=0; let first
        for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i+1] !== b[i+1] || a[i+2] !== b[i+2] || a[i+3] !== b[i+3]) { changed++; const x=(i/4)%794, y=Math.floor(i/4/794); x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y); first ??= [a[i],a[i+1],a[i+2],b[i],b[i+1],b[i+2]] }
        results.push({ top, changed, bounds:[x0,y0,x1,y1], first, remaining, originalCount, restored: originalNodes.every((node, i) => body.childNodes[i] === node) })
      }
      wrapper.remove()
      return results
    })
    for (const entry of result) {
      assert.equal(entry.changed, 0, JSON.stringify(entry))
      assert.ok(entry.remaining < entry.originalCount, JSON.stringify(entry))
      assert.equal(entry.restored, true)
    }
  } finally { await browser.close() }
})

// 多页 PDF 应压缩页面图像，避免组装时占满浏览器内存。
test('多页 A4 PDF 使用无损压缩并可完整下载', { skip: !(url && executablePath), timeout: 120000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const { mkdtemp, readdir, readFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    const folder = await mkdtemp(join(tmpdir(), 'md2card-a4-compression-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.evaluate(async () => {
      const { exportMarkdownToA4Pdf } = await import('/src/export/exportPdf.ts')
      const markdown = '# 测试\n\n' + Array(180).fill('用于验证长文 PDF 的一段文本。').join('\n\n')
      await exportMarkdownToA4Pdf(markdown, {'--card-bg':'#fff','--card-fg':'#111'}, {}, 1, 'compressed.pdf', false)
    })
    for (let i = 0; i < 100 && !(await readdir(folder)).includes('compressed.pdf'); i++) await new Promise(resolve => setTimeout(resolve, 100))
    const data = await readFile(join(folder, 'compressed.pdf'))
    const pages = (data.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length
    assert.ok(pages >= 6, `页数不足：${pages}`)
    assert.ok(data.length < pages * 1024 * 1024, `文件过大：${data.length} bytes / ${pages} pages`)
  } finally { await browser.close() }
})

// 页外简化导致 CSS 布局变化时，导出必须自动恢复完整内容。
test('页外占位改变布局时回退完整文档', { skip: !(url && executablePath), timeout: 30000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.goto(url, { waitUntil: 'networkidle0' })
    const result = await page.evaluate(async () => {
      const { pruneA4Offscreen } = await import('/src/export/pruneA4Offscreen.ts')
      const style = document.createElement('style')
      style.textContent = '.needs-child:has(span) { margin-bottom: 80px }'
      const root = document.createElement('div')
      root.innerHTML = '<div class="markdown-card-body"><div class="needs-child"><span>原始内容</span></div><p>后续内容</p></div>'
      document.head.appendChild(style); document.body.appendChild(root)
      const body = root.firstElementChild
      const original = body.firstElementChild
      const restore = pruneA4Offscreen(root, 5000, 1000)
      const intact = body.firstElementChild === original && original.textContent === '原始内容'
      restore(); root.remove(); style.remove()
      return intact
    })
    assert.equal(result, true)
  } finally { await browser.close() }
})
