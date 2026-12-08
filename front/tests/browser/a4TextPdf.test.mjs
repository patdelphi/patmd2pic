// 验证可编辑文字 A4 PDF 的字体、排版和跨页表格。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const url=process.env.MD2CARD_TEST_URL
const executablePath=process.env.MD2CARD_BROWSER_EXECUTABLE
const python=process.env.MD2CARD_PYTHON

// 等待 React 预览挂载，不依赖 analytics、动态字体等请求进入网络静默状态。
async function openTestApp(page){
  const appUrl=new URL(url)
  appUrl.hash='#/app'
  const response=await page.goto(appUrl.href,{waitUntil:'domcontentloaded',timeout:60000})
  assert.equal(response?.status(),200,'测试应用未正常响应')
  await page.waitForSelector('.card-export-root',{timeout:60000})
}

// 内容与版式测试使用轻量页面，避免启动完整编辑器及其遥测请求。
async function openExportHarness(page){
  const harnessUrl=new URL('tests/browser/fixtures/a4TextPdfHarness.html',url)
  const response=await page.goto(harnessUrl.href,{waitUntil:'domcontentloaded',timeout:15000})
  assert.equal(response?.status(),200,'轻量导出测试页未正常响应')
  await page.addStyleTag({url:new URL('src/index.css',url).href})
  await page.evaluate(async modules=>Promise.all(modules.map(source=>import(source))),[
    new URL('src/export/exportA4TextPdf.tsx',url).href,
    new URL('src/themes/cardThemes.ts',url).href,
    new URL('src/themes/fontPresets.ts',url).href,
  ])
}

test('A4 文字 PDF 图表文字跟随主题且长代码块没有滚动条', {skip:!(url&&executablePath),timeout:90000},async()=>{
  const {default:puppeteer}=await import('puppeteer')
  const browser=await puppeteer.launch({executablePath,headless:true})
  try{
    const page=await browser.newPage();await openExportHarness(page)
    const results=await page.evaluate(async()=>{
      const {prepareA4TextDocument}=await import('/src/export/exportA4TextPdf.tsx')
      const {getCardTheme}=await import('/src/themes/cardThemes.ts')
      const markdown='# 主题和长代码测试\n\n```mermaid\nflowchart LR\nA[浅底深字] --> B[主题颜色]\n```\n\n```text\n'+('W'.repeat(1600))+'\n```'
      const output=[]
      for(const id of ['xhs-pro','dark-tech','mint-fresh']){
        const theme=getCardTheme(id)
        const prepared=await prepareA4TextDocument(markdown,theme.variables,{},theme.cardClassName)
        const doc=prepared.iframe.contentDocument,win=prepared.iframe.contentWindow
        const label=doc.querySelector('[data-diagram-kind="mermaid"] .nodeLabel')
        const pre=doc.querySelector('.a4-text-content pre'),code=pre?.querySelector('code')
        output.push({
          theme:id,
          foreground:win.getComputedStyle(doc.querySelector('.markdown-card-body')).color,
          labelColor:label?win.getComputedStyle(label).color:null,
          labelText:label?.textContent,
          preOverflow:pre?win.getComputedStyle(pre).overflowX:null,
          codeOverflow:code?win.getComputedStyle(code).overflowX:null,
          preWidth:pre?.clientWidth,
          preScroll:pre?.scrollWidth,
          codeWidth:code?.clientWidth,
          codeScroll:code?.scrollWidth,
        })
        prepared.dispose()
      }
      return output
    })
    for(const result of results){
      assert.ok(result.labelText?.includes('浅底深字'),`${result.theme} 没有 Mermaid 标签`)
      assert.equal(result.labelColor,result.foreground,`${result.theme} 图表文字未应用所选正文色`)
      assert.equal(result.preOverflow,'visible',`${result.theme} 代码块仍可滚动`)
      assert.equal(result.codeOverflow,'visible',`${result.theme} 内层代码仍可滚动`)
      assert.ok(result.preScroll<=result.preWidth+1,`${result.theme} 代码块发生横向溢出：${result.preScroll}/${result.preWidth}`)
      assert.ok(result.codeScroll<=result.codeWidth+1,`${result.theme} 内层代码发生横向溢出：${result.codeScroll}/${result.codeWidth}`)
    }
  }finally{await browser.close()}
})

