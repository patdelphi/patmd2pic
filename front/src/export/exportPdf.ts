// PDF 导出：渲染卡片与 A4 文档并保存文件。
import { ensureFullHeightFits } from './fullHeightCapture'
import { jsPDF } from 'jspdf'
import { inlineComputedColors } from './inlineComputedStyles'
import { toBlob, toCanvas } from 'html-to-image'
import { replacePageBreaks } from '@/features/preview/splitMarkdown'
import { normalizeTableLineBreaks } from '@/features/preview/normalizeTableLineBreaks'
import { splitWideTables } from '@/features/preview/splitWideTables'
import { prepareExportAssets } from './prepareExportAssets'
import { captureCardPages } from './captureCardPages'
import { validateCaptureSize } from './validateCaptureSize'
import { paginateA4Document } from './a4DocumentLayout'
import { prepareA4CodeBlocks } from './prepareA4CodeBlocks'
import { pruneA4Offscreen } from './pruneA4Offscreen'
import type { CSSProperties } from 'react'
import type { LightOverlayPreset } from '@/themes/lightOverlays'
import type { LogoConfig } from '@/features/preview/CardLogo'
import type { WatermarkConfig } from '@/features/preview/CardWatermark'

export async function exportCardsToPdf(
  nodes: HTMLElement[],
  cardWidth: number,
  cardHeight: number,
  pixelRatio = 2,
  fileName = 'cards.pdf',
): Promise<void> {
  if (nodes.length === 0) throw new Error('没有可导出的卡片')

  const firstHeight = nodes[0]!.classList.contains('card-full-height') ? nodes[0]!.offsetHeight : cardHeight
  const pdf = new jsPDF({
    orientation: cardWidth <= firstHeight ? 'portrait' : 'landscape',
    unit: 'px',
    format: [cardWidth, firstHeight],
    hotfixes: ['px_scaling'],
  })

  const blobs = await captureCardPages(nodes, async (node) => {
    await prepareExportAssets(node)
    ensureFullHeightFits(node, pixelRatio)
    const restore = inlineComputedColors(node)
    try {
      return await toBlob(node, { pixelRatio, includeQueryParams: true })
    } finally {
      restore()
    }
  })

  for (let i = 0; i < blobs.length; i++) {
    const dataUrl = await blobToDataUrl(blobs[i]!)
    // 自适应卡片可能高度不同，PDF 每页使用对应卡片的实际高度。
    const pageHeight = nodes[i]!.classList.contains('card-full-height') ? nodes[i]!.offsetHeight : cardHeight
    if (pageHeight > 14400) throw new Error('卡片高度超过 PDF 页面限制，请使用 PNG 导出')
    if (i > 0) pdf.addPage([cardWidth, pageHeight], cardWidth <= pageHeight ? 'portrait' : 'landscape')
    pdf.addImage(dataUrl, 'PNG', 0, 0, cardWidth, pageHeight)
  }

  pdf.save(fileName)
}

// ── A4 document PDF ──────────────────────────────────────────────────────────
// Renders the full markdown content as a flowing A4 document (not card images).

