// 验证标准链接、公式和图表在预览及 A4 导出中共同工作。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url=process.env.MD2CARD_TEST_URL, executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE

test('标准链接、表格、公式、Mermaid 和 ECharts 均可渲染及导出', {skip:!(url && executablePath),timeout:90000},async()=>{
  const {default:puppeteer}=await import('puppeteer'); const browser=await puppeteer.launch({executablePath,headless:true})
  try {
    const page=await browser.newPage(); await page.setViewport({width:1600,height:1000})
    await page.evaluateOnNewDocument(()=>localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'# 兼容\n\n[说明](notes.md) 价格 $5 和 $10，公式 $x^2$。\n\n标的 | 判断\n--- | ---\n甲<br>\n\n<br>说明 | 内容\n\n```mermaid\ngraph LR\nA[输入] --> B[输出]\n```\n\n```echarts\n{"xAxis":{"type":"category","data":["甲"]},"yAxis":{"type":"value"},"series":[{"type":"bar","data":[2]}]}\n```',fullHeight:true,cardWidth:440,logo:{dataUrl:null}})))
    await page.goto(url,{waitUntil:'domcontentloaded'})
    if(await page.$('#code')){await page.type('#code',process.env.MD2CARD_TEST_AUTH_CODE);await page.click('#login button')}
    await page.waitForSelector('.card-full-height [data-diagram-kind="mermaid"][data-diagram-state="ready"]', {timeout:30000})
    await page.waitForSelector('.card-full-height [data-diagram-kind="echarts"][data-diagram-state="ready"]', {timeout:30000})
    const result=await page.evaluate(async()=>{
      const card=document.querySelector('.card-full-height'); const anchor=card.querySelector('a'); const table=card.querySelector('table'); const katex=card.querySelectorAll('.katex').length
      let rows=-1; const observer=new MutationObserver(()=>{for(const body of document.querySelectorAll('.markdown-card-body'))if(!body.closest('.card-export-root') && body.querySelector('table')) rows=body.querySelectorAll('tbody tr').length});observer.observe(document.body,{subtree:true,childList:true})
      try { const {exportMarkdownToA4Pdf}=await import('/src/export/exportPdf.ts');const {getCardTheme}=await import('/src/themes/cardThemes.ts'); const source=JSON.parse(localStorage.getItem('md2card_editor_state')).markdown; await exportMarkdownToA4Pdf(source,getCardTheme('xhs-pro').variables,{},1,'test.pdf',false);return {href:anchor.getAttribute('href'),cells:table.querySelector('tbody tr').textContent,rows,katex,mermaid:!!card.querySelector('[data-diagram-kind="mermaid"] svg'),echarts:!!card.querySelector('[data-diagram-kind="echarts"] svg')} } finally {observer.disconnect()}
    })
    assert.equal(result.href,'notes.md'); assert.match(result.cells,/甲.*说明.*内容/); assert.equal(result.rows,1); assert.ok(result.katex>=1); assert.equal(result.mermaid,true);assert.equal(result.echarts,true)
  } finally {await browser.close()}
})
