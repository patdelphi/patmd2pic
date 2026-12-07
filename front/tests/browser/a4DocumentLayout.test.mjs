// 验证 A4 图片 PDF 的主题、字体、逐页边距和表格续页表头。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('所选主题字体、每页边距和跨页表头正确渲染到 PDF', { skip: !(url && executablePath), timeout: 120000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    const folder = await mkdtemp(join(tmpdir(), 'md2card-a4-layout-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.goto(url, { waitUntil: 'networkidle0' })
    const style = await page.evaluate(async () => {
      const { exportMarkdownToA4Pdf } = await import('/src/export/exportPdf.ts')
      const { getCardTheme } = await import('/src/themes/cardThemes.ts')
      const theme = getCardTheme('xhs-pro')
      let observed
      const observer = new MutationObserver(() => {
        const body = [...document.querySelectorAll('.markdown-card-body')].find(node => node.querySelector('h1')?.textContent === 'PDF 测试')
        if (!body) return
        const heading = body.querySelector('h1')
        if (heading) observed = {font: getComputedStyle(heading).fontFamily, color: getComputedStyle(heading).color, theme: !!body.closest('.xhs-pro-card')}
      })
      observer.observe(document.body, { childList: true, subtree: true })
      const rows = Array.from({length: 85}, (_, i) => `| 行${i} | 完整内容 ${i} |`).join('\n')
      const markdown = '# PDF 测试\n\n| 项目 | 数据 |\n| --- | --- |\n' + rows
      try {
        await exportMarkdownToA4Pdf(markdown, {...theme.variables, '--accent-soft':'#ff0000'}, {fontFamily:'"SimSun", serif', headingColor:'#0033cc'}, 1, 'layout.pdf', false, theme.cardClassName)
        return observed
      } finally { observer.disconnect() }
    })
    assert.ok(style?.theme, '未使用所选主题')
    assert.match(style.font, /SimSun/i)
    assert.equal(style.color, 'rgb(0, 51, 204)')
    for (let i = 0; i < 100 && !(await readdir(folder)).includes('layout.pdf'); i++) await new Promise(resolve => setTimeout(resolve, 100))
    const pdf = join(folder, 'layout.pdf')
    const info = execFileSync('pdfinfo', [pdf], {encoding:'utf8'})
    const pages = Number(info.match(/Pages:\s+(\d+)/)?.[1])
    assert.ok(pages >= 3, `页数异常：${pages}`)
    const stats = []
    for (let i = 1; i <= pages; i++) {
      const prefix = join(folder, `page-${i}`)
      execFileSync('pdftoppm', ['-f', String(i), '-l', String(i), '-scale-to-x', '794', '-scale-to-y', '1123', '-png', '-singlefile', pdf, prefix])
      const base64 = (await readFile(prefix + '.png')).toString('base64')
      stats.push(await page.evaluate(async data => {
        const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode()
        const c = document.createElement('canvas'); c.width = image.width; c.height = image.height
        const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0)
        const {data: p} = ctx.getImageData(0,0,c.width,c.height)
        let topInk=0, bottomInk=0, headerRed=0
        for (let y=0; y<c.height; y++) for (let x=30; x<c.width-30; x++) {
          const j=(y*c.width+x)*4, r=p[j],g=p[j+1],b=p[j+2]
          if (y>=10 && y<25 && Math.min(r,g,b)<220) topInk++
          if (y>=c.height-25 && Math.min(r,g,b)<220) bottomInk++
          if (y>=50 && y<125 && r>220 && g<70 && b<70) headerRed++
        }
        return {topInk,bottomInk,headerRed}
      }, base64))
    }
    for (const [index, stat] of stats.entries()) {
      assert.equal(stat.topInk, 0, `第 ${index + 1} 页顶部没有留白：${JSON.stringify(stat)}`)
      assert.equal(stat.bottomInk, 0, `第 ${index + 1} 页底部没有留白：${JSON.stringify(stat)}`)
      if (index > 0) assert.ok(stat.headerRed > 100, `第 ${index + 1} 页未重复表头：${JSON.stringify(stat)}`)
    }
  } finally { await browser.close() }
})

