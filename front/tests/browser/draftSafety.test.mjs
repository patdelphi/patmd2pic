// 验证快速切换和多标签页不会静默丢失正文。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE
async function launch(){const {default:puppeteer}=await import('puppeteer');return puppeteer.launch({executablePath,headless:'shell'})}
async function open(browser){const page=await browser.newPage();await page.setViewport({width:1280,height:900});await page.evaluateOnNewDocument(()=>{if(!sessionStorage.seed){sessionStorage.seed='1';localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'初始',fullHeight:true,logo:{dataUrl:null}}))}});await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}await page.waitForSelector('.cm-content');return page}
test('快速切换布局或文档页时保留刚输入的正文',{skip:!(url&&executablePath),timeout:60000},async()=>{const b=await launch();try{for(const mode of ['resize','docs']){const p=await open(b);await p.click('.cm-content');await p.keyboard.press('End');await p.keyboard.type('XYZ');if(mode==='resize'){await p.setViewport({width:900,height:900});await p.waitForSelector('nav')}else{await p.evaluate(()=>document.querySelector('a[href="#/docs"]').click());await p.waitForFunction(()=>location.hash==='#/docs');await p.goto(url,{waitUntil:'domcontentloaded'})}await p.waitForSelector('.cm-content');assert.match(await p.$eval('.cm-content',e=>e.textContent),/初始XYZ/);await p.close()}}finally{await b.close()}})
test('另一个标签修改主题不能覆盖已保存的正文',{skip:!(url&&executablePath),timeout:60000},async()=>{const b=await launch();try{const a=await open(b);const c=await b.newPage();await c.setViewport({width:1280,height:900});await c.goto(url,{waitUntil:'domcontentloaded'});await c.waitForSelector('.cm-content');await new Promise(r=>setTimeout(r,2000));await a.click('.cm-content');await a.keyboard.press('End');await a.keyboard.type('XYZ');await a.waitForFunction(()=>JSON.parse(localStorage.getItem('md2card_editor_state')).markdown.includes('XYZ'),{timeout:10000});await c.click('button[title="切换到亮色模式"],button[title="切换到暗色模式"]');await c.waitForFunction(()=>document.body.textContent.includes('其他标签页已修改本地数据'),{timeout:10000});assert.match(await a.evaluate(()=>JSON.parse(localStorage.getItem('md2card_editor_state')).markdown),/初始XYZ/)}finally{await b.close()}})
test('另一个标签页不能覆盖已经更新的文档库',{skip:!(url&&executablePath),timeout:60000},async()=>{const b=await launch();try{const a=await open(b);const c=await b.newPage();await c.setViewport({width:1280,height:900});await c.goto(url,{waitUntil:'domcontentloaded'});await c.waitForSelector('#local-documents');a.on('dialog',dialog=>void dialog.accept('新文档甲'));c.on('dialog',dialog=>void dialog.accept('新文档乙'));await a.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='新建').click());await a.waitForFunction(()=>document.querySelector('#local-documents').options.length===2);await c.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='新建').click());await c.waitForFunction(()=>document.body.textContent.includes('其他标签页已修改本地数据'));const names=await a.evaluate(()=>JSON.parse(localStorage.getItem('md2card_document_library_v1')).documents.map(x=>x.name));assert.deepEqual(names,['当前文档','新文档甲'])}finally{await b.close()}})

test('文档切换后旧标签不能生成错位的完整备份',{skip:!(url&&executablePath),timeout:60000},async()=>{
 const b=await launch();try{const a=await open(b);const c=await b.newPage();await c.setViewport({width:1280,height:900});await c.goto(url,{waitUntil:'domcontentloaded'});await c.waitForSelector('#local-documents')
 a.on('dialog',dialog=>void dialog.accept('文档乙'));await a.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='新建').click());await a.waitForFunction(()=>document.querySelector('#local-documents').options.length===2)
 await c.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='备份全部文档').click());await c.waitForFunction(()=>document.body.textContent.includes('其他标签页已修改本地数据'))
 }finally{await b.close()}
})

test('其他标签更新预设和文案后拒绝旧标签覆盖',{skip:!(url&&executablePath),timeout:60000},async()=>{
 const b=await launch();try{const a=await open(b);const c=await b.newPage();await c.setViewport({width:1500,height:1000});await c.goto(url,{waitUntil:'domcontentloaded'});await c.waitForSelector('[aria-label="应用样式预设"]')
 await a.evaluate(()=>{localStorage.setItem('md2card_style_presets_v1',JSON.stringify([{id:'new',name:'新预设',style:{}}]));localStorage.setItem('md2card_snippets',JSON.stringify([{id:'new',label:'新文案',content:'新内容'}]))})
 c.on('dialog',dialog=>void dialog.accept('旧预设'));await c.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='保存样式预设').click());await c.waitForFunction(()=>document.body.textContent.includes('其他标签页已修改本地数据'))
 await c.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent.includes('常用文案')).click());await c.click('button[title="管理文案"]');await c.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent.includes('新增文案')).click());await c.type('input[placeholder="标题"]','旧文案');await c.type('textarea[placeholder="内容（支持 Markdown）"]','旧内容');await c.evaluate(()=>[...document.querySelectorAll('button')].find(x=>x.textContent==='保存').click())
 assert.equal(await c.$eval('input[placeholder="标题"]',el=>el.value),'旧文案')
 assert.equal(await a.evaluate(()=>JSON.parse(localStorage.getItem('md2card_style_presets_v1'))[0].name),'新预设');assert.equal(await a.evaluate(()=>JSON.parse(localStorage.getItem('md2card_snippets'))[0].label),'新文案')
 }finally{await b.close()}
})

test('只有持锁标签页可保存，关闭持锁页后可刷新接管',{skip:!(url&&executablePath),timeout:60000},async()=>{
 const b=await launch();try{const a=await open(b);const c=await b.newPage();await c.setViewport({width:1280,height:900});await c.goto(url,{waitUntil:'domcontentloaded'});await c.waitForSelector('.cm-content')
 await c.waitForFunction(()=>document.body.textContent.includes('当前页面无法保存'));await c.click('.cm-content');await c.keyboard.press('End');await c.keyboard.type('BLOCKED')
 await new Promise(resolve=>setTimeout(resolve,2200));assert.doesNotMatch(await a.evaluate(()=>JSON.parse(localStorage.getItem('md2card_editor_state')).markdown),/BLOCKED/)
 c.on('dialog',dialog=>void dialog.accept());await a.close();await c.reload({waitUntil:'domcontentloaded'});await c.waitForSelector('.cm-content');await c.click('.cm-content');await c.keyboard.press('End');await c.keyboard.type('SAVED')
 await c.waitForFunction(()=>JSON.parse(localStorage.getItem('md2card_editor_state')).markdown.includes('SAVED'),{timeout:10000})
 }finally{await b.close()}
})
