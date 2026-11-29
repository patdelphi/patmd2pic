// 登录后默认进入编辑器，即使旧环境配置曾开启介绍首页。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE

test('根地址登录后直接显示编辑器，文档入口仍可访问', {skip:!(url && executablePath),timeout:30000}, async()=>{
  const {default:puppeteer}=await import('puppeteer');const browser=await puppeteer.launch({executablePath,headless:true})
  try{
    const page=await browser.newPage(); await page.goto(new URL('/',url).href,{waitUntil:'domcontentloaded'})
    await page.waitForSelector('#code'); await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')
    await page.waitForSelector('.cm-editor',{timeout:15000});assert.ok(await page.$('.card-export-root'))
    await page.evaluate(()=>{window.location.hash='#/docs'});await page.waitForFunction(()=>!document.querySelector('.cm-editor') && document.body.textContent.includes('文档'))
    await page.evaluate(()=>{window.location.hash='#/app'});await page.waitForSelector('.cm-editor')
    await page.evaluate(()=>{window.location.hash='#/'});await page.waitForSelector('.cm-editor')
  }finally{await browser.close()}
})