test('A4 文字 PDF 保留中文、主题字体和续页表头', {skip:!(url&&executablePath&&python),timeout:120000},async()=>{
  const {default:puppeteer}=await import('puppeteer')
  const browser=await puppeteer.launch({executablePath,headless:true})
  const folder=await mkdtemp(join(tmpdir(),'md2card-a4-text-'))
  console.log(`文字 PDF 测试目录：${folder}`)
  try {
    const source=await browser.newPage()
    await openExportHarness(source)
    for(const item of [
      {theme:'xhs-pro',font:'"SimSun", serif',family:'SimSun',color:'rgb(0, 51, 204)'},
      {theme:'ink-paper',font:'"Microsoft YaHei", sans-serif',family:'Microsoft YaHei',color:'rgb(0, 102, 51)'},
      {theme:'blue-modern',font:'"FangSong", serif',family:'FangSong',color:'rgb(0, 51, 204)'},
      {theme:'dream-gradient',font:'"KaiTi", serif',family:'KaiTi',color:'rgb(102, 51, 153)'},
      {theme:'dark-tech',font:'"Microsoft YaHei", sans-serif',family:'Microsoft YaHei',color:'rgb(0, 204, 204)'},
      {theme:'report-notebook',font:'"FangSong", serif',family:'FangSong',color:'rgb(0, 51, 204)'},
      {theme:'terminal',font:'"Consolas", monospace',family:'Consolas',color:'rgb(0, 153, 51)'},
      {theme:'watercolor-wash',font:'"Microsoft YaHei", sans-serif',family:'Microsoft YaHei',color:'rgb(153, 51, 102)'},
    ]) {
      const data=await source.evaluate(async item=>{
        const {prepareA4TextDocument}=await import('/src/export/exportA4TextPdf.tsx')
        const {getCardTheme}=await import('/src/themes/cardThemes.ts')
        const theme=getCardTheme(item.theme)
        const rows=Array.from({length:85},(_,i)=>`| 编号${String(i).padStart(3,'0')} | 中文测试内容${i} |`).join('\n')
        const markdown='# 中文可编辑标题\n\n这是一段用于复制验证的中文正文。\n\n| 表头项目 | 表头说明 |\n| --- | --- |\n'+rows+'\n\n结尾中文内容。'
        const prepared=await prepareA4TextDocument(markdown,theme.variables,{fontFamily:item.font,headingColor:item.color},theme.cardClassName,{
          headerText:'测试页眉',footerText:'测试页脚',showPageNumbers:true,
        })
        const doc=prepared.iframe.contentDocument
        const heading=doc.querySelector('h1')
        const style=prepared.iframe.contentWindow.getComputedStyle(heading)
        const before=prepared.iframe.contentWindow.getComputedStyle(doc.body,'::before')
        const stripeTop=parseFloat(before.top),stripeBottom=doc.body.getBoundingClientRect().top+stripeTop+parseFloat(before.height)
        const result={html:'<!doctype html>'+doc.documentElement.outerHTML,font:style.fontFamily,color:style.color,stripeTop,stripeBottom,headingTop:heading.getBoundingClientRect().top}
        prepared.dispose()
        return result
      },item)
      assert.ok(data.font.toLowerCase().includes(item.family.toLowerCase()),`字体不匹配：${data.font}`)
      assert.equal(data.color,item.color)
      if(['xhs-pro','blue-modern'].includes(item.theme)) { assert.ok(data.stripeTop>=0,'主题装饰线应留在页面内'); assert.ok(data.headingTop>=data.stripeBottom+5,'主题装饰线覆盖标题') }
      const printed=await browser.newPage()
      await printed.setContent(data.html,{waitUntil:'load'})
      await printed.evaluate(()=>document.fonts.ready)
      const target=join(folder,item.theme+'.pdf')
      await printed.pdf({path:target,preferCSSPageSize:true,printBackground:true})
      await printed.close()
      if(item.theme==='dark-tech'){
        const prefix=join(folder,'dark-sample')
        execFileSync('pdftoppm',['-f','1','-l','1','-scale-to','800','-png','-singlefile',target,prefix])
        const png=(await readFile(prefix+'.png')).toString('base64')
        const corner=await source.evaluate(async png=>{
          const image=new Image();image.src='data:image/png;base64,'+png;await image.decode()
          const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height
          const context=canvas.getContext('2d');context.drawImage(image,0,0)
          return [...context.getImageData(5,5,1,1).data]
        },png)
        assert.ok(corner[0]<50&&corner[1]<50&&corner[2]<50,`主题背景未覆盖页边距：${corner}`)
      }
      const script=`import json,sys\nfrom pypdf import PdfReader\nr=PdfReader(sys.argv[1])\nprint(json.dumps({'pages':[p.extract_text() for p in r.pages], 'sizes':[[float(p.mediabox.width),float(p.mediabox.height)] for p in r.pages]},ensure_ascii=True))`
      const result=JSON.parse(execFileSync(python,['-c',script,target],{encoding:'utf8'}))
      assert.ok(result.pages.length>=3,`页数不足：${result.pages.length}`)
      const text=result.pages.join('\n').replace(/\s/g,'')
      for(const token of ['中文可编辑标题','这是一段用于复制验证的中文正文','编号000','编号084','结尾中文内容']) assert.ok(text.includes(token),`缺少可复制文字：${token}`)
      for(const [i,body] of result.pages.entries()){
        const compact=body.replace(/\s/g,'')
        assert.ok(compact.includes('测试页眉'),`第 ${i+1} 页没有页眉`)
        assert.ok(compact.includes('测试页脚'),`第 ${i+1} 页没有页脚`)
        if(compact.includes('编号')) assert.ok(compact.includes('表头项目'),`第 ${i+1} 页没有续页表头`)
        assert.ok(Math.abs(result.sizes[i][0]-595.28)<2 && Math.abs(result.sizes[i][1]-841.89)<2,'纸张不是 A4')
      }
    }
  } finally {await browser.close()}
})

