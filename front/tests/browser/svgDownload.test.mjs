// 验证实际下载的单张 SVG 和多张 SVG ZIP 均为 SVG XML。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const appUrl = process.env.MD2CARD_TEST_URL

test('单张 SVG 和 SVG ZIP 内容可解析', { skip: appUrl ? false : '未设置本地测试地址', timeout: 60000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const { default: JSZip } = await import('jszip')
  const browser = await puppeteer.launch({ headless: true })
  try {
    for (const count of [1, 2]) {
      const page = await browser.newPage()
      try {
        await page.setViewport({ width: 1280, height: 900 })
        await page.setRequestInterception(true)
        page.on('request', request => {
          const target = new URL(request.url())
          if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
          else void request.abort()
        })
        await page.evaluateOnNewDocument(pages => localStorage.setItem('md2card_editor_state', JSON.stringify({
          markdown: pages === 1 ? '# 单张' : '# 第一张\n===\n# 第二张', splitMode: true, autoPagination: false,
          logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
        })), count)
        await page.goto(url.href, { waitUntil: 'domcontentloaded' })
        await page.waitForFunction(expected => document.querySelectorAll('.card-export-root').length === expected, {}, count)
        const folder = await mkdtemp(join(tmpdir(), 'md2card-svg-'))
        const cdp = await page.createCDPSession()
        await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
        await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.includes('下载 SVG')).click())
        let path
        const end = Date.now() + 15000
        while (Date.now() < end) {
          const name = (await readdir(folder)).find(file => file.endsWith(count === 1 ? '.svg' : '.zip'))
          if (name) { path = join(folder, name); break }
          await new Promise(resolve => setTimeout(resolve, 100))
        }
        assert.ok(path, 'SVG 下载未完成')
        const bytes = await readFile(path)
        const files = count === 1 ? [bytes.toString('utf8')] : await (async () => {
          const zip = await JSZip.loadAsync(bytes)
          const entries = Object.values(zip.files).filter(entry => !entry.dir)
          assert.equal(entries.length, 2)
          return Promise.all(entries.map(entry => entry.async('string')))
        })()
        for (const svg of files) {
          assert.match(svg.trimStart(), /^<svg\b/, '下载内容必须是 SVG XML')
          const valid = await page.evaluate(text => !new DOMParser().parseFromString(text, 'image/svg+xml').querySelector('parsererror'), svg)
          assert.equal(valid, true, 'SVG XML 必须可解析')
        }
      } finally { await page.close() }
    }
  } finally { await browser.close() }
})
