// 验证 A4 页边的水印、标志、页眉、页脚和页码不会相互覆盖。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('角落装饰与长页眉、长页脚及页码不重叠', { skip: !(url && executablePath), timeout: 120000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    const folder = await mkdtemp(join(tmpdir(), 'md2card-a4-decoration-'))
    const cdp = await page.createCDPSession()
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: folder })
    console.log(`PDF 样本目录：${folder}`)
    await page.goto(url, { waitUntil: 'networkidle0' })
    const results = await page.evaluate(async () => {
      const { exportMarkdownToA4Pdf } = await import('/src/export/exportPdf.ts')
      const { getCardTheme } = await import('/src/themes/cardThemes.ts')
      const logo = 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2720%27 height=%2720%27%3E%3Crect width=%2720%27 height=%2720%27 fill=%27red%27/%3E%3C/svg%3E'
      const cases = [
        {name:'左上水印和页眉', edge:'top-left', headerText:'页眉内容\n第二行'},
        {name:'左上水印标志和页眉', edge:'top-left', logo:true, headerText:'页眉内容\n第二行'},
        {name:'右上水印和长页眉', edge:'top-right', headerText:'较长页眉用于测试不同角落的空间'.repeat(5)},
        {name:'左下水印和页脚', edge:'bottom-left', footerText:'页脚内容\n第二行'},
        {name:'左下水印标志和页脚', edge:'bottom-left', logo:true, footerText:'页脚内容\n第二行'},
        {name:'右下水印标志页码和页脚', edge:'bottom-right', logo:true, number:true, footerText:'测试'.repeat(24)},
        {name:'右下水印标志页码和更长页脚', edge:'bottom-right', logo:true, number:true, footerText:'测试'.repeat(28)},
        {name:'旋转水印标志和页眉', edge:'top-left', logo:true, rotate:-25, headerText:'测试旋转水印与页眉'},
      ]
      const theme = getCardTheme('xhs-pro')
      const original = HTMLCanvasElement.prototype.toDataURL
      const reports = []
      const intersects = (a,b) => a && b && Math.min(a.right,b.right)-Math.max(a.left,b.left)>0.5 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>0.5
      try {
        for (const item of cases) {
          const failures = []
          let pages = 0
          HTMLCanvasElement.prototype.toDataURL = function (...args) {
            const paper = document.querySelector('[data-a4-page]')
            if (paper && this.width === 794 && this.height === 1123) {
              pages++
              const watermark = paper.querySelector('div[data-card-bounds]')
              const image = paper.querySelector('img[data-card-bounds]')
              const number = paper.querySelector('[data-a4-page-number]')
              const header = paper.querySelector('[data-card-header]')
              const footer = paper.querySelector('[data-card-footer]')
              const body = paper.querySelector('.markdown-card-body')
              const viewport = body?.parentElement?.parentElement
              const rect = node => node?.getBoundingClientRect()
              const lines = node => { if (!node) return []; const range = document.createRange(); range.selectNodeContents(node); return [...range.getClientRects()] }
              for (const [label, node] of [['页眉',header],['页脚',footer]]) for (const line of lines(node)) {
                for (const [other, element] of [['水印',watermark],['标志',image],['页码',number]]) {
                  if (intersects(line,rect(element))) failures.push(`${label}与${other}重叠`)
                }
              }
              if (intersects(rect(number),rect(watermark))) failures.push('页码与水印重叠')
              if (intersects(rect(number),rect(image))) failures.push('页码与标志重叠')
              const v=rect(viewport)
              if (v && header && v.top < rect(header).bottom + 6) failures.push('正文覆盖页眉')
              if (v && footer && v.bottom > rect(footer).top - 6) failures.push('正文覆盖页脚')
            }
            return original.apply(this,args)
          }
          const options = {
            headerText:item.headerText, footerText:item.footerText, showPageNumbers:item.number,
            watermark:{enabled:true,text:'测试水印',position:item.edge,opacity:.4,fontSize:20,color:null,rotate:item.rotate || 0},
            logo:item.logo ? {dataUrl:logo,position:item.edge,size:48,radius:0,opacity:1} : undefined,
          }
          const rows=Array.from({length:65},(_,i)=>`| ${i} | 一行测试数据 |`).join('\n')
          await exportMarkdownToA4Pdf('# 测试\n\n| 序号 | 内容 |\n|---|---|\n'+rows,theme.variables,{},1,`overlap-${reports.length}.pdf`,false,theme.cardClassName,undefined,options)
          reports.push({name:item.name,pages,failures:[...new Set(failures)]})
        }
      } finally { HTMLCanvasElement.prototype.toDataURL = original }
      return reports
    })
    for (let i = 0; i < 100 && (await readdir(folder)).filter(name => name.endsWith('.pdf')).length < results.length; i++) await new Promise(resolve => setTimeout(resolve, 100))
    assert.equal((await readdir(folder)).filter(name => name.endsWith('.pdf')).length, results.length, 'PDF 下载未完成')
    for (const result of results) assert.ok(result.pages >= 2, `${result.name}未检查跨页`)
    assert.deepEqual(results.filter(item => item.failures.length), [], JSON.stringify(results))
  } finally { await browser.close() }
})
