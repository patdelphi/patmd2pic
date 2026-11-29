// 在浏览器验证导入确认、损坏文件和存储失败保护。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const appUrl = process.env.MD2CARD_TEST_URL

test('导入项目会确认并恢复正文与主题，错误文件不会覆盖', { skip: !appUrl, timeout: 45000 }, async () => {
  const url = new URL(appUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  const { default: puppeteer } = await import('puppeteer')
  const folder = await mkdtemp(join(tmpdir(), 'md2card-backup-test-'))
  const good = join(folder, 'good.json')
  const bad = join(folder, 'bad.json')
  await writeFile(good, JSON.stringify({ format: 'md2card-project', version: 1, editor: { markdown: '# 恢复的内容', cardThemeId: 'blueprint-grid' } }))
  await writeFile(bad, '{broken')
  const browser = await puppeteer.launch({ headless: true })
  try {
    const page = await browser.newPage()
    page.on('dialog', dialog => void dialog.accept())
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 原本内容' })))
    await page.goto(url.href, { waitUntil: 'domcontentloaded' })
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent === '备份项目').click())
    let backup
    for (let i = 0; i < 100; i++) {
      if ((await readdir(folder)).includes('md2card-project.json')) { backup = join(folder, 'md2card-project.json'); break }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(backup)
    const saved = JSON.parse((await readFile(backup, 'utf8')).replace(/^\uFEFF/, ''))
    assert.equal(saved.editor.markdown, '# 原本内容')
    const input = await page.$('input[accept=".json,application/json"]')
    assert.ok(input)
    await input.uploadFile(bad)
    await page.waitForFunction(() => document.body.textContent.includes('项目文件不是有效的 JSON'))
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /原本内容/)
    await input.uploadFile(good)
    await page.waitForFunction(() => document.querySelector('.markdown-card-body')?.textContent?.includes('恢复的内容'))
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('md2card_editor_state')).cardThemeId === 'blueprint-grid')
    await page.evaluate(() => {
      const original = Storage.prototype.setItem
      Storage.prototype.setItem = function(key, value) {
        if (key === 'md2card_editor_state') throw new DOMException('模拟存储空间不足', 'QuotaExceededError')
        return original.call(this, key, value)
      }
    })
    const newer = join(folder, 'newer.json')
    await writeFile(newer, JSON.stringify({ format: 'md2card-project', version: 1, editor: { markdown: '# 不应替换' } }))
    await input.uploadFile(newer)
    await page.waitForFunction(() => document.body.textContent.includes('模拟存储空间不足'))
    assert.match(await page.$eval('.markdown-card-body', node => node.textContent), /恢复的内容/)
  } finally { await browser.close() }
})