// 应用里的背景、光影和页眉页脚设置应传入每张 A4 页面。
test('A4 PDF 使用所选背景和页面装饰', { skip: !(url && executablePath), timeout: 60000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    const folder = await mkdtemp(join(tmpdir(), 'md2card-a4-appearance-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.goto(url, { waitUntil: 'networkidle0' })
    const observed = await page.evaluate(async () => {
      const { exportMarkdownToA4Pdf } = await import('/src/export/exportPdf.ts')
      const { getCardTheme } = await import('/src/themes/cardThemes.ts')
      let result
      const observer = new MutationObserver(() => {
        const page = document.querySelector('[data-a4-page]')
        if (page?.querySelector('[data-card-header]')) result = {
          background: getComputedStyle(page).backgroundColor,
          color: getComputedStyle(page).color,
          header: page.querySelector('[data-card-header]')?.textContent,
          footer: page.querySelector('[data-card-footer]')?.textContent,
          watermark: page.textContent.includes('测试水印'),
          logo: !!page.querySelector('img[data-card-bounds]'),
          number: !!page.querySelector('[data-a4-page-number]'),
          overlay: !!page.querySelector('[data-a4-overlay]'),
        }
      })
      observer.observe(document.body, {childList:true,subtree:true})
      const logo = 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2720%27 height=%2720%27%3E%3Crect width=%2720%27 height=%2720%27 fill=%27red%27/%3E%3C/svg%3E'
      try {
        await exportMarkdownToA4Pdf('# 外观测试\n\n正文内容',getCardTheme('xhs-pro').variables,{fgColor:'#123456'},1,'appearance.pdf',false,'xhs-pro-card',undefined,{
          backgroundStyle:{backgroundColor:'#fff1a8'}, overlay:{id:'vignette',overlayStyle:{background:'linear-gradient(transparent, rgba(0,0,0,.1))'}},
          headerText:'页眉测试',footerText:'页脚测试',showPageNumbers:true,
          watermark:{enabled:true,text:'测试水印',position:'center',opacity:.4,fontSize:14,color:null,rotate:0},
          logo:{dataUrl:logo,position:'top-right',size:20,radius:0,opacity:1},
        })
        return result
      } finally { observer.disconnect() }
    })
    assert.deepEqual(observed,{background:'rgb(255, 241, 168)',color:'rgb(18, 52, 86)',header:'页眉测试',footer:'页脚测试',watermark:true,logo:true,number:true,overlay:true})
    for(let i=0;i<100 && !(await readdir(folder)).includes('appearance.pdf');i++) await new Promise(resolve=>setTimeout(resolve,100))
    const pdf=join(folder,'appearance.pdf'), prefix=join(folder,'appearance')
    execFileSync('pdftoppm',['-f','1','-l','1','-scale-to-x','794','-scale-to-y','1123','-png','-singlefile',pdf,prefix])
    const base64=(await readFile(prefix+'.png')).toString('base64')
    const pixel=await page.evaluate(async data=>{const img=new Image();img.src=`data:image/png;base64,${data}`;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return [...ctx.getImageData(5,500,1,1).data]},base64)
    assert.ok(pixel[0]>200 && pixel[1]>175 && pixel[2]<190, `背景色未写入 PDF：${pixel}`)
  } finally { await browser.close() }
})

// 对比 PDF 实际像素，确保字体选项影响导出结果。
test('所选字体实际写入 A4 PDF 页面', { skip: !(url && executablePath), timeout: 60000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    const folder = await mkdtemp(join(tmpdir(), 'md2card-a4-fonts-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    await page.goto(url, { waitUntil: 'networkidle0' })
    await page.evaluate(async () => {
      const { exportMarkdownToA4Pdf } = await import('/src/export/exportPdf.ts')
      const { getCardTheme } = await import('/src/themes/cardThemes.ts')
      const theme = getCardTheme('xhs-pro')
      for (const [font, name] of [['"SimSun", serif','song.pdf'], ['"Microsoft YaHei", sans-serif','hei.pdf']]) {
        await exportMarkdownToA4Pdf('# 字体样式对比\n\n这是一段用于比较中文字体输出的测试内容。',theme.variables,{fontFamily:font,fontScale:1.4},1,name,false,theme.cardClassName)
      }
    })
    for(let i=0;i<100;i++){const names=await readdir(folder);if(names.includes('song.pdf')&&names.includes('hei.pdf'))break;await new Promise(resolve=>setTimeout(resolve,100))}
    const files=[]
    for(const name of ['song','hei']){const prefix=join(folder,name);execFileSync('pdftoppm',['-f','1','-l','1','-scale-to-x','794','-scale-to-y','1123','-png','-singlefile',prefix+'.pdf',prefix]);files.push((await readFile(prefix+'.png')).toString('base64'))}
    const changed=await page.evaluate(async files=>{const arrays=[];for(const data of files){const img=new Image();img.src=`data:image/png;base64,${data}`;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);arrays.push(ctx.getImageData(0,35,c.width,200).data)}let n=0;for(let i=0;i<arrays[0].length;i+=4)if(arrays[0][i]!==arrays[1][i]||arrays[0][i+1]!==arrays[1][i+1]||arrays[0][i+2]!==arrays[1][i+2])n++;return n},files)
    assert.ok(changed>300, `不同字体输出的像素几乎相同：${changed}`)
  } finally { await browser.close() }
})

// 宽表缩放后，续页表头仍须与正文的列宽和字号一致。
test('宽表跨页续表头保持原表缩放和列宽', { skip: !(url && executablePath), timeout: 120000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.goto(url, { waitUntil: 'networkidle0' })
    const result = await page.evaluate(async () => {
      const { exportMarkdownToA4Pdf } = await import('/src/export/exportPdf.ts')
      const { getCardTheme } = await import('/src/themes/cardThemes.ts')
      const samples=[]
      const observer=new MutationObserver(()=>{
        const root=document.querySelector('[data-a4-page]')
        const body=root?.querySelector('.markdown-card-body table')
        const duplicate=root?.querySelector('[data-a4-table-header] table')
        if(!body||!duplicate)return
        const a=[...body.querySelectorAll('thead tr:first-child th')],b=[...duplicate.querySelectorAll('thead tr:first-child th')]
        if(a.length!==b.length)return
        samples.push(a.map((el,i)=>({width:el.getBoundingClientRect().width-b[i].getBoundingClientRect().width,height:el.getBoundingClientRect().height-b[i].getBoundingClientRect().height})))
      })
      observer.observe(document.body,{childList:true,subtree:true})
      const row=x=>'| '+Array.from({length:20},(_,i)=>x+i).join(' | ')+' |'
      const text=[row('标题'),'| '+Array(20).fill('---').join(' | ')+' |',...Array.from({length:80},(_,i)=>row('数据'+i))].join('\n')
      try{const theme=getCardTheme('xhs-pro');await exportMarkdownToA4Pdf(text,theme.variables,{},1,'wide.pdf',false,theme.cardClassName);return samples}finally{observer.disconnect()}
    })
    assert.ok(result.length>0,'没有观察到续页表头')
    for(const row of result) for(const cell of row){assert.ok(Math.abs(cell.width)<1.5,JSON.stringify(cell));assert.ok(Math.abs(cell.height)<1.5,JSON.stringify(cell))}
  } finally {await browser.close()}
})

