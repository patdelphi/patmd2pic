// 验证渐变背景 A4 末页的空白区域不会变黑。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const appUrl = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('渐变主题的 A4 PDF 末页保持浅色背景', { skip: !(appUrl && executablePath), timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    const folder = await mkdtemp(join(tmpdir(), 'md2card-a4-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.evaluate(async () => {
      const { exportMarkdownToA4Pdf } = await import('/src/export/exportPdf.ts')
      const { getCardTheme } = await import('/src/themes/cardThemes.ts')
      await exportMarkdownToA4Pdf('# 测试\n\n' + Array(45).fill('内容测试文本。').join('\n\n'), getCardTheme('dream-gradient').variables, {}, 1, 'gradient.pdf')
    })
    for (let i = 0; i < 100 && !(await readdir(folder)).includes('gradient.pdf'); i++) await new Promise(resolve => setTimeout(resolve, 100))
    const pdf = join(folder, 'gradient.pdf')
    const info = execFileSync('pdfinfo', [pdf], { encoding: 'utf8' })
    const pages = Number(info.match(/Pages:\s+(\d+)/)?.[1])
    assert.ok(pages >= 2)
    const image = join(folder, 'last')
    execFileSync('pdftoppm', ['-f', String(pages), '-l', String(pages), '-scale-to', '500', '-png', '-singlefile', pdf, image])
    const data = (await readFile(image + '.png')).toString('base64')
    const rgb = await page.evaluate(async data => {
      const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode()
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height
      const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0)
      return [...ctx.getImageData(5, image.height - 5, 1, 1).data]
    }, data)
    assert.ok(rgb[0] > 180 && rgb[1] > 180 && rgb[2] > 180, `末页像素异常：${rgb}`)
  } finally { await browser.close() }
})
