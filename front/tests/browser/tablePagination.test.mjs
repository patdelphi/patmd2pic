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

test('宽表格在分页、全文和 A4 排版中完整换行且没有内部滚动', {skip:!(url&&executablePath),timeout:90000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const markdown='| 项目 | 长文本 | 说明 |\n| --- | --- | --- |\n| 甲 | '+('Supercalifragilisticexpialidocious'.repeat(3))+' | '+('很长的说明内容'.repeat(8))+' |'
  for(const full of [false,true]){
   const page=await browser.newPage();await page.setViewport({width:1600,height:1100})
   await page.evaluateOnNewDocument(({markdown,full})=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md2card_editor_state',JSON.stringify({markdown,cardWidth:440,cardHeight:1000,lockRatio35:false,fullHeight:full,autoPagination:!full,splitMode:false,exportScale:1,logo:{dataUrl:null}}))}},{markdown,full})
   await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
   await page.waitForSelector('.card-export-root table');await page.waitForFunction(()=>!document.body.textContent.includes('正在自动分页'),{timeout:60000})
   const layouts=await page.evaluate(()=>{const table=document.querySelector('.card-export-root table');const wrapper=table.parentElement;const a4=wrapper.closest('.markdown-card-body').cloneNode(true);a4.style.width='682px';document.body.appendChild(a4);const check=t=>({overflowX:getComputedStyle(t.parentElement).overflowX,overflowY:getComputedStyle(t.parentElement).overflowY,width:t.scrollWidth-t.parentElement.clientWidth,cells:[...t.querySelectorAll('th,td')].map(c=>c.scrollWidth-c.clientWidth)});const result=[check(table),check(a4.querySelector('table'))];a4.remove();return result})
   for(const layout of layouts){assert.equal(layout.overflowX,'visible');assert.equal(layout.overflowY,'visible');assert.ok(layout.width<=1,JSON.stringify(layout));assert.ok(layout.cells.every(n=>n<=1),JSON.stringify(layout))}
   await page.close()
  }
 }finally{await browser.close()}
})

test('多列表格适应窄卡片和 A4 内容宽度', {skip:!(url&&executablePath),timeout:90000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  for(const columns of [10,30]){
   const row=(v)=>'| '+Array(columns).fill(v).join(' | ')+' |';const markdown=[row('标题'),row('---'),row('数据')].join('\n')
   for(const full of [false,true]){
    const page=await browser.newPage();await page.setViewport({width:1600,height:1100})
    await page.evaluateOnNewDocument(({markdown,full})=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md2card_editor_state',JSON.stringify({markdown,cardWidth:320,cardHeight:1000,lockRatio35:false,fullHeight:full,autoPagination:!full,splitMode:false,exportScale:1,logo:{dataUrl:null}}))}},{markdown,full})
    await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
    await page.waitForSelector('.card-export-root table');await page.waitForFunction(()=>!document.body.textContent.includes('正在自动分页'),{timeout:60000})
    const results=await page.evaluate(()=>{const table=document.querySelector('.card-export-root table');const clone=table.closest('.markdown-card-body').cloneNode(true);clone.style.width='682px';document.body.appendChild(clone);const sizes=t=>({width:t.getBoundingClientRect().width,available:t.parentElement.getBoundingClientRect().width,cells:t.querySelectorAll('td').length,bodyOverflow:t.closest('.markdown-card-body').scrollWidth-t.closest('.markdown-card-body').clientWidth});const result=[sizes(table),sizes(clone.querySelector('table'))];clone.remove();return result})
    for(const result of results){assert.equal(result.cells,columns);assert.ok(result.width<=result.available+1,JSON.stringify(result));assert.ok(result.bodyOverflow<=1,JSON.stringify(result))}
    if(full){
     const exported=await page.evaluate(async()=>{const {exportNodeToPng}=await import('/src/export/exportPng.ts');const img=new Image();img.src=await exportNodeToPng(document.querySelector('.card-export-root'),1);await img.decode();return {width:img.naturalWidth,height:img.naturalHeight}})
     assert.equal(exported.width,320);assert.ok(exported.height>0)
    }
    await page.close()
   }
  }
 }finally{await browser.close()}
})