export async function exportMarkdownToA4Pdf(
  markdown: string,
  themeVariables: Record<string, string>,
  overrides: {
    fgColor?: string | null
    headingColor?: string | null
    accentColor?: string | null
    fontFamily?: string | null
    fontScale?: number
  },
  pixelRatio = 2,
  fileName = 'document-a4.pdf',
  manualBreaks = true,
  themeClassName = '',
  splitWideTableWidth?: number,
  appearance: {
    backgroundStyle?: CSSProperties
    overlay?: LightOverlayPreset
    headerText?: string
    footerText?: string
    logo?: LogoConfig
    watermark?: WatermarkConfig
    showPageNumbers?: boolean
    pageNumberColor?: string | null
  } = {},
): Promise<void> {
  const A4_W = 794
  const A4_H = 1123
  const DOC_PADDING = 56

  // Replace card split markers with visual dividers for document layout
  const normalized = normalizeTableLineBreaks(markdown)
  const docMarkdown = replacePageBreaks(splitWideTableWidth ? splitWideTables(normalized, splitWideTableWidth) : normalized, manualBreaks)

  // 独立页面背景与裁切窗口：每一页均使用选中主题和相同的上下边距。
  const wrapper = document.createElement('div')
  Object.assign(wrapper.style, {
    position: 'fixed', top: '0', left: '0', width: '0px', height: '0px',
    overflow: 'hidden', pointerEvents: 'none', zIndex: '0',
  })
  const paper = document.createElement('div')
  paper.className = themeClassName
  paper.dataset.a4Page = ''
  Object.assign(paper.style, {
    position: 'relative', width: `${A4_W}px`, height: `${A4_H}px`,
    boxSizing: 'border-box',
    overflow: 'hidden',
  })
  if (appearance.backgroundStyle && Object.keys(appearance.backgroundStyle).length) {
    Object.assign(paper.style, appearance.backgroundStyle)
  } else {
    paper.style.background = themeVariables['--card-bg'] ?? '#ffffff'
  }
  for (const [key, val] of Object.entries(themeVariables)) paper.style.setProperty(key, val)
  if (overrides.fgColor) paper.style.setProperty('--card-fg', overrides.fgColor)
  paper.style.color = overrides.fgColor || themeVariables['--card-fg'] || ''
  if (overrides.headingColor) paper.style.setProperty('--heading-color', overrides.headingColor)
  if (overrides.accentColor) paper.style.setProperty('--accent', overrides.accentColor)
  if (overrides.fontFamily) {
    paper.style.setProperty('--body-font', overrides.fontFamily)
    paper.style.setProperty('--heading-font', overrides.fontFamily)
  }
  paper.style.setProperty('--font-scale', String(overrides.fontScale ?? 1))

  const viewport = document.createElement('div')
  Object.assign(viewport.style, {
    position: 'absolute', left: '0', top: `${DOC_PADDING}px`, width: `${A4_W}px`,
    height: `${A4_H - DOC_PADDING * 2}px`, overflow: 'hidden',
  })
  const container = document.createElement('div')
  Object.assign(container.style, {
    width: `${A4_W}px`, position: 'relative', boxSizing: 'border-box',
    padding: `0 ${DOC_PADDING}px`,
  })
  viewport.appendChild(container)
  paper.appendChild(viewport)
  if (appearance.overlay && appearance.overlay.id !== 'none') {
    const overlay = document.createElement('div')
    overlay.dataset.a4Overlay = ''
    overlay.className = `pointer-events-none absolute inset-0 z-10 ${appearance.overlay.overlayClassName ?? ''}`
    Object.assign(overlay.style, appearance.overlay.overlayStyle)
    paper.appendChild(overlay)
  }
  // 角落水印与 Logo 同时启用时，按预览规则错开并预留正文空间。
  const mark = appearance.watermark
  const markSize = mark?.enabled && mark.text.trim() && Number.isFinite(mark.fontSize) ? Math.max(0, mark.fontSize) : 0
  const angle = Number.isFinite(mark?.rotate) ? mark!.rotate * Math.PI / 180 : 0
  const markHeight = markSize * (1.5 * Math.abs(Math.cos(angle)) + Array.from(mark?.text ?? '').length * 1.25 * Math.abs(Math.sin(angle)))
  const markWidth = markSize * (1.5 * Math.abs(Math.sin(angle)) + Array.from(mark?.text ?? '').length * 1.25 * Math.abs(Math.cos(angle)))
  const plainMarkWidth = markSize * Array.from(mark?.text ?? '').length * 1.25
  const markOffset = appearance.logo?.dataUrl && markSize && appearance.logo.position === mark?.position
    ? Math.ceil(appearance.logo.size + 8 + Math.max(0, (markWidth - plainMarkWidth) / 2)) : 0
  const addMarginText = (text: string | undefined, edge: 'top' | 'bottom') => {
    if (!text) return null
    const node = document.createElement('div')
    node.dataset[edge === 'top' ? 'cardHeader' : 'cardFooter'] = ''
    node.textContent = text
    Object.assign(node.style, {
      position: 'absolute', [edge]: '14px', left: `${DOC_PADDING}px`, right: `${DOC_PADDING}px`,
      color: 'var(--card-muted)', fontFamily: 'var(--body-font)', fontSize: '12px',
      lineHeight: '1.5', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', zIndex: '20',
    })
    const logo = appearance.logo
    if (logo?.dataUrl && logo.position === `${edge}-left`) node.style.paddingLeft = `${Math.max(0, logo.size - DOC_PADDING + 22)}px`
    if (logo?.dataUrl && logo.position === `${edge}-right`) node.style.paddingRight = `${Math.max(0, logo.size - DOC_PADDING + 22)}px`
    if (edge === 'bottom' && appearance.showPageNumbers) node.style.paddingRight = `${Math.max(70, parseFloat(node.style.paddingRight) || 0)}px`
    paper.appendChild(node)
    return node
  }
  const headerText = addMarginText(appearance.headerText, 'top')
  const footerText = addMarginText(appearance.footerText, 'bottom')
  const pageNumber = appearance.showPageNumbers ? document.createElement('div') : null
  if (pageNumber) {
    pageNumber.dataset.a4PageNumber = ''
    // 分页前用足够宽的占位数字，为多页页码预留空间。
    pageNumber.textContent = '888888 / 888888'
    Object.assign(pageNumber.style, {
      position: 'absolute', bottom: '14px', right: `${Math.max(DOC_PADDING, appearance.logo?.dataUrl && appearance.logo.position === 'bottom-right' ? appearance.logo.size + 22 : 0, markSize && mark?.position === 'bottom-right' ? Math.ceil(22 + markOffset + markWidth) : 0)}px`, zIndex: '20',
      color: appearance.pageNumberColor || 'var(--card-muted)', fontSize: '10px',
    })
    paper.appendChild(pageNumber)
  }
  const decorations = document.createElement('div')
  paper.appendChild(decorations)
  wrapper.appendChild(paper)
  document.body.appendChild(wrapper)

  // ── render markdown via React ─────────────────────────────────────────────
  const [{ createRoot }, { flushSync }, React, { MarkdownCardBody }, { CardLogo }, { CardWatermark }] = await Promise.all([
    import('react-dom/client'),
    import('react-dom'),
    import('react'),
    import('@/features/preview/MarkdownCardBody'),
    import('@/features/preview/CardLogo'),
    import('@/features/preview/CardWatermark'),
  ])

  const root = createRoot(container)
  const decorationRoot = createRoot(decorations)
  try {
  // flushSync forces synchronous React render before reading layout
  flushSync(() => {
    root.render(React.createElement(MarkdownCardBody, { content: docMarkdown }))
    decorationRoot.render(React.createElement(React.Fragment, null,
      appearance.logo && React.createElement(CardLogo, { config: appearance.logo }),
      appearance.watermark && React.createElement(CardWatermark, { config: appearance.watermark, fallbackColor: overrides.accentColor || themeVariables['--accent'] || '#000', cornerOffset: markOffset }),
    ))
  })
  await prepareExportAssets(paper)

  if (container.scrollHeight === 0) {
    throw new Error('文档渲染失败，内容高度为 0')
  }
  // 每次仅捕获一页，避免长文触发单张画布高度上限。
  validateCaptureSize(A4_W, A4_H, pixelRatio)
  // 表格正常行保持整体，超高行仍按文字行拆分；续页为原表头预留空间。
  const rootRect = container.getBoundingClientRect()
  const rootTop = rootRect.top
  const topLogo = appearance.logo?.dataUrl && appearance.logo.position.startsWith('top-') ? appearance.logo.size + 28 : 0
  const bottomLogo = appearance.logo?.dataUrl && appearance.logo.position.startsWith('bottom-') ? appearance.logo.size + 28 : 0
  // 按文字行和角落装饰的实际位置避让，旋转水印和长页脚也能正确处理。
  const paperRect = paper.getBoundingClientRect()
  const logoNode = decorations.querySelector('img[data-card-bounds]')
  const markNode = decorations.querySelector('div[data-card-bounds]')
  const topItems = [
    appearance.logo?.position.startsWith('top-') ? logoNode : null,
    mark?.position.startsWith('top-') ? markNode : null,
  ].filter((node): node is Element => !!node)
  const bottomItems = [
    appearance.logo?.position.startsWith('bottom-') ? logoNode : null,
    mark?.position.startsWith('bottom-') ? markNode : null,
  ].filter((node): node is Element => !!node)
  const intersects = (a: DOMRect, b: DOMRect) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  if (pageNumber && bottomItems.some(node => intersects(pageNumber.getBoundingClientRect(), node.getBoundingClientRect()))) {
    pageNumber.style.bottom = `${Math.ceil(paperRect.bottom - Math.min(...bottomItems.map(node => node.getBoundingClientRect().top)) + 8)}px`
  }
  const avoidItems = (text: HTMLElement | null, edge: 'top' | 'bottom', items: Element[]) => {
    if (!text || !items.length) return
    const range = document.createRange()
    range.selectNodeContents(text)
    const lines = Array.from(range.getClientRects())
    if (!items.some(node => lines.some(line => intersects(line, node.getBoundingClientRect())))) return
    if (edge === 'top') {
      text.style.top = `${Math.ceil(Math.max(...items.map(node => node.getBoundingClientRect().bottom)) - paperRect.top + 8)}px`
    } else {
      text.style.bottom = `${Math.ceil(paperRect.bottom - Math.min(...items.map(node => node.getBoundingClientRect().top)) + 8)}px`
    }
  }
  avoidItems(headerText, 'top', topItems)
  avoidItems(footerText, 'bottom', [...bottomItems, ...(pageNumber ? [pageNumber] : [])])
  const topPadding = Math.max(DOC_PADDING, headerText ? Math.ceil(headerText.getBoundingClientRect().bottom - paperRect.top + 14) : 0, topLogo, markSize && mark?.position.startsWith('top-') ? Math.ceil(markHeight + 22) : 0)
  const bottomPadding = Math.max(DOC_PADDING, footerText ? Math.ceil(paperRect.bottom - footerText.getBoundingClientRect().top + 14) : 0, pageNumber ? Math.ceil(paperRect.bottom - pageNumber.getBoundingClientRect().top + 14) : 0, bottomLogo, markSize && mark?.position.startsWith('bottom-') ? Math.ceil(markHeight + 22) : 0)
  const contentHeight = A4_H - topPadding - bottomPadding
  if (contentHeight <= 0) throw new Error('页眉、页脚或标志过大，无法排版 A4 正文')

  // 页边距会压缩正文区；高图按可用高度等比缩小，代码块改按文本行分页。
  const mediaMaxHeight = Math.max(1, contentHeight - 32)
  for (const media of container.querySelectorAll<HTMLImageElement | SVGSVGElement>('img, svg')) {
    if (media.getBoundingClientRect().height <= mediaMaxHeight) continue
    media.style.setProperty('height', 'auto', 'important')
    media.style.setProperty('width', 'auto', 'important')
    media.style.setProperty('max-height', `${mediaMaxHeight}px`, 'important')
    media.style.setProperty('max-width', '100%', 'important')
    if (media instanceof HTMLImageElement) media.style.setProperty('object-fit', 'contain', 'important')
  }
  prepareA4CodeBlocks(container)
  const fullHeight = container.scrollHeight
  const intervals: { top: number; bottom: number }[] = []
  const tables = Array.from(container.querySelectorAll('table')).flatMap(table => {
    const head = table.querySelector('thead')
    if (!head) return []
    const tableRect = table.getBoundingClientRect()
    const scale = Number.parseFloat(getComputedStyle(table).zoom) || 1
    const headRect = head.getBoundingClientRect()
    const headerHeight = Math.ceil(headRect.height)
    const firstRow = head.querySelector('tr')
    const widths = firstRow ? Array.from(firstRow.children).map(cell => cell.getBoundingClientRect().width) : []
    for (const row of table.querySelectorAll('tbody tr')) {
      const rect = row.getBoundingClientRect()
      if (rect.height <= contentHeight - headerHeight - 1) {
        intervals.push({ top: rect.top - rootTop + 1, bottom: rect.bottom - rootTop - 1 })
      }
    }
    return [{
      top: headRect.bottom - rootTop, bottom: tableRect.bottom - rootTop,
      headerHeight, table, head, widths, width: tableRect.width,
      left: tableRect.left - rootRect.left, scale,
    }]
  })
  const atomic = 'img, thead, svg, [data-diagram-state="ready"]'
  for (const el of container.querySelectorAll(atomic)) {
    if (el.parentElement?.closest(atomic)) continue
    const rect = el.getBoundingClientRect()
    if (rect.height) intervals.push({ top: rect.top - rootTop, bottom: rect.bottom - rootTop })
  }
  // 标题与首行、表头与首条数据行尽量留在同页，避免页尾孤立。
  const addKeepTogether = (first: Element, last: Element) => {
    const a = first.getBoundingClientRect()
    const b = last.getBoundingClientRect()
    if (b.bottom - a.top <= contentHeight - 2) {
      intervals.push({ top: a.top - rootTop + 1, bottom: b.bottom - rootTop - 1 })
    }
  }
  for (const table of tables) {
    const firstRow = table.table.querySelector('tbody tr')
    if (firstRow) addKeepTogether(table.head, firstRow)
  }
  for (const heading of container.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const next = heading.nextElementSibling
    if (!next) continue
    if (/^H[1-6]$/.test(next.tagName)) {
      addKeepTogether(heading, next)
      continue
    }
    const table = next.matches('table') ? next : next.querySelector('table')
    const firstRow = table?.querySelector('tbody tr')
    if (firstRow) {
      addKeepTogether(heading, firstRow)
      continue
    }
    const textWalker = document.createTreeWalker(next, NodeFilter.SHOW_TEXT)
    let firstLine: DOMRect | undefined
    while (textWalker.nextNode() && !firstLine) {
      if (!textWalker.currentNode.textContent?.trim()) continue
      const range = document.createRange(); range.selectNodeContents(textWalker.currentNode)
      firstLine = Array.from(range.getClientRects()).find(rect => rect.height > 0)
    }
    const a = heading.getBoundingClientRect()
    const b = firstLine ?? next.getBoundingClientRect()
    if (b.bottom - a.top <= contentHeight - 2) {
      intervals.push({ top: a.top - rootTop + 1, bottom: b.bottom - rootTop - 1 })
    }
  }
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.textContent?.trim() || node.parentElement?.closest(`${atomic}, .katex-mathml`)) continue
    const range = document.createRange(); range.selectNodeContents(node)
    for (const rect of range.getClientRects()) if (rect.height) intervals.push({ top: rect.top - rootTop, bottom: rect.bottom - rootTop })
  }
  const pages = paginateA4Document(fullHeight, contentHeight, intervals, tables)
  wrapper.style.width = `${A4_W}px`
  const restore = inlineComputedColors(paper)
  const headerLayer = document.createElement('div')
  headerLayer.className = 'markdown-card-body'
  headerLayer.dataset.a4TableHeader = ''
  Object.assign(headerLayer.style, { position: 'absolute', top: `${topPadding}px`, pointerEvents: 'none', fontFamily: 'var(--body-font)' })
  paper.appendChild(headerLayer)

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'px',
    format: [A4_W, A4_H],
    // 无损压缩页面图像，避免长文 PDF 组装时超过浏览器字符串限制。
    compress: true,
    hotfixes: ['px_scaling'],
  })

  try { for (let i = 0; i < pages.length; i++) {
    const { top, bottom, header } = pages[i]!
    if (pageNumber) pageNumber.textContent = `${i + 1} / ${pages.length}`
    const headerHeight = header?.headerHeight ?? 0
    headerLayer.replaceChildren()
    if (header) {
      // 复用原表头样式和列宽，避免续页表头与数据列错位。
      const table = header.table.cloneNode(false) as HTMLTableElement
      table.style.width = `${header.width / header.scale}px`
      table.style.tableLayout = 'fixed'
      table.style.zoom = String(header.scale)
      const cols = document.createElement('colgroup')
      for (const width of header.widths) {
        const col = document.createElement('col')
        col.style.width = `${width / header.scale}px`
        cols.appendChild(col)
      }
      table.append(cols, header.head.cloneNode(true))
      headerLayer.style.left = `${header.left}px`
      headerLayer.appendChild(table)
    }
    viewport.style.top = `${topPadding + headerHeight}px`
    viewport.style.height = `${bottom - top}px`
    container.style.top = `-${top}px`
    const restorePage = pruneA4Offscreen(container, top, bottom - top)
    let image: HTMLCanvasElement
    try {
      image = await toCanvas(paper, { width: A4_W, height: A4_H, pixelRatio, includeQueryParams: true })
    } finally {
      restorePage()
    }
    const pageDataUrl = image.toDataURL('image/png')
    if (i > 0) pdf.addPage([A4_W, A4_H])
    pdf.addImage(pageDataUrl, 'PNG', 0, 0, A4_W, A4_H)
  } } finally { restore(); headerLayer.remove() }

  pdf.save(fileName)

  // ── cleanup ───────────────────────────────────────────────────────────────
  } finally {
    root.unmount()
    decorationRoot.unmount()
    wrapper.remove()
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}