// 分页时标题应跟随内容，表头不能独自留在上一页。
test('标题及表头不会孤立在页尾', { skip: !(url && executablePath), timeout: 120000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.goto(url,{waitUntil:'networkidle0'})
    const result=await page.evaluate(async()=>{
      const { exportMarkdownToA4Pdf }=await import('/src/export/exportPdf.ts')
      const { getCardTheme }=await import('/src/themes/cardThemes.ts')
      const original=HTMLCanvasElement.prototype.toDataURL, findings=[]
      HTMLCanvasElement.prototype.toDataURL=function(...args){
        if(this.width===794 && this.height===1123){
          const paper=document.querySelector('[data-a4-page]'),body=paper?.querySelector('.markdown-card-body'), viewport=body?.parentElement?.parentElement
          if(body&&viewport){const v=viewport.getBoundingClientRect(),bad=[]
            for(const h of body.querySelectorAll('h1,h2,h3')){const r=h.getBoundingClientRect(),next=h.nextElementSibling?.getBoundingClientRect();if(next&&r.top>=v.top-1&&r.bottom<=v.bottom+1&&next.top>=v.bottom-1)bad.push('heading')}
            for(const head of body.querySelectorAll('thead')){const r=head.getBoundingClientRect(),row=head.parentElement?.querySelector('tbody tr')?.getBoundingClientRect();if(row&&r.top>=v.top-1&&r.bottom<=v.bottom+1&&row.top>=v.bottom-1)bad.push('table')}
            findings.push(bad)
          }
        }
        return original.apply(this,args)
      }
      const table='| 名称 | 说明 |\n| --- | --- |\n| 第一行 | 必须跟随表头 |\n| 第二行 | 内容 |'
      const blocks=Array.from({length:18},(_,i)=>('普通正文内容用于填充页面。\n\n'.repeat(10))+`## 测试标题${i}\n\n### 下一级标题${i}\n\n${table}\n\n`)
      try{const t=getCardTheme('xhs-pro');await exportMarkdownToA4Pdf(blocks.join(''),t.variables,{},1,'orphans.pdf',false,t.cardClassName);return findings}finally{HTMLCanvasElement.prototype.toDataURL=original}
    })
    assert.ok(result.length>3,`页数不足：${result.length}`)
    assert.deepEqual(result.flat(),[])
  } finally {await browser.close()}
})

