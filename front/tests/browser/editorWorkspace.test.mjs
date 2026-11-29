// 在无窗口浏览器中验证文件打开和分栏拖动。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE

test('打开本地 Markdown 并拖动编辑区边界', {skip:!(url&&executablePath),timeout:60000},async()=>{
 const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:'shell'})
 try{
  const page=await browser.newPage();await page.setViewport({width:1600,height:1000})
  await page.evaluateOnNewDocument(()=>{if(!sessionStorage.getItem('seed')){sessionStorage.setItem('seed','1');localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'',fullHeight:true,logo:{dataUrl:null}}))}})
  await page.goto(url,{waitUntil:'domcontentloaded'});if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
  await page.waitForSelector('[aria-label="打开 Markdown 文件"]');const folder=await mkdtemp(join(tmpdir(),'md2card-open-'));const file=join(folder,'example.md');await writeFile(file,'\uFEFF# 本地文件\n\n正文内容','utf8')
  const input=await page.$('input[aria-label="选择 Markdown 文件"]');await input.uploadFile(file)
  await page.waitForFunction(()=>document.querySelector('.cm-content')?.textContent.includes('本地文件')&&document.querySelector('.markdown-card-body')?.textContent.includes('正文内容'))
  const separator=await page.$('[aria-label="调整编辑区和预览区宽度"]');const before=await page.evaluate(()=>{const m=document.querySelector('main');return [...m.children].map(el=>el.getBoundingClientRect().width)})
  const rect=await separator.boundingBox();await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await page.mouse.move(rect.x+rect.width/2+140,rect.y+rect.height/2,{steps:5});await page.mouse.up()
  await page.waitForFunction(width=>document.querySelector('main').children[0].getBoundingClientRect().width>width+100,{},before[0])
  const after=await page.evaluate(()=>{const m=document.querySelector('main');return [...m.children].map(el=>el.getBoundingClientRect().width)})
  assert.ok(after[0]>before[0]+100);assert.ok(after[2]<before[2]-100);assert.ok(Math.abs(after[3]-before[3])<1)
  await page.waitForFunction(()=>Number(localStorage.getItem('md2card_editor_split_ratio'))>0.5)
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForSelector('[aria-label="调整编辑区和预览区宽度"]')
  assert.ok(Number(await page.$eval('[aria-label="调整编辑区和预览区宽度"]',el=>el.getAttribute('aria-valuenow')))>50)
  const current=await page.$('[aria-label="调整编辑区和预览区宽度"]');const previous=Number(await current.evaluate(el=>el.getAttribute('aria-valuenow')));await current.focus();await page.keyboard.press('ArrowLeft')
  const keyValue=Number(await current.evaluate(el=>el.getAttribute('aria-valuenow')));assert.ok(keyValue<previous)
  await current.click({clickCount:2});await page.waitForFunction(()=>document.querySelector('[aria-label="调整编辑区和预览区宽度"]').getAttribute('aria-valuenow')==='50')
  await page.setViewport({width:600,height:900});await page.waitForFunction(()=>!document.querySelector('[aria-label="调整编辑区和预览区宽度"]'))
 }finally{await browser.close()}
})
