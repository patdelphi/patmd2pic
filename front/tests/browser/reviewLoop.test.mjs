// 复现文档页占锁、单项目导入竞争和非持锁标签退出。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const url = process.env.MD2CARD_TEST_URL, executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE
async function setup() { const { default: puppeteer } = await import('puppeteer'); return puppeteer.launch({ executablePath, headless: 'shell' }) }
async function open(browser, hash) { const page = await browser.newPage(); await page.setViewport({ width: 1500, height: 1000 }); const target = new URL(url); target.hash = hash; await page.goto(target.href, { waitUntil: 'domcontentloaded' }); if (await page.$('#code')) { await page.type('#code', process.env.MD2CARD_TEST_AUTH_CODE); await page.click('#login button') } return page }
const options = { skip: !(url && executablePath), timeout: 60000 }

test('文档页不占用编辑锁，编辑器仍可保存', options, async () => {
 const b = await setup(); try { const docs = await open(b, '#/docs'); await docs.waitForFunction(() => document.body.textContent.includes('快捷键')); await docs.evaluate(() => localStorage.setItem('md2card_editor_state', JSON.stringify({markdown:'初始',fullHeight:true,logo:{dataUrl:null}}))); const app = await open(b, '#/app'); await app.waitForSelector('.cm-content'); await app.click('.cm-content'); await app.keyboard.press('End'); await app.keyboard.type('DOCSLOCK'); await app.waitForFunction(() => JSON.parse(localStorage.getItem('md2card_editor_state')).markdown.includes('DOCSLOCK'), { timeout: 10000 }); assert.equal(await app.evaluate(() => document.body.textContent.includes('当前页面无法保存')), false) } finally { await b.close() }
})

test('从编辑器进入文档页前保存正文并释放锁', options, async () => {
 const b=await setup();try{const owner=await open(b,'#/app');await owner.waitForSelector('.cm-content');await owner.click('.cm-content');await owner.keyboard.press('End');await owner.keyboard.type('BEFOREDOCS');await owner.click('a[href="#/docs"]');await owner.waitForFunction(()=>location.hash==='#/docs'&&document.body.textContent.includes('快捷键'));const next=await open(b,'#/app');await next.waitForSelector('.cm-content');assert.match(await next.$eval('.cm-content',node=>node.textContent),/BEFOREDOCS/);assert.equal(await next.evaluate(()=>document.body.textContent.includes('当前页面无法保存')),false)}finally{await b.close()}
})

test('单项目导入读取期间编辑发生变化时不覆盖正文', options, async () => {
 const b = await setup(); try { const page = await b.newPage(); await page.setViewport({ width: 1500, height: 1000 }); await page.evaluateOnNewDocument(() => { if (!sessionStorage.seed) { sessionStorage.seed='1'; localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown:'原文', fullHeight:true, logo:{dataUrl:null} })) } const original=File.prototype.text; File.prototype.text=function(){return new Promise(resolve=>setTimeout(()=>resolve(original.call(this)),2500))} }); await page.goto(url,{waitUntil:'domcontentloaded'}); if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')} await page.waitForSelector('.cm-content'); const path=join(await mkdtemp(join(tmpdir(),'md2-import-')),'project.json'); await writeFile(path,JSON.stringify({format:'md2card-project',version:1,editor:{markdown:'导入正文'}})); page.on('dialog',dialog=>void dialog.accept()); await (await page.$('input[type="file"][accept=".json,application/json"]:not([aria-label])')).uploadFile(path); await page.click('.cm-content');await page.keyboard.press('End');await page.keyboard.type('NEW');await page.waitForFunction(()=>document.body.textContent.includes('读取期间工作区发生变化'),{timeout:12000});assert.match(await page.$eval('.cm-content',node=>node.textContent),/原文NEW/) } finally { await b.close() }
})

