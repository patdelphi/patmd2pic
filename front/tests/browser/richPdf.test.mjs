// 检查公式、图表和图片共同生成卡片 PDF。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const appUrl = process.env.MD2CARD_TEST_URL

test('富内容卡片 PDF 可生成', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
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
    const localImage = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="10"><rect width="40" height="10" fill="red"/></svg>')}`
    const source = `# 富内容验收\n\n![红色图片](${localImage})\n\n公式 $x^2+y^2=z^2$\n\n\`\`\`mermaid\ngraph LR\nA[输入] --> B[导出]\n\`\`\`\n\n\`\`\`echarts\n{"xAxis":{"type":"category","data":["甲","乙"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[2,5]}]}\n\`\`\``
    await page.evaluateOnNewDocument(markdown => localStorage.setItem('md2card_editor_state', JSON.stringify({
      markdown, cardWidth: 440, cardHeight: 1000, lockRatio35: false, autoPagination: false, splitMode: false,
      logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
    })), source)
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-diagram-kind="mermaid"][data-diagram-state="ready"] svg')
    await page.waitForSelector('[data-diagram-kind="echarts"][data-diagram-state="ready"] svg')
    const folder = await mkdtemp(join(tmpdir(), 'md2card-richpdf-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(async () => {
      const { exportCardsToPdf } = await import('/src/export/exportPdf.ts')
      await exportCardsToPdf([...document.querySelectorAll('.card-export-root')], 440, 1000, 1, 'rich.pdf')
    })
    let target
    const until = Date.now() + 15000
    while (Date.now() < until) {
      if ((await readdir(folder)).includes('rich.pdf')) { target = join(folder, 'rich.pdf'); break }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(target, 'PDF 下载未完成')
    const pdf = await readFile(target)
    assert.ok(pdf.subarray(0, 5).toString() === '%PDF-')
    assert.ok(pdf.length > 10000)
    console.log(`富内容 PDF：${target}`)
  } finally { await browser.close() }
})
