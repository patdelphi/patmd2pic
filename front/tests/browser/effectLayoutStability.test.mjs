// 切换主题时，编辑区和控制面板应始终保持布局稳定。
import { test } from 'node:test'
import assert from 'node:assert/strict'
const url = process.env.MD2CARD_TEST_URL
const executablePath = process.env.MD2CARD_BROWSER_EXECUTABLE

test('自动分页时切换主题不改变编辑区和控制面板的位置', { skip: !(url && executablePath), timeout: 60000 }, async () => {
  const { default: puppeteer } = await import('puppeteer')
  const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 标题\n\n' + '这是用于观察页面稳定的文字。\n\n'.repeat(35), cardWidth: 440, cardHeight: 500, autoPagination: true, splitMode: false, hideOverflow: true })))
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelectorAll('.card-export-root').length > 1 && !document.body.textContent.includes('正在自动分页'), { timeout: 45000 })
    const result = await page.evaluate(async () => {
      const editor = document.querySelector('.cm-editor').closest('.app-panel')
      const panel = document.querySelector('aside.app-panel')
      const preview = [...document.querySelectorAll('main > .app-panel')].find(el => el.textContent.includes('预览'))
      const snapshot = () => [editor, panel, preview].map(el => { const r=el.getBoundingClientRect(); return [r.x,r.y,r.width,r.height] })
      const before = snapshot(); const samples = []; const marker = document.querySelector('.cm-editor')
      const scroller = document.querySelector('.card-export-root').closest('.overflow-auto')
      scroller.scrollTop = Math.max(0, scroller.scrollHeight / 3)
      const originalScroll = scroller.scrollTop
      let missing = false; let smallestScroll = originalScroll; let blockedWhilePending = false
      let running=true; const collect=()=>{ samples.push(snapshot()); if (!scroller.querySelector('.card-export-root')) missing = true; if (document.querySelector('[role="status"]')?.textContent.includes('正在自动分页') && document.querySelector('[aria-label="下载这张卡片"]')?.disabled) blockedWhilePending = true; smallestScroll = Math.min(smallestScroll, scroller.scrollTop); if(running) requestAnimationFrame(collect) }; requestAnimationFrame(collect)
      document.querySelector('button[title="水墨纸笺"]').click()
      await new Promise(resolve => setTimeout(resolve, 1800)); running=false
      return { before, samples, missing, originalScroll, smallestScroll, blockedWhilePending, sameEditor: marker === document.querySelector('.cm-editor'), previewUpdated: !!document.querySelector('.card-ink-paper') }
    })
    assert.equal(result.missing, false, '重新分页时预览不应被卸载')
    assert.equal(result.blockedWhilePending, true, '重新分页期间不能导出旧预览')
    assert.ok(result.smallestScroll >= result.originalScroll - 2, '重新分页时预览滚动位置不应归零')
    assert.equal(result.sameEditor, true); assert.equal(result.previewUpdated, true)
    for (const sample of result.samples) for (let i=0;i<sample.length;i++) for(let j=0;j<4;j++) assert.ok(Math.abs(sample[i][j]-result.before[i][j]) < 1, `面板 ${i} 坐标 ${j}：${result.before[i][j]} -> ${sample[i][j]}`)
  } finally { await browser.close() }
})


test('切换光影时保留现有分页，不重复测量', { skip: !(url && executablePath), timeout: 60000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 })
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 内容\n\n' + '测试文字。\n\n'.repeat(25), autoPagination: true, splitMode: false })))
    await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.card-export-root')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('细调')).click())
    await new Promise(resolve => setTimeout(resolve, 350))
    await page.evaluate(() => [...document.querySelectorAll('[role="combobox"]')].find(b => b.textContent.includes('无光影')).click())
    await page.waitForSelector('[role="option"]')
    await page.evaluate(() => { window.__measureRuns = 0; const observer = new MutationObserver(() => { if (document.body.textContent.includes('正在自动分页')) window.__measureRuns++ }); observer.observe(document.body, { subtree: true, childList: true, characterData: true }); window.__observer = observer; [...document.querySelectorAll('[role="option"]')].find(x => x.textContent.includes('柔光')).click() })
    await new Promise(resolve => setTimeout(resolve, 800))
    const value = await page.evaluate(() => { window.__observer.disconnect(); return { count: window.__measureRuns, overlay: document.querySelector('.card-export-root')?.innerHTML.includes('radial-gradient') } })
    assert.equal(value.overlay, true); assert.equal(value.count, 0, '光影变化无需重新分页')
  } finally { await browser.close() }
})


test('桌面三栏宽度由窗口决定，内容和主题变化不改变栏宽', { skip: !(url && executablePath), timeout: 60000 }, async () => {
  const { default: puppeteer } = await import('puppeteer'); const browser = await puppeteer.launch({ executablePath, headless: true })
  try {
    const page = await browser.newPage()
    await page.evaluateOnNewDocument(() => localStorage.setItem('md2card_editor_state', JSON.stringify({ markdown: '# 标题\n\n' + '长内容'.repeat(500), cardWidth: 800, cardHeight: 300, autoPagination: false, splitMode: false, hideOverflow: true })))
    for (const width of [800, 1024, 1280, 1920]) {
      await page.setViewport({ width, height: 800 }); await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('.card-export-root')
      const measure = () => page.evaluate(() => [...document.querySelector('main').children].map(el => { const r = el.getBoundingClientRect(); return { x: r.x, width: r.width } }))
      const before = await measure(); assert.equal(before.length, 3)
      assert.ok(Math.abs(before[0].width - before[1].width) < 1, `${width}px 时编辑区 ${before[0].width} 预览区 ${before[1].width}`)
      assert.ok(Math.abs(before[2].width - 340) < 1)
      await page.evaluate(() => document.querySelector('button[title="水墨纸笺"]').click())
      await new Promise(resolve => setTimeout(resolve, 500)); const after = await measure()
      for (let i=0; i<3; i++) assert.ok(Math.abs(before[i].x-after[i].x)<1 && Math.abs(before[i].width-after[i].width)<1, `${width}px 的第 ${i+1} 栏发生变化`)
      await page.evaluate(() => { const item = document.createElement('div'); item.style.width = '5000px'; item.textContent = '超宽内容'; document.querySelector('.card-export-root').appendChild(item) })
      const wide = await measure()
      for (let i=0; i<3; i++) assert.ok(Math.abs(before[i].width-wide[i].width)<1, `超宽内容改变了第 ${i+1} 栏`)

    }
  } finally { await browser.close() }
})