// 从真实页面按钮检查打印入口、设置传递和打印结束后的资源释放。
test('文字 PDF 按钮打开打印并传入页面设置', {skip:!(url&&executablePath),timeout:120000},async()=>{
  const {default:puppeteer}=await import('puppeteer')
  const browser=await puppeteer.launch({executablePath,headless:true})
  try {
    const page=await browser.newPage()
    await page.evaluateOnNewDocument(()=>{
      if(!sessionStorage.textPdfSeed){
        sessionStorage.textPdfSeed='1'
        localStorage.setItem('md2card_editor_state',JSON.stringify({
          markdown:'# 页面设置文字测试\n\n可选择的正文。',cardThemeId:'ink-paper',fontFamily:'"SimSun", serif',backgroundId:'mint-mist',overlayId:'vignette',
          headerText:'我的页眉',footerText:'我的页脚',fullHeight:true,autoPagination:false,splitMode:false,showPageNumbers:true,
          logo:{dataUrl:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="#ff0000"/></svg>'),position:'top-right',size:24,radius:4,opacity:1},
          watermark:{enabled:true,text:'UI_WATERMARK',position:'center',opacity:.5,fontSize:20,color:'#ff0000',rotate:0}
        }))
      }
    })
    await openTestApp(page)
    await page.evaluate(()=>{
      window.__textPrint=null
      new MutationObserver(()=>{
        const frame=document.querySelector('iframe[aria-hidden="true"]')
        if(!frame||frame.dataset.stubbed)return
        frame.dataset.stubbed='1'
        frame.contentWindow.print=()=>{
          const doc=frame.contentDocument,body=doc.querySelector('.markdown-card-body')
          window.__textPrint={title:doc.title,theme:doc.body.classList.contains('card-ink-paper'),font:frame.contentWindow.getComputedStyle(body).fontFamily,header:doc.head.textContent.includes('我的页眉'),footer:doc.head.textContent.includes('我的页脚'),overlay:!!doc.querySelector('[data-a4-overlay]'),logo:!!doc.querySelector('[data-a4-logo] img'),watermark:doc.querySelector('[data-a4-watermark]')?.textContent.includes('UI_WATERMARK'),body:body.textContent,background:[...doc.body.children].find(node=>node.style.position==='fixed')?.style.background}
          frame.contentWindow.dispatchEvent(new Event('afterprint'))
        }
      }).observe(document.body,{childList:true})
    })
    await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('A4 文档 PDF（可编辑文字）')).click())
    await page.waitForFunction('window.__textPrint !== null',{timeout:30000})
    const result=await page.evaluate(()=>({data:window.__textPrint,remaining:!!document.querySelector('iframe[aria-hidden="true"]')}))
    assert.equal(result.data.theme,true)
    assert.match(result.data.font,/SimSun/i)
    assert.equal(result.data.header,true)
    assert.equal(result.data.footer,true)
    assert.equal(result.data.overlay,true)
    assert.equal(result.data.logo,true)
    assert.equal(result.data.watermark,true)
    assert.match(result.data.body,/可选择的正文/)
    assert.match(result.data.background,/gradient/)
    assert.equal(result.remaining,false)
  } finally {await browser.close()}
})

