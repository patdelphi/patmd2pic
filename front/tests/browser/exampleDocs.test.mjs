// 检查无缓存示例、示例按钮的覆盖确认及 GitHub 和文档入口。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE

test('首次打开与示例按钮使用同一示例，不静默覆盖正文', {skip:!(url && executablePath),timeout:60000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const page=await browser.newPage();await page.setViewport({width:1600,height:1000})
  await page.evaluateOnNewDocument(()=>{if(!sessionStorage.getItem('sample-test-init')){localStorage.clear();sessionStorage.setItem('sample-test-init','1')}})
  await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
  await page.waitForSelector('.cm-content');await page.waitForFunction(()=>document.querySelector('.card-full-height .markdown-card-body')?.textContent.includes('ECharts'))
  const github=await page.$eval('a[aria-label="GitHub"]',el=>({href:el.href,icon:!!el.querySelector('svg')}));assert.equal(github.href,'https://github.com/patdelphi/patmd2pic');assert.equal(github.icon,true)
  await page.click('.cm-content');await page.keyboard.down('Control');await page.keyboard.press('KeyA');await page.keyboard.up('Control');await page.keyboard.type('my note')
  page.once('dialog',dialog=>void dialog.dismiss());await page.click('button[aria-label="加载示例"]');assert.match(await page.$eval('.cm-content',el=>el.textContent),/my note/)
  page.once('dialog',dialog=>void dialog.accept());await page.click('button[aria-label="加载示例"]');await page.waitForFunction(()=>document.querySelector('.card-full-height .markdown-card-body')?.textContent.includes('ECharts'))
  await page.waitForSelector('.card-full-height [data-diagram-kind="echarts"][data-diagram-state="ready"]',{timeout:30000})
  await page.waitForFunction(()=>document.querySelectorAll('.card-full-height [data-diagram-state="ready"]').length === 5,{timeout:30000})
  const exported=await page.evaluate(async()=>{const card=document.querySelector('.card-full-height'); const {exportNodeToPng}=await import('/src/export/exportPng.ts'); const image=new Image();image.src=await exportNodeToPng(card,1);await image.decode();return {height:image.height,cardHeight:card.offsetHeight,math:card.querySelectorAll('.katex').length}});assert.equal(exported.height,exported.cardHeight);assert.ok(exported.math>=2)
  await page.evaluate(()=>{window.location.hash='#/docs'});await page.waitForFunction(()=>document.body.textContent.includes('全文自适应高度')&&document.body.textContent.includes('ECharts')&&document.body.textContent.includes('Cloudflare'))
 }finally{await browser.close()}
})

test('已有草稿和主动清空的正文不会被示例覆盖', {skip:!(url && executablePath),timeout:30000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  for(const markdown of ['已有正文','']){
   const page=await browser.newPage()
   await page.evaluateOnNewDocument(markdown=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem('md2card_editor_state',JSON.stringify({markdown}));sessionStorage.setItem('seeded','1')}},markdown)
   await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
   await page.waitForSelector('.cm-content');assert.equal(await page.$eval('.cm-content',el=>el.textContent.trim()),markdown);await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('.cm-content');assert.equal(await page.$eval('.cm-content',el=>el.textContent.trim()),markdown);await page.close()
  }
 }finally{await browser.close()}
})
