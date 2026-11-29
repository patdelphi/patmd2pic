// 验证亮色和暗色界面下拉选项的前景与背景对比。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE

test('文档、历史和样式下拉选项随界面主题切换', {skip:!(url&&executablePath),timeout:45000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:'shell'})
 try{
  for(const theme of ['dark','light']){
   const page=await browser.newPage();await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:theme==='dark'?'light':'dark'}]);await page.setViewport({width:1500,height:1000})
   await page.evaluateOnNewDocument(theme=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'# 内容',appTheme:theme,fullHeight:true,logo:{dataUrl:null}}))}},theme)
   await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
   await page.waitForSelector('#local-documents option')
   const results=await page.evaluate(()=>[...document.querySelectorAll('#local-documents,select[aria-label="恢复历史版本"],select[aria-label="应用样式预设"]')].map(select=>{const option=select.querySelector('option');const style=getComputedStyle(option);return {color:style.color,background:style.backgroundColor,scheme:getComputedStyle(select).colorScheme}}))
   assert.equal(results.length,3);for(const item of results){assert.equal(item.scheme,theme);assert.equal(item.color,theme==='dark'?'rgb(250, 250, 247)':'rgb(20, 17, 13)');assert.equal(item.background,theme==='dark'?'rgb(33, 29, 24)':'rgb(255, 255, 255)')}
   await page.close()
  }
 }finally{await browser.close()}
})
