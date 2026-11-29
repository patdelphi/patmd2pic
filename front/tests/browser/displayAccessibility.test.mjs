// 验证弹窗主题、强调色对比和中等屏幕布局。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE

test('暗色弹窗继承主题，按钮文字清晰', {skip:!(url&&executablePath),timeout:45000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:'shell'})
 try{for(const theme of ['dark','light']){
  const page=await browser.newPage();await page.setViewport({width:1500,height:900});await page.evaluateOnNewDocument(theme=>{if(!sessionStorage.seed){sessionStorage.seed='1';localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'# 内容',appTheme:theme,fullHeight:true,logo:{dataUrl:null}}))}},theme)
  await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
  await page.waitForSelector('.cm-content');const accentContrast=await page.evaluate(()=>{const button=[...document.querySelectorAll('button')].find(el=>el.textContent.trim()==='AI 生成');const rgb=value=>value.startsWith('#')?value.slice(1).match(/../g).map(n=>parseInt(n,16)):value.match(/\d+/g).slice(0,3).map(Number);const lum=value=>{const c=rgb(value).map(n=>{const v=n/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4});return .2126*c[0]+.7152*c[1]+.0722*c[2]};const a=lum(getComputedStyle(button).color),b=lum(getComputedStyle(button).getPropertyValue('--card-shell').trim());return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)});assert.ok(accentContrast>=4.5,`强调文字对比不足: ${accentContrast}`)
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='AI 生成').click());await page.waitForSelector('[role="dialog"]')
  const result=await page.evaluate(()=>{const dialog=document.querySelector('[role="dialog"]');const button=[...dialog.querySelectorAll('button')].find(el=>el.textContent.includes('生成并预览'));const select=dialog.querySelector('select');const rgb=value=>value.match(/\d+/g).slice(0,3).map(Number);const lum=value=>{const c=rgb(value).map(n=>{const v=n/255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4});return .2126*c[0]+.7152*c[1]+.0722*c[2]};const style=getComputedStyle(button);const a=lum(style.color),b=lum(style.backgroundColor);return {dialogBackground:getComputedStyle(dialog).backgroundColor,selectScheme:getComputedStyle(select).colorScheme,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)}})
  assert.equal(result.dialogBackground,theme==='dark'?'rgb(33, 29, 24)':'rgb(255, 255, 255)');assert.equal(result.selectScheme,theme);assert.ok(result.contrast>=4.5,JSON.stringify(result));await page.close()
 }}finally{await browser.close()}
})

test('768 到 1023 像素使用可切换的宽面板，桌面保留分栏', {skip:!(url&&executablePath),timeout:45000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:'shell'})
 try{const page=await browser.newPage();await page.setViewport({width:768,height:768});await page.evaluateOnNewDocument(()=>{if(!sessionStorage.seed){sessionStorage.seed='1';localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'# 内容',fullHeight:true,logo:{dataUrl:null}}))}});await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
 for(const width of [768,900,1023]){
  await page.setViewport({width,height:768});await page.waitForSelector('nav');assert.equal(await page.$('[aria-label="调整编辑区和预览区宽度"]'),null)
  await page.evaluate(()=>[...document.querySelectorAll('nav button')].find(button=>button.textContent.includes('预览')).click());const preview=await page.$eval('.card-export-root',el=>el.getBoundingClientRect().width);assert.ok(preview>250,`预览过窄: ${preview}`)
  await page.evaluate(()=>[...document.querySelectorAll('nav button')].find(button=>button.textContent.includes('设置')).click());const settings=await page.$eval('main aside',el=>el.getBoundingClientRect().width);assert.ok(settings>width-100,`设置面板过窄: ${settings}`)
 }
 await page.setViewport({width:1280,height:900});await page.waitForSelector('[aria-label="调整编辑区和预览区宽度"]')
 }finally{await browser.close()}
})