// 从页面按钮导出，核对页面设置完整传递到 A4 渲染。
test('页面按钮将已选主题字体背景和页眉页脚传给 A4 PDF', { skip: !(url && executablePath), timeout: 60000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page=await browser.newPage(),folder=await mkdtemp(join(tmpdir(),'md2card-a4-ui-'))
    const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:folder})
    await page.evaluateOnNewDocument(()=>{
      if(!sessionStorage.seed){sessionStorage.seed='1';localStorage.setItem('md2card_editor_state',JSON.stringify({markdown:'# 页面配置验证\n\n正文。',cardThemeId:'ink-paper',fontFamily:'"SimSun", serif',backgroundId:'mint-mist',overlayId:'soft-glow',headerText:'我的页眉',footerText:'我的页脚',fullHeight:true,autoPagination:false,splitMode:false,exportScale:1,showPageNumbers:true,logo:{dataUrl:null}}))}
    })
    await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForSelector('.card-export-root',{timeout:30000})
    await page.evaluate(()=>{
      window.__a4Observed=null
      new MutationObserver(()=>{const p=document.querySelector('[data-a4-page]'),b=p?.querySelector('.markdown-card-body');if(b)window.__a4Observed={theme:p.classList.contains('card-ink-paper'),font:getComputedStyle(b).fontFamily,background:getComputedStyle(p).backgroundImage,overlay:!!p.querySelector('[data-a4-overlay]'),header:p.querySelector('[data-card-header]')?.textContent,footer:p.querySelector('[data-card-footer]')?.textContent,number:!!p.querySelector('[data-a4-page-number]')}}).observe(document.body,{childList:true,subtree:true})
    })
    await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('A4 文档 PDF')).click())
    for(let i=0;i<200 && !(await readdir(folder)).some(x=>x.endsWith('.pdf'));i++)await new Promise(resolve=>setTimeout(resolve,100))
    const names=await readdir(folder);assert.ok(names.some(x=>x.endsWith('.pdf')), '页面导出未完成')
    const result=await page.evaluate(()=>window.__a4Observed)
    assert.equal(result.theme,true);assert.match(result.font,/SimSun/i);assert.match(result.background,/gradient/);assert.equal(result.overlay,true);assert.equal(result.header,'我的页眉');assert.equal(result.footer,'我的页脚');assert.equal(result.number,true)
  } finally {await browser.close()}
})

