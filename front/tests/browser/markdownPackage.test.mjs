// 验证网页能够下载包含 Markdown 和内嵌图片的 ZIP。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import JSZip from 'jszip'
const url = process.env.MD2CARD_TEST_URL, executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE
test('网页导出 Markdown 与图片 ZIP', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: 'shell' })
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1500, height: 1000 })
    await page.evaluateOnNewDocument(() => { if (!sessionStorage.seed) { sessionStorage.seed = '1'; localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 包\n\n![图](data:image/png;base64,aGVsbG8=)', fullHeight: true, logo: { dataUrl: null } })) } })
    await page.goto(url, { waitUntil: 'domcontentloaded' }); if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForSelector('.cm-content'); const folder = await mkdtemp(join(tmpdir(), 'md2card-zip-'))
    await (await page.createCDPSession()).send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('导出 Markdown 与图片 ZIP')).click())
    let file
    for (let i = 0; i < 100 && !file; i++) { file = (await readdir(folder)).find(name => name.endsWith('.zip')); if (!file) await new Promise(resolve => setTimeout(resolve, 100)) }
    assert.ok(file, '未下载 ZIP'); const zip = await JSZip.loadAsync(await readFile(join(folder, file)))
    assert.ok(zip.file('包.md')); assert.equal(await zip.file('images/image-001.png').async('string'), 'hello')
  } finally { await browser.close() }
})
