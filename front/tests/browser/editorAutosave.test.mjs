// 离开页面时将 CodeMirror 尚未防抖同步的内容写入草稿。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE

test('pagehide 时保留最后输入的正文和当前设置', {skip:!(url && executablePath),timeout:30000},async()=>{
  const {default:puppeteer}=await import('puppeteer'); const browser=await puppeteer.launch({executablePath,headless:true})
  try {
    const page=await browser.newPage()
    await page.evaluateOnNewDocument(()=>localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'原文',cardWidth:440,cardThemeId:'blue-modern',fullHeight:true})))
    await page.goto(url,{waitUntil:'domcontentloaded'})
    if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
    await page.waitForSelector('.cm-content')
    await page.click('.cm-content'); await page.keyboard.press('End'); await page.keyboard.type('Z')
    const stored=await page.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide')); return JSON.parse(localStorage.getItem('md2card_editor_state'))})
    assert.equal(stored.markdown,'原文Z'); assert.equal(stored.cardThemeId,'blue-modern')
  } finally {await browser.close()}
})