test('拆分宽表开关同时作用于预览、分页、A4，且保留编辑器原文', {skip:!(url&&executablePath),timeout:120000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const source='| 名称 | A | B | C | D | E |\n| --- | --- | --- | --- | --- | --- |\n| 第一行 | 甲 | 乙 | 丙 | 丁 | 戊 |'
  const page=await open(browser,source,1000)
  await page.waitForSelector('#split-wide-tables');await page.evaluate(()=>document.querySelector('#split-wide-tables').click())
  await page.waitForFunction(()=>!document.body.textContent.includes('正在自动分页')&&document.querySelectorAll('.card-export-root table').length>=2,{timeout:60000})
  const tables=await page.$$eval('.card-export-root table',nodes=>nodes.map(table=>({headers:[...table.querySelectorAll('th')].map(node=>node.textContent),rows:[...table.querySelectorAll('tbody tr')].map(node=>node.textContent)})))
  assert.equal(tables.length,2);assert.deepEqual(tables.map(table=>table.headers),[['名称','A','B','C'],['名称','D','E']]);assert.ok(tables.every(table=>table.rows[0].includes('第一行')))
  await page.evaluate(()=>{window.__a4Headers=[];const observer=new MutationObserver(()=>{const tables=[...document.querySelectorAll('table')].filter(table=>!table.closest('.card-export-root'));if(tables.length)window.__a4Headers=tables.map(table=>[...table.querySelectorAll('th')].map(node=>node.textContent))});observer.observe(document.body,{childList:true,subtree:true})})
  await download(page,'A4 文档 PDF');assert.deepEqual(await page.evaluate(()=>window.__a4Headers),[['名称','A','B','C'],['名称','D','E']])
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('md2card_editor_state')).markdown);assert.equal(saved,source)
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('md2card_editor_state')||'{}').splitWideTables===true,{timeout:10000})
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!document.body.textContent.includes('正在自动分页')&&document.querySelectorAll('.card-export-root table').length===2,{timeout:60000})
  assert.equal(await page.$eval('#split-wide-tables',node=>node.getAttribute('data-state')),'checked')
  await page.evaluate(()=>document.querySelector('#split-wide-tables').click());await page.waitForFunction(()=>!document.body.textContent.includes('正在自动分页')&&document.querySelectorAll('.card-export-root table').length===1,{timeout:60000})
 }finally{await browser.close()}
})

test('原文表格自动拆页，不丢行且可以导出两种 PDF', {skip:!(url&&executablePath&&sample),timeout:120000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const page=await open(browser,await readFile(sample,'utf8'));const info=await page.evaluate(()=>({warning:document.body.textContent.includes('该内容超出卡片'),tables:[...document.querySelectorAll('.card-export-root table')].map(t=>({heading:t.querySelector('thead')?.textContent,rows:[...t.querySelectorAll('tbody tr')].map(r=>r.textContent)}))}))
  assert.equal(info.warning,false);assert.ok(info.tables.length>1);assert.ok(info.tables.every(t=>t.heading.includes('投资标的')))
  // 长行可能在卡片之间继续，四个原始项目仍须各出现一次。
  const rows=info.tables.flatMap(t=>t.rows);assert.ok(rows.length>=4);for(const name of ['Anthropic','存储芯片','现货算力','通用机器人'])assert.equal(rows.filter(row=>row.includes(name)).length,1,name)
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

test('A4 PDF 能将超长表格行按文字行拆到多页', {skip:!(url&&executablePath),timeout:120000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const page=await open(browser,'| 项目 | 说明 |\n| --- | --- |\n| 项目 | '+('这是需要完整保留的长文本内容。'.repeat(500))+' |',733)
  const pdf=await download(page,'A4 文档 PDF');assert.ok((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)??[]).length>1)
 }finally{await browser.close()}
})

test('A4 长文可在 2 倍分辨率下逐页导出', {skip:!(url&&executablePath),timeout:180000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:'shell'})
 try{
  const page=await open(browser,'# 测试',733);const folder=await mkdtemp(join(tmpdir(),'md2pic-long-a4-'));const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:folder})
  const count=220;const source='# 长文\n\n'+('这是用于检查 A4 长文导出的测试段落。\n\n').repeat(count)
  await page.evaluate(async markdown=>{const {exportMarkdownToA4Pdf}=await import('/src/export/exportPdf.ts');await exportMarkdownToA4Pdf(markdown,{'--card-bg':'#fff','--card-fg':'#111'}, {},2,'long-a4.pdf',false)},source)
  for(let i=0;i<200;i++){if((await readdir(folder)).includes('long-a4.pdf')){const bytes=await readFile(join(folder,'long-a4.pdf'));assert.ok((bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)??[]).length>=8);return}await new Promise(resolve=>setTimeout(resolve,100))}
  assert.fail('A4 PDF 未下载')
 }finally{await browser.close()}
})

test('引用式链接长文自动分页并可导出卡片 PDF', {skip:!(url&&executablePath),timeout:90000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:'shell'})
 try{
  const source='[参考][id]\n\n'+('这是普通正文。\n\n'.repeat(80))+'[id]: https://example.com'
  const page=await open(browser,source,733);assert.ok(await page.$$eval('.card-export-root',nodes=>nodes.length)>1)
  assert.equal(await page.evaluate(()=>document.body.textContent.includes('该内容超出卡片')),false)
  assert.equal(await page.$eval('.card-export-root .markdown-card-body a',node=>node.getAttribute('href')),'https://example.com')
  await download(page,'卡片 PDF')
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
