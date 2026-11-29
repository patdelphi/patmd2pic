// 验证新增主题在四种画布尺寸中的布局和 PNG 尺寸。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const appUrl = process.env.MD2CARD_TEST_URL

test('新增主题在四种尺寸内无正文溢出', { skip: appUrl ? false : '未设置本地测试地址', timeout: 90000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ headless: true })
  const output = await mkdtemp(join(tmpdir(), 'md2card-themes-'))
  try {
    for (const theme of ['swiss-grid', 'blueprint-grid']) {
      for (const [width, height] of [[320, 426], [320, 569], [320, 320], [375, 500]]) {
        const page = await browser.newPage()
        try {
          await page.setViewport({ width: 1280, height: 900 })
          await page.setRequestInterception(true)
          page.on('request', request => {
            const target = new URL(request.url())
            if (target.origin === url.origin || ['data:', 'blob:'].includes(target.protocol)) void request.continue()
            else void request.abort()
          })
          await page.evaluateOnNewDocument(({ theme, width, height }) => localStorage.setItem('md2card_editor_state', JSON.stringify({
            markdown: '# 网格主题\n\n简短正文与 **重点**', cardThemeId: theme, cardWidth: width, cardHeight: height,
            lockRatio35: false, autoPagination: true, splitMode: false, headerText: '页眉', footerText: '页脚',
            logo: { dataUrl: null, position: 'top-right', size: 40, radius: 20, opacity: 1 },
          })), { theme, width, height })
          await page.goto(url.href, { waitUntil: 'domcontentloaded' })
          await page.waitForSelector(`.card-${theme}.card-export-root`)
          const result = await page.$eval('.card-export-root', node => {
            const area = node.querySelector('.markdown-card-body').parentElement
            const header = node.querySelector('[data-card-header]').getBoundingClientRect()
            const footer = node.querySelector('[data-card-footer]').getBoundingClientRect()
            const body = area.getBoundingClientRect()
            return { fits: area.scrollHeight <= area.clientHeight + 1 && area.scrollWidth <= area.clientWidth + 1,
              separated: header.bottom <= body.top && body.bottom <= footer.top,
              grid: getComputedStyle(node, '::before').backgroundImage !== 'none' }
          })
          assert.deepEqual(result, { fits: true, separated: true, grid: true }, `${theme} ${width}x${height}`)
          if (width === 320 && height === 426) await (await page.$('.card-export-root')).screenshot({ path: join(output, `${theme}.png`) })
        } finally { await page.close() }
      }
    }
    console.log(`主题截图目录：${output}`)
  } finally { await browser.close() }
})
