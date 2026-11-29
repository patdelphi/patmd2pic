// 指定页及编号应体现在实际下载的 ZIP 中。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const appUrl = process.env.MD2CARD_TEST_URL
test('按指定页导出 PNG 并应用编号', { skip: !appUrl, timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { default: JSZip } = await import('jszip')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 一\n\n===\n\n# 二\n\n===\n\n# 三', splitMode: true })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length === 3)
    await page.type('input[aria-label="导出页码"]', '1,3')
    await page.type('input[aria-label="文件名前缀"]', 'cards')
    await page.$eval('input[aria-label="起始编号"]', input => { input.value = ''; input.focus() })
    await page.type('input[aria-label="起始编号"]', '5')
    const folder = await mkdtemp(join(tmpdir(), 'md2card-range-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载 PNG')).click())
    let path
    for (let i = 0; i < 100; i++) {
      const name = (await readdir(folder)).find(file => file.endsWith('.zip'))
      if (name) { path = join(folder, name); break }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(path)
    const zip = await JSZip.loadAsync(await readFile(path))
    assert.deepEqual(Object.keys(zip.files).sort(), ['cards_05.png', 'cards_06.png'])
    const waitFile = async suffix => {
      for (let i = 0; i < 120; i++) {
        const name = (await readdir(folder)).find(file => file.endsWith(suffix))
        if (name) return join(folder, name)
        await new Promise(resolve => setTimeout(resolve, 100))
      }
      throw new Error(`未找到 ${suffix} 文件`)
    }
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载 JPG')).click())
    // 浏览器可能覆盖同名 ZIP，也可能另存为新文件。
    let jpgEntries
    for (let i = 0; i < 120; i++) {
      const names = (await readdir(folder)).filter(file => file.endsWith('.zip'))
      for (const name of names) {
        try {
          const entries = Object.keys((await JSZip.loadAsync(await readFile(join(folder, name)))).files).sort()
          if (entries.includes('cards_05.jpg')) jpgEntries = entries
        } catch { /* 下载仍在写入。 */ }
      }
      if (jpgEntries) break
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.deepEqual(jpgEntries, ['cards_05.jpg', 'cards_06.jpg'])
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('卡片 PDF')).click())
    const pdf = (await readFile(await waitFile('.pdf'))).toString('latin1')
    assert.equal((pdf.match(/\/Type\s*\/Page\b/g) ?? []).length, 2)
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载长图 PNG')).click())
    const longPng = (await readFile(await waitFile('.png'))).toString('base64')
    const size = await page.evaluate(async data => {
      const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode()
      return { width: image.naturalWidth, height: image.naturalHeight }
    }, longPng)
    assert.equal(size.height, 2 * 733 * 2)
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载 SVG')).click())
    let svgEntries
    for (let i = 0; i < 120; i++) {
      for (const name of (await readdir(folder)).filter(file => file.endsWith('.zip'))) {
        try {
          const entries = Object.keys((await JSZip.loadAsync(await readFile(join(folder, name)))).files).sort()
          if (entries.includes('cards_05.svg')) svgEntries = entries
        } catch { /* 下载仍在写入。 */ }
      }
      if (svgEntries) break
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.deepEqual(svgEntries, ['cards_05.svg', 'cards_06.svg'])
  } finally { await browser.close() }
})