// 使用真实长文检查连续标题跨页，避免标题留在上一页。
test('真实长文的连续标题不孤立在页尾', { skip: !(url && executablePath && process.env.MD2CARD_SAMPLE_PATH), timeout: 240000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const source=await readFile(process.env.MD2CARD_SAMPLE_PATH,'utf8')
  const browser=await puppeteer.launch({executablePath,headless:true,protocolTimeout:240000})
  try{
    const page=await browser.newPage(),folder=await mkdtemp(join(tmpdir(),'md2card-a4-verified-'))
    const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:folder})
    await page.goto(url,{waitUntil:'networkidle0'})
    const scale=Number(process.env.MD2CARD_TEST_SCALE || 1)
    const stats=await page.evaluate(async ({markdown,scale})=>{
      const {exportMarkdownToA4Pdf}=await import('/src/export/exportPdf.ts');const {getCardTheme}=await import('/src/themes/cardThemes.ts')
      const original=HTMLCanvasElement.prototype.toDataURL,orphans=[];let pageNo=0
      HTMLCanvasElement.prototype.toDataURL=function(...args){
        if(this.width===794*scale&&this.height===1123*scale){pageNo++;const paper=document.querySelector('[data-a4-page]'),body=paper?.querySelector('.markdown-card-body'),viewport=body?.parentElement?.parentElement;if(body&&viewport){const v=viewport.getBoundingClientRect();for(const h of body.querySelectorAll('h1,h2,h3')){const a=h.getBoundingClientRect(),next=h.nextElementSibling,b=next?.getBoundingClientRect();if(b&&a.top>=v.top-1&&a.bottom<=v.bottom+1&&b.top>=v.bottom-1)orphans.push({page:pageNo,heading:h.tagName,next:next.tagName})}}}
        return original.apply(this,args)
      }
      try{const theme=getCardTheme('xhs-pro');await exportMarkdownToA4Pdf(markdown,theme.variables,{fontFamily:'"SimSun", serif'},scale,'real-layout.pdf',true,theme.cardClassName,undefined,{showPageNumbers:true});return {pageNo,orphans}}finally{HTMLCanvasElement.prototype.toDataURL=original}
    },{markdown:source,scale})
    assert.ok(stats.pageNo>20);assert.deepEqual(stats.orphans,[])
    for(let i=0;i<100 && !(await readdir(folder)).includes('real-layout.pdf');i++) await new Promise(resolve=>setTimeout(resolve,100))
    const file=join(folder,'real-layout.pdf')
    assert.equal((await readFile(file)).subarray(0,5).toString(),'%PDF-')
    console.log('A4 验证文件：'+file+'，页数：'+stats.pageNo)
  }finally{await browser.close()}
})

// 用真实文档末尾的多列表格检查续页表头的实际列宽和高度。
test('真实长表格的续页表头与正文列宽一致', { skip: !(url && executablePath && process.env.MD2CARD_SAMPLE_PATH), timeout: 90000 }, async () => {
  const {default:puppeteer}=await import('puppeteer')
  const source=await readFile(process.env.MD2CARD_SAMPLE_PATH,'utf8')
  const tables=source.match(/(?:^[ \t]*\|[^\r\n]*\|[ \t]*\r?\n){3,}/gm) ?? []
  assert.ok(tables.length)
  const browser=await puppeteer.launch({executablePath,headless:true})
  try {
    const page=await browser.newPage(),folder=await mkdtemp(join(tmpdir(),'md2card-real-table-'))
    const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:folder})
    await page.goto(url,{waitUntil:'networkidle0'})
    const measurements=await page.evaluate(async source=>{
      const {exportMarkdownToA4Pdf}=await import('/src/export/exportPdf.ts'),{getCardTheme}=await import('/src/themes/cardThemes.ts')
      const samples=[]
      const observer=new MutationObserver(()=>{const root=document.querySelector('[data-a4-page]'),body=root?.querySelector('.markdown-card-body table'),header=root?.querySelector('[data-a4-table-header] table');if(!body||!header)return;const a=[...body.querySelectorAll('thead tr:first-child th')],b=[...header.querySelectorAll('thead tr:first-child th')];if(a.length!==b.length)return;samples.push(a.map((el,i)=>({width:el.getBoundingClientRect().width-b[i].getBoundingClientRect().width,height:el.getBoundingClientRect().height-b[i].getBoundingClientRect().height})))})
      observer.observe(document.body,{childList:true,subtree:true})
      try{const theme=getCardTheme('xhs-pro');await exportMarkdownToA4Pdf(source,theme.variables,{fontFamily:'"SimSun", serif'},1,'real-table.pdf',false,theme.cardClassName);return samples}finally{observer.disconnect()}
    },'填充段落\n\n'.repeat(20)+tables.at(-1))
    assert.ok(measurements.length,'没有生成续页表头')
    for(const row of measurements)for(const cell of row){assert.ok(Math.abs(cell.width)<1.5,JSON.stringify(cell));assert.ok(Math.abs(cell.height)<1.5,JSON.stringify(cell))}
  }finally{await browser.close()}
})