test('非持锁标签没有修改时可以退出授权登录', options, async () => {
 const b=await setup();try{const owner=await open(b,'#/app');await owner.waitForSelector('.cm-content');const page=await open(b,'#/app');await page.waitForSelector('[aria-label="退出授权登录"]');let requests=0;page.on('request',req=>{if(req.url().endsWith('/api/local-auth/logout'))requests++});await page.click('[aria-label="退出授权登录"]');await page.waitForFunction(()=>!document.querySelector('.cm-content'),{timeout:10000});assert.equal(requests,1)}finally{await b.close()}
})

test('非持锁标签有未保存编辑时取消退出并保留正文', options, async () => {
 const b=await setup();try{const owner=await open(b,'#/app');await owner.waitForSelector('.cm-content');const page=await open(b,'#/app');await page.waitForSelector('.cm-content');await page.click('.cm-content');await page.keyboard.press('End');await page.keyboard.type('UNSAVED');let requests=0,confirmed=false;page.on('request',req=>{if(req.url().endsWith('/api/local-auth/logout'))requests++});page.on('dialog',dialog=>{confirmed=true;void dialog.dismiss()});await page.click('[aria-label="退出授权登录"]');await page.waitForFunction(()=>document.querySelector('.cm-content')?.textContent.includes('UNSAVED'));assert.equal(confirmed,true);assert.equal(requests,0)}finally{await b.close()}
})

test('非持锁标签取消打开文档页后保持编辑器路由和正文', options, async () => {
 const b=await setup();try{const owner=await open(b,'#/app');await owner.waitForSelector('.cm-content');const page=await open(b,'#/app');await page.waitForSelector('.cm-content');await page.click('.cm-content');await page.keyboard.press('End');await page.keyboard.type('UNSAVED');page.on('dialog',dialog=>void dialog.dismiss());await page.click('a[href="#/docs"]');await page.waitForFunction(()=>location.hash==='#/app'&&document.querySelector('.cm-content')?.textContent.includes('UNSAVED'),{timeout:5000});assert.equal(await page.evaluate(()=>location.hash),'#/app')}finally{await b.close()}
})

test('取消打开文档页时恢复离开前的实际地址', options, async () => {
 const b=await setup();try{const owner=await open(b,'#/app');await owner.waitForSelector('.cm-content');const page=await open(b,'#/app');await page.waitForSelector('.cm-content');await page.evaluate(()=>{location.hash='#/'});await page.waitForFunction(()=>location.hash==='#/');await page.click('.cm-content');await page.keyboard.type('UNSAVED');page.on('dialog',dialog=>void dialog.dismiss());await page.click('a[href="#/docs"]');await page.waitForFunction(()=>location.hash==='#/'&&document.querySelector('.cm-content')?.textContent.includes('UNSAVED'),{timeout:5000});assert.equal(await page.evaluate(()=>location.hash),'#/')}finally{await b.close()}
})

test('非持锁标签没有编辑时可直接打开文档页', options, async () => {
 const b=await setup();try{const owner=await open(b,'#/app');await owner.waitForSelector('.cm-content');const page=await open(b,'#/app');await page.waitForSelector('.cm-content');let prompts=0;page.on('dialog',dialog=>{prompts++;void dialog.dismiss()});await page.click('a[href="#/docs"]');await page.waitForFunction(()=>location.hash==='#/docs'&&document.body.textContent.includes('快捷键'),{timeout:10000});assert.equal(prompts,0)}finally{await b.close()}
})

test('退出请求等待期间不能继续编辑，避免未保存内容丢失', options, async () => {
 const b=await setup();try{const page=await open(b,'#/app');await page.waitForSelector('.cm-content');await page.setRequestInterception(true);page.on('request',req=>{if(req.url().endsWith('/api/local-auth/logout'))setTimeout(()=>void req.continue().catch(()=>{}),2500);else void req.continue()});await page.click('[aria-label="退出授权登录"]');await page.waitForFunction(()=>document.querySelector('[aria-busy="true"]'),{timeout:1000});assert.equal(await page.$eval('[aria-busy="true"]',node=>node.inert),true)}finally{await b.close()}
})

