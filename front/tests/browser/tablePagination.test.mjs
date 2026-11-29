// 使用真实 Markdown 验证表格分页、表头重复及两种 PDF 导出。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE, sample=process.env.MD2CARD_SAMPLE_PATH
async function open(browser, markdown, height=733){
 const page=await browser.newPage();await page.setViewport({width:1600,height:1100})
 await page.evaluateOnNewDocument(({markdown,height})=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md2card_editor_state',JSON.stringify({markdown,cardWidth:440,cardHeight:height,lockRatio35:false,fullHeight:false,autoPagination:true,splitMode:false,exportScale:1,logo:{dataUrl:null}}))}},{markdown,height})
 await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
 await page.waitForSelector('.card-export-root',{timeout:30000});await page.waitForFunction(()=>!document.body.textContent.includes('正在自动分页'),{timeout:90000});return page
}
async function download(page,label){
 const folder=await mkdtemp(join(tmpdir(),'md2pic-table-pdf-'));const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:folder})
 const status=await page.evaluate(label=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(label));if(!b)throw Error('没有找到按钮 '+label);if(b.disabled)return 'disabled';b.click();return 'clicked'},label);assert.equal(status,'clicked');page.on('pageerror',error=>console.log('PAGE_ERROR',error.message));page.on('console',msg=>{if(msg.type()==='error')console.log('BROWSER_ERROR',msg.text().slice(0,300))})
 for(let i=0;i<750;i++){const file=(await readdir(folder)).find(name=>name.endsWith('.pdf'));if(file){const data=await readFile(join(folder,file));assert.equal(data.subarray(0,5).toString(),'%PDF-');return data}await new Promise(resolve=>setTimeout(resolve,100))}
 throw new Error(label+' 下载未完成：'+await page.evaluate(()=>[...document.querySelectorAll('[data-sonner-toast]')].map(x=>x.innerText).join(' | ')))
}

test('原文表格自动拆页，不丢行且可以导出两种 PDF', {skip:!(url&&executablePath&&sample),timeout:120000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const page=await open(browser,await readFile(sample,'utf8'));const info=await page.evaluate(()=>({warning:document.body.textContent.includes('该内容超出卡片'),tables:[...document.querySelectorAll('.card-export-root table')].map(t=>({heading:t.querySelector('thead')?.textContent,rows:[...t.querySelectorAll('tbody tr')].map(r=>r.textContent)}))}))
  assert.equal(info.warning,false);assert.ok(info.tables.length>1);assert.ok(info.tables.every(t=>t.heading.includes('投资标的')))
  const rows=info.tables.flatMap(t=>t.rows);assert.equal(rows.length,4);for(const name of ['Anthropic','存储芯片','现货算力','通用机器人'])assert.equal(rows.filter(row=>row.includes(name)).length,1,name)
  const cardPdf=await download(page,'卡片 PDF');const a4Pdf=await download(page,'A4 文档 PDF');assert.ok((cardPdf.toString('latin1').match(/\/Type\s*\/Page\b/g)??[]).length>1);assert.ok((a4Pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)??[]).length>1)
 }finally{await browser.close()}
})

test('单行超高时卡片 PDF 被阻止，A4 文档 PDF 仍可独立导出', {skip:!(url&&executablePath),timeout:90000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const page=await open(browser,'| 项目 | 说明 |\n| --- | --- |\n| 测试 | '+ '**' + '长内容'.repeat(60)+'** |',200)
  assert.equal(await page.evaluate(()=>document.body.textContent.includes('该内容超出卡片')),true)
  const cardDisabled=await page.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent.includes('卡片 PDF')).disabled);assert.equal(cardDisabled,true)
  await download(page,'A4 文档 PDF')
 }finally{await browser.close()}
})

test('A4 PDF 中长表格在行之间分页，不要求整表放进一页', {skip:!(url&&executablePath),timeout:90000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const rows=Array.from({length:60},(_,i)=>`| 项目${i} | 数据${i} |`).join('\n')
  const page=await open(browser,'| 项目 | 数值 |\n| --- | --- |\n'+rows,733)
  await download(page,'A4 文档 PDF')
 }finally{await browser.close()}
})

test('原文在小卡片分页后正文顺序和全文预览一致', {skip:!(url&&executablePath&&sample),timeout:90000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const markdown=await readFile(sample,'utf8');const result=[]
  for(const full of [true,false]){
   const page=await browser.newPage()
   await page.evaluateOnNewDocument(({markdown,full})=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md2card_editor_state',JSON.stringify({markdown,cardWidth:320,cardHeight:426,lockRatio35:false,fullHeight:full,autoPagination:!full,splitMode:false,logo:{dataUrl:null}}))}},{markdown,full})
   await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
   await page.waitForSelector('.card-export-root');await page.waitForFunction(()=>!document.body.textContent.includes('正在自动分页'),{timeout:90000})
   result.push(await page.evaluate(()=>({text:[...document.querySelectorAll('.card-export-root .markdown-card-body')].map(el=>{const c=el.cloneNode(true);c.querySelectorAll('thead').forEach(x=>x.remove());return c.textContent}).join('').replace(/\s/g,''),warnings:[...document.querySelectorAll('[role=alert]')].filter(x=>x.textContent.includes('该内容超出卡片')).length})));await page.close()
  }
  assert.equal(result[1].warnings,0);assert.equal(result[1].text,result[0].text)
 }finally{await browser.close()}
})