// 图片、公式及异步图表应留在文字 PDF 中，不应因打印提前丢失。
test('文字 PDF 保留图片、公式和图表', {skip:!(url&&executablePath),timeout:90000},async()=>{
  const {default:puppeteer}=await import('puppeteer')
  const browser=await puppeteer.launch({executablePath,headless:true})
  try {
    const source=await browser.newPage()
    await openExportHarness(source)
    const prepared=await source.evaluate(async()=>{
      const {prepareA4TextDocument}=await import('/src/export/exportA4TextPdf.tsx')
      const {getCardTheme}=await import('/src/themes/cardThemes.ts')
      const img='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="20"><rect width="80" height="20" fill="red"/></svg>')
      const md='# 图文公式测试\n\n![红色图片]('+img+')\n\n公式 $E=mc^2$\n\n```mermaid\ngraph LR\n A[开始] --> B[完成]\n```'
      const theme=getCardTheme('xhs-pro')
      const p=await prepareA4TextDocument(md,theme.variables,{},theme.cardClassName)
      const doc=p.iframe.contentDocument
      const result={html:'<!doctype html>'+doc.documentElement.outerHTML,image:!!doc.querySelector('img'),formula:!!doc.querySelector('.katex'),diagram:!!doc.querySelector('[data-diagram-state="ready"] svg')}
      p.dispose()
      return result
    })
    assert.deepEqual([prepared.image,prepared.formula,prepared.diagram],[true,true,true])
    const page=await browser.newPage()
    await page.setContent(prepared.html,{waitUntil:'load'})
    await page.evaluate(()=>document.fonts.ready)
    const folder=await mkdtemp(join(tmpdir(),'md2card-text-rich-'))
    const pdf=join(folder,'rich.pdf'),prefix=join(folder,'rich')
    await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true})
    execFileSync('pdftoppm',['-f','1','-l','1','-scale-to','800','-png','-singlefile',pdf,prefix])
    const png=(await readFile(prefix+'.png')).toString('base64')
    const red=await page.evaluate(async png=>{
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode()
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0)
      const data=ctx.getImageData(0,0,c.width,c.height).data;let red=0
      for(let i=0;i<data.length;i+=4)if(data[i]>220&&data[i+1]<40&&data[i+2]<40)red++
      return red
    },png)
    assert.ok(red>100,`PDF 中未见测试图片：${red}`)
  } finally {await browser.close()}
})