test('退出请求失败后恢复编辑', options, async () => {
 const b=await setup();try{const page=await open(b,'#/app');await page.waitForSelector('.cm-content');await page.setRequestInterception(true);page.on('request',req=>{if(req.url().endsWith('/api/local-auth/logout'))void req.respond({status:500,body:'fail'});else void req.continue()});await page.click('[aria-label="退出授权登录"]');await page.waitForFunction(()=>document.body.textContent.includes('退出失败'));assert.equal(await page.$eval('[aria-busy]',node=>node.inert),false);await page.click('.cm-content');await page.keyboard.type('RETRY');await page.waitForFunction(()=>document.querySelector('.cm-content')?.textContent.includes('RETRY'))}finally{await b.close()}
})

test('退出请求超时后恢复编辑', options, async () => {
 const b=await setup();try{const page=await open(b,'#/app');await page.waitForSelector('.cm-content');await page.evaluate(()=>{const originalTimer=window.setTimeout;window.setTimeout=(fn,ms,...args)=>originalTimer(fn,ms===15000?500:ms,...args);const originalFetch=window.fetch;window.fetch=(input,init)=>String(input).includes('/api/local-auth/logout')?new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>reject(new Error('模拟超时')))):originalFetch(input,init)});await page.click('[aria-label="退出授权登录"]');await page.waitForFunction(()=>document.body.textContent.includes('退出请求超时'),{timeout:5000});assert.equal(await page.$eval('[aria-busy]',node=>node.inert),false)}finally{await b.close()}
})

test('损坏草稿模式下编辑后取消退出时保留正文', options, async () => {
 const b=await setup();try{const page=await b.newPage();await page.setViewport({width:1500,height:1000});await page.evaluateOnNewDocument(()=>{if(!sessionStorage.seed){sessionStorage.seed='1';localStorage.setItem('md2card_editor_state','{损坏')}});await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}await page.waitForSelector('.cm-content');await page.click('.cm-content');await page.keyboard.type('CORRUPTEDIT');let prompts=0,requests=0;page.on('dialog',dialog=>{prompts++;void dialog.dismiss()});page.on('request',req=>{if(req.url().endsWith('/api/local-auth/logout'))requests++});await page.click('[aria-label="退出授权登录"]');await new Promise(resolve=>setTimeout(resolve,300));assert.equal(prompts,1);assert.equal(requests,0);await page.click('a[href="#/docs"]');await page.waitForFunction(()=>location.hash==='#/app');assert.equal(prompts,2);assert.match(await page.$eval('.cm-content',node=>node.textContent),/CORRUPTEDIT/)}finally{await b.close()}
})

test('会话恢复后无需刷新即可解锁并保留未保存正文', options, async () => {
 const b=await setup();try{const owner=await open(b,'#/app');await owner.waitForSelector('.cm-content');const page=await open(b,'#/app');await page.waitForSelector('.cm-content');await page.click('.cm-content');await page.keyboard.type('KEEPME');await page.evaluate(()=>{const original=window.fetch;window.__testSessionExpired=true;window.fetch=(input,init)=>String(input).includes('/api/local-auth/status')&&window.__testSessionExpired?Promise.resolve(new Response('',{status:401})):original(input,init);window.dispatchEvent(new Event('focus'))});await page.waitForFunction(()=>document.body.textContent.includes('授权已失效或本地服务不可用'));await page.evaluate(()=>{window.__testSessionExpired=false});await page.click('button[data-retry-session]');await page.waitForFunction(()=>!document.body.textContent.includes('授权已失效或本地服务不可用'));assert.match(await page.$eval('.cm-content',node=>node.textContent),/KEEPME/)}finally{await b.close()}
})
