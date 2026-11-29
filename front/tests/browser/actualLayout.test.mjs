// 在真实浏览器布局中检查卡片内容与内部滚动区域的溢出判断。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const root = process.env.MD2CARD_BROWSER_TEST_MODULES
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE
const options = { skip: root && executablePath ? false : '未指定已有浏览器与测试工具路径' }

test('真实布局能区分正文和代码块溢出', options, async () => {
  const puppeteer = await import(pathToFileURL(join(root, 'puppeteer/lib/esm/puppeteer/puppeteer.js')).href)
  const esbuild = await import(pathToFileURL(join(root, 'esbuild/lib/main.js')).href)
  const source = await readFile(new URL('../../src/features/preview/cardContentFits.ts', import.meta.url), 'utf8')
  const script = await esbuild.transform(source, { loader: 'ts', format: 'iife', globalName: 'cardCheck' })
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--disable-gpu'] })
  try {
    const page = await browser.newPage()
    await page.setContent('<div id="card"><div id="area" style="width:200px;height:100px;overflow:hidden"><div class="markdown-card-body"><p>短正文</p></div></div></div>')
    await page.addScriptTag({ content: script.code })
    assert.equal(await page.evaluate(() => cardCheck.cardContentFits(document.querySelector('#card'))), true)
    await page.$eval('.markdown-card-body', body => { body.innerHTML = '<div style="height:200px">长内容</div>' })
    assert.equal(await page.evaluate(() => cardCheck.cardContentFits(document.querySelector('#card'))), false)
    await page.$eval('.markdown-card-body', body => { body.innerHTML = '<pre style="width:100px;overflow-x:auto;white-space:pre">abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz</pre>' })
    assert.equal(await page.evaluate(() => cardCheck.cardContentFits(document.querySelector('#card'))), false)
  } finally {
    await browser.close()
  }
})