// 长页眉页脚应完整换行，页码保持独立且不得与正文覆盖。
test('长页眉页脚和页码完整显示', {skip:!(url&&executablePath&&python),timeout:60000},async()=>{
  const {default:puppeteer}=await import('puppeteer')
  const browser=await puppeteer.launch({executablePath,headless:true})
  try {
    const source=await browser.newPage();await openExportHarness(source)
    const html=await source.evaluate(async()=>{
      const {prepareA4TextDocument}=await import('/src/export/exportA4TextPdf.tsx')
      const {getCardTheme}=await import('/src/themes/cardThemes.ts')
      const t=getCardTheme('xhs-pro')
      const v=await prepareA4TextDocument('# 页边测试\n\n这里是正文',t.variables,{},t.cardClassName,{showPageNumbers:true,headerText:'长页眉'.repeat(90),footerText:'长页脚'.repeat(120)})
      const html='<!doctype html>'+v.iframe.contentDocument.documentElement.outerHTML
      v.dispose();return html
    })
    const page=await browser.newPage();await page.setContent(html,{waitUntil:'load'})
    const folder=await mkdtemp(join(tmpdir(),'md2card-text-margin-')),pdf=join(folder,'margin.pdf')
    await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true})
    const script=`import sys
from pypdf import PdfReader
print(PdfReader(sys.argv[1]).pages[0].extract_text().encode('unicode_escape').decode())`
    const output=execFileSync(python,['-c',script,pdf],{encoding:'utf8'})
    const text=JSON.parse('"'+output.trim().replace(/\\x([0-9a-f]{2})/g,'\\u00$1')+'"')
    assert.ok(text.replace(/\s/g,'').includes('长页眉'.repeat(90)),'长页眉不完整')
    assert.ok(text.replace(/\s/g,'').includes('长页脚'.repeat(120)),'长页脚不完整')
    assert.ok(text.includes('1 / 1'),'页码被换行或裁切')
  } finally {await browser.close()}
})

// Chromium 将渐变铺在正文区域，纸张边缘使用主题底色。
test('文字 PDF 保留所选渐变背景', {skip:!(url&&executablePath),timeout:60000},async()=>{
  const {default:puppeteer}=await import('puppeteer')
  const browser=await puppeteer.launch({executablePath,headless:true})
  try{
    const source=await browser.newPage();await openExportHarness(source)
    const html=await source.evaluate(async()=>{
      const {prepareA4TextDocument}=await import('/src/export/exportA4TextPdf.tsx'),{getCardTheme}=await import('/src/themes/cardThemes.ts')
      const t=getCardTheme('xhs-pro'),p=await prepareA4TextDocument('# 背景测试\n\n正文',t.variables,{},t.cardClassName,{backgroundStyle:{background:'linear-gradient(90deg, #ff0000, #0000ff)'}})
      const html='<!doctype html>'+p.iframe.contentDocument.documentElement.outerHTML;p.dispose();return html
    })
    const page=await browser.newPage();await page.setContent(html,{waitUntil:'load'})
    const folder=await mkdtemp(join(tmpdir(),'md2card-text-background-')),pdf=join(folder,'background.pdf'),prefix=join(folder,'background')
    await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true})
    execFileSync('pdftoppm',['-f','1','-l','1','-scale-to','800','-png','-singlefile',pdf,prefix])
    const png=(await readFile(prefix+'.png')).toString('base64')
    const colors=await page.evaluate(async png=>{
      const image=new Image();image.src='data:image/png;base64,'+png;await image.decode()
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height
      const context=canvas.getContext('2d');context.drawImage(image,0,0)
      return [[...context.getImageData(50,400,1,1).data],[...context.getImageData(image.width-51,400,1,1).data]]
    },png)
    assert.ok(colors[0][0]>200&&colors[0][2]<40,JSON.stringify(colors))
    assert.ok(colors[1][2]>200&&colors[1][0]<40,JSON.stringify(colors))
  }finally{await browser.close()}
})

