// 检查新增字体能在正文中生效并参与 PNG 导出。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE

test('常用中文字体可选择并用于预览和导出', {skip:!(url&&executablePath),timeout:60000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
 try{
  const page=await browser.newPage();await page.setViewport({width:1600,height:1000})
  await page.evaluateOnNewDocument(()=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'# 字体测试\n\n这是预览文字。',cardWidth:440,cardHeight:733,fullHeight:false,splitMode:false,logo:{dataUrl:null}}))}})
  await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
  await page.waitForSelector('.card-export-root');await page.evaluate(()=>[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='细调').click())
  for(const [label,family] of [['楷体','KaiTi'],['仿宋','FangSong'],['隶书','LiSu'],['等线','DengXian'],['经典黑体','SimHei']]){
   const ok=await page.evaluate(label=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim().endsWith(label));if(!b)return false;b.click();return true},label);assert.ok(ok,label)
   await page.waitForFunction(family=>getComputedStyle(document.querySelector('.card-export-root .markdown-card-body p')).fontFamily.includes(family),{},family)
  }
  const result=await page.evaluate(async()=>{const node=document.querySelector('.card-export-root');const {exportNodeToPng}=await import('/src/export/exportPng.ts');const image=new Image();image.src=await exportNodeToPng(node,1);await image.decode();return [image.width,image.height]})
  assert.deepEqual(result,[440,733])
 }finally{await browser.close()}
})
