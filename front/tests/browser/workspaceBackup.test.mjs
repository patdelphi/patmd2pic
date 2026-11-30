// 验证完整工作区恢复后重新加载，旧草稿不会在退出事件中覆盖新内容。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { encodeWorkspace } from '../../src/state/workspaceBackup.ts'
const url = process.env.MD2CARD_TEST_URL, executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('恢复全部文档后重新加载并保留备份正文', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: 'shell' })
  try {
    const editor = { markdown: '# 恢复的正文', fullHeight: true, logo: { dataUrl: null } }
    const values = { md2card_document_library_v1: JSON.stringify({ version: 1, activeId: 'a', documents: [{ id: 'a', name: '恢复文档', editor, history: [] }] }) }
    const db = { getItem: key => values[key] ?? null }
    const path = join(await mkdtemp(join(tmpdir(), 'md2card-workspace-')), 'backup.json')
    await writeFile(path, encodeWorkspace(db, editor), 'utf8')
    const page = await browser.newPage(); await page.setViewport({ width: 1500, height: 1000 })
    await page.evaluateOnNewDocument(() => { if (!sessionStorage.seed) { sessionStorage.seed = '1'; localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 旧正文', fullHeight: true, logo: { dataUrl: null } })) } })
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForSelector('[aria-label="选择工作区备份"]')
    page.on('dialog', dialog => void dialog.accept())
    await (await page.$('[aria-label="选择工作区备份"]')).uploadFile(path)
    await page.waitForFunction(() => document.querySelector('.cm-content')?.textContent.includes('恢复的正文'), { timeout: 25000 })
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md2card_editor_state')).markdown), '# 恢复的正文')
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md2card_document_library_v1')).documents[0].name), '恢复文档')
  } finally { await browser.close() }
})

test('导入失败并成功回滚后可继续保存当前编辑', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: 'shell' })
  try {
    const editor = { markdown: '# 导入正文' }
    const db = { getItem: key => key === 'md2card_style_presets_v1' ? '[]' : null }
    const path = join(await mkdtemp(join(tmpdir(), 'md2card-rollback-')), 'backup.json'); await writeFile(path, encodeWorkspace(db, editor), 'utf8')
    const page = await browser.newPage(); await page.setViewport({ width: 1500, height: 1000 })
    await page.evaluateOnNewDocument(() => { if (!sessionStorage.seed) { sessionStorage.seed = '1'; localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 原文', fullHeight: true, logo: { dataUrl: null } })) } })
    await page.goto(url, { waitUntil: 'domcontentloaded' }); if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForSelector('.cm-content'); await page.click('.cm-content'); await page.keyboard.press('End'); await page.keyboard.type('未存')
    await page.evaluate(() => { const original = Storage.prototype.setItem; let fail = true; Storage.prototype.setItem = function(key, value) { if (key === 'md2card_style_presets_v1' && fail) { fail = false; throw new Error('模拟写入失败') } return original.call(this, key, value) } })
    page.on('dialog', dialog => void dialog.accept()); await (await page.$('[aria-label="选择工作区备份"]')).uploadFile(path)
    await page.waitForFunction(() => document.body.textContent.includes('模拟写入失败'))
    await page.click('.cm-content'); await page.keyboard.press('End'); await page.keyboard.type('继续')
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('md2card_editor_state')).markdown.includes('未存继续'), { timeout: 12000 })
  } finally { await browser.close() }
})

test('启动时在编辑器读写之前还原中断的工作区', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: 'shell' })
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1500, height: 1000 })
    await page.evaluateOnNewDocument(() => {
      if (sessionStorage.seed) return
      sessionStorage.seed = '1'
      const before = { md2card_editor_state: JSON.stringify({ markdown: '# 原文' }), md2card_document_library_v1: null, md2card_style_presets_v1: null, md2card_snippets: null, md2card_ai_templates: null }
      localStorage.setItem('md2card_workspace_recovery_v1', JSON.stringify({ startedAt: Date.now() - 120000, before }))
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 不完整的新文' }))
    })
    await page.goto(url, { waitUntil: 'domcontentloaded' }); if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForFunction(() => document.querySelector('.cm-content')?.textContent.includes('原文'))
    assert.equal(await page.evaluate(() => localStorage.getItem('md2card_workspace_recovery_v1')), null)
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md2card_editor_state')).markdown), '# 原文')
  } finally { await browser.close() }
})

test('其他标签可能正在恢复时，不立即回滚或启动编辑器', { skip: !(url && executablePath), timeout: 45000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: 'shell' })
  try {
    const owner = await browser.newPage()
    await owner.goto(url, { waitUntil: 'domcontentloaded' }); if (await owner.$('#code')) { await owner.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await owner.click('#login button') }
    await owner.waitForSelector('.cm-content')
    await owner.evaluate(() => {
      const before = { md2card_editor_state: JSON.stringify({ markdown: '# 原文' }), md2card_document_library_v1: null, md2card_style_presets_v1: null, md2card_snippets: null, md2card_ai_templates: null }
      localStorage.setItem('md2card_workspace_recovery_v1', JSON.stringify({ startedAt: Date.now() - 120000, before }))
      localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 正在恢复' }))
    })
    const page = await browser.newPage()
    await page.goto(url, { waitUntil: 'domcontentloaded' }); if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') }
    await page.waitForFunction(() => document.body.textContent.includes('工作区恢复未完成'))
    assert.equal(await page.$('.cm-content'), null)
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('md2card_editor_state')).markdown), '# 正在恢复')
  } finally { await browser.close() }
})