// 文字 PDF 需要保留页面装饰，并为等宽字体显式选择中文 fallback。
test('文字 PDF 应用光影、Logo、水印与等宽中文字体 fallback', {skip:!(url&&executablePath&&python),timeout:90000},async()=>{
  const {default:puppeteer}=await import('puppeteer')
  const browser=await puppeteer.launch({executablePath,headless:true})
  try{
    const source=await browser.newPage();await openExportHarness(source)
    const prepared=await source.evaluate(async()=>{
      const {prepareA4TextDocument}=await import('/src/export/exportA4TextPdf.tsx')
      const {getCardTheme}=await import('/src/themes/cardThemes.ts')
      const {FONT_PRESETS}=await import('/src/themes/fontPresets.ts')
      const theme=getCardTheme('xhs-pro'),mono=FONT_PRESETS.find(item=>item.id==='mono')
      const svg='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="#ff0000"/></svg>')
      const paragraphs=Array.from({length:90},(_,i)=>`第 ${i+1} 段用于检查每页光影、Logo 和水印是否重复绘制。`).join('\n\n')
      const result=await prepareA4TextDocument('# 装饰与字体测试\n\nCascadia 123，中文内容。\n\n'+paragraphs,theme.variables,{fontFamily:mono.fontFamily},theme.cardClassName,{
        overlay:{id:'test-blue-tint',overlayStyle:{backgroundColor:'rgba(0,0,255,0.35)'}},
        logo:{dataUrl:svg,position:'top-right',size:24,radius:4,opacity:1},
        watermark:{enabled:true,text:'Mono文字水印可复制ABC',position:'center',opacity:0.7,fontSize:18,color:'#ff0000',rotate:0},
        headerText:'中文页眉 Consolas Header',
        footerText:'中文页脚 Consolas Footer',
      })
      const doc=result.iframe.contentDocument
      const body=doc.querySelector('.markdown-card-body')
      const font=result.iframe.contentWindow.getComputedStyle(body).fontFamily
      const watermark=doc.querySelector('[data-a4-watermark]')
      const value={html:'<!doctype html>'+doc.documentElement.outerHTML,overlay:!!doc.querySelector('[data-a4-overlay]'),logo:!!doc.querySelector('[data-a4-logo] img'),watermark:watermark?.textContent||'',watermarkFont:watermark?result.iframe.contentWindow.getComputedStyle(watermark).fontFamily:'',watermarkCjkFallback:!!watermark?.querySelector('[data-a4-cjk-fallback]'),font,marginFont:doc.documentElement.style.getPropertyValue('--a4-margin-font'),hasCjkFallback:!!doc.querySelector('.markdown-card-body [data-a4-cjk-fallback]')}
      result.dispose();return value
    })
    assert.equal(prepared.overlay,true,'没有传入光影')
    assert.equal(prepared.logo,true,'没有绘制 Logo')
    assert.match(prepared.watermark,/文字水印可复制/,'没有绘制水印')
    assert.equal(prepared.hasCjkFallback,true,'等宽字体没有明确的中文 fallback')
    assert.match(prepared.font,/^Consolas,/i,'文字 PDF 没有使用明确的等宽字体回退')
    assert.match(prepared.watermarkFont,/^Consolas,/i,'拉丁水印没有沿用等宽字体')
    assert.equal(prepared.watermarkCjkFallback,true,'水印没有明确的中文 fallback')
    assert.match(prepared.marginFont,/Microsoft YaHei/,'页眉页脚没有明确的中文 fallback')
    const page=await browser.newPage();await page.setContent(prepared.html,{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready)
    const folder=await mkdtemp(join(tmpdir(),'md2card-text-decorations-')),pdf=join(folder,'decorations.pdf'),prefix=join(folder,'decorations')
    await page.pdf({path:pdf,preferCSSPageSize:true,printBackground:true})
    const pagePngs=[]
    for(const pageNumber of [1,2]){
      const output=join(folder,`decorations-${pageNumber}`)
      execFileSync('pdftoppm',['-f',String(pageNumber),'-l',String(pageNumber),'-scale-to','800','-png','-singlefile',pdf,output])
      pagePngs.push((await readFile(output+'.png')).toString('base64'))
    }
    const pixels=await page.evaluate(async images=>Promise.all(images.map(async png=>{
      const image=new Image();image.src='data:image/png;base64,'+png;await image.decode()
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height
      const context=canvas.getContext('2d');context.drawImage(image,0,0)
      const data=context.getImageData(0,0,canvas.width,canvas.height).data;let red=0
      for(let i=0;i<data.length;i+=4)if(data[i]>200&&data[i+1]<80&&data[i+2]<80)red++
      return {blank:[...context.getImageData(100,700,1,1).data],red}
    })),pagePngs)
    for(const [index,pixel] of pixels.entries()){
      assert.ok(pixel.blank[2]>pixel.blank[0]+30,`第 ${index+1} 页光影缺失`)
      assert.ok(pixel.red>100,`第 ${index+1} 页 Logo/水印缺失`)
    }
    const script=`import json,sys,re\nfrom pypdf import PdfReader\nr=PdfReader(sys.argv[1]); fonts=set(); all_fonts=set()\nfor page in r.pages:\n res=page.get('/Resources')\n if not res: continue\n fs=res.get_object().get('/Font')\n if not fs: continue\n for ref in fs.get_object().values():\n  f=ref.get_object(); all_fonts.add(str(f.get('/BaseFont',''))); d=f.get('/FontDescriptor')\n  if not d and f.get('/DescendantFonts'): d=f['/DescendantFonts'][0].get_object().get('/FontDescriptor')\n  if d:\n   d=d.get_object()\n   if any(d.get(k) for k in ('/FontFile','/FontFile2','/FontFile3')): fonts.add(str(d.get('/FontName','')))\nprint(json.dumps({'pages':[p.extract_text() or '' for p in r.pages],'fonts':sorted(fonts),'all_fonts':sorted(all_fonts)},ensure_ascii=True))`
    const pdfInfo=JSON.parse(execFileSync(python,['-c',script,pdf],{encoding:'utf8'}))
    assert.ok(pdfInfo.pages.length>=2,'装饰分页回归没有生成第二页')
    for(const [index,text] of pdfInfo.pages.entries()){
      const plain=text.replace(/\s/g,'').normalize('NFKC')
      assert.ok(plain.includes('Mono文字水印可复制ABC'),`第 ${index+1} 页水印文字不可选取`)
      assert.ok(plain.includes('中文页眉ConsolasHeader'),`第 ${index+1} 页页眉缺失`)
      assert.ok(plain.includes('中文页脚ConsolasFooter'),`第 ${index+1} 页页脚缺失`)
    }
    const normalizedFonts=pdfInfo.fonts.join('').toLowerCase().replace(/[^a-z0-9]/g,'')
    assert.match(normalizedFonts,/cascadia(code|mono)|consolas/,'等宽字体未嵌入：'+prepared.font+' / '+normalizedFonts+' / '+pdfInfo.all_fonts.join(','))
    assert.match(normalizedFonts,/microsoftyahei|pingfang|notosanscjk/,'中文 fallback 字体未嵌入')
  }finally{await browser.close()}
})
