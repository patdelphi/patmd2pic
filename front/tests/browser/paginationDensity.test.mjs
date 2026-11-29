// 用真实长文验证分页利用率和正文完整性。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE, sample=process.env.MD2CARD_SAMPLE_PATH

test('自动分页优先填满页面并保留原文顺序', {skip:!(url&&executablePath&&sample),timeout:90000},async()=>{
 const markdown=await readFile(sample,'utf8');const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const results=[]
  for(const full of [true,false]){
   const page=await browser.newPage();await page.setViewport({width:1600,height:1100})
   await page.evaluateOnNewDocument(({markdown,full})=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md2card_editor_state',JSON.stringify({markdown,cardWidth:440,cardHeight:733,cardThemeId:'report-notebook',lockRatio35:false,fullHeight:full,autoPagination:!full,splitMode:false,showPageNumbers:false,logo:{dataUrl:null}}))}},{markdown,full})
   await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
   await page.waitForSelector('.card-export-root');await page.waitForFunction(()=>!document.body.textContent.includes('正在自动分页'),{timeout:90000})
   results.push(await page.evaluate(()=>({pages:[...document.querySelectorAll('.card-export-root')].map(card=>{const body=card.querySelector('.markdown-card-body');return body.getBoundingClientRect().height/body.parentElement.getBoundingClientRect().height}),text:[...document.querySelectorAll('.card-export-root .markdown-card-body')].map(body=>{const clone=body.cloneNode(true);clone.querySelectorAll('thead').forEach(header=>header.remove());return clone.textContent}).join('').replace(/\s/g,''),warnings:[...document.querySelectorAll('[role=alert]')].filter(x=>x.textContent.includes('该内容超出卡片')).length})));await page.close()
  }
  assert.equal(results[1].text,results[0].text);assert.equal(results[1].warnings,0)
  assert.ok(results[1].pages.length<=11,`分页数量 ${results[1].pages.length}`)
  assert.ok(results[1].pages.slice(0,-1).every(ratio=>ratio>=0.65),`正文不足六成半的页面: ${results[1].pages}`)
 }finally{await browser.close()}
})
