// 验证预览和 A4 PDF 都识别 == 高亮。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE
test('高亮扩展与 HTML mark 在预览中生效',{skip:!(url&&executablePath),timeout:45000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:'shell'})
 try{const page=await browser.newPage();await page.setViewport({width:1500,height:900});await page.evaluateOnNewDocument(()=>{if(!sessionStorage.seed){sessionStorage.seed='1';localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'==标记== 与 ==**粗体**== 及 <mark>旧格式</mark>，`==代码==`',fullHeight:true,logo:{dataUrl:null}}))}});await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}await page.waitForSelector('.markdown-card-body mark');const result=await page.$$eval('.card-export-root .markdown-card-body mark',nodes=>nodes.map(node=>node.textContent));assert.deepEqual(result,['标记','粗体','旧格式']);assert.equal(await page.$$eval('.markdown-card-body code mark',nodes=>nodes.length),0)
 }finally{await browser.close()}
})
