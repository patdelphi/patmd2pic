import { ensureFullHeightFits } from './fullHeightCapture'
import { jsPDF } from 'jspdf'
import { inlineComputedColors } from './inlineComputedStyles'
import { toBlob, toPng } from 'html-to-image'
import { replacePageBreaks } from '@/features/preview/splitMarkdown'
import { normalizeTableLineBreaks } from '@/features/preview/normalizeTableLineBreaks'
import { splitWideTables } from '@/features/preview/splitWideTables'
import { prepareExportAssets } from './prepareExportAssets'
import { captureCardPages } from './captureCardPages'
import { validateCaptureSize } from './validateCaptureSize'
import { findPageCuts } from './a4PageCuts'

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
): Promise<void> {
  const A4_W = 794
  const A4_H = 1123
  const DOC_PADDING = 56

  // Replace card split markers with visual dividers for document layout
  const normalized = normalizeTableLineBreaks(markdown)
  const docMarkdown = replacePageBreaks(splitWideTableWidth ? splitWideTables(normalized, splitWideTableWidth) : normalized, manualBreaks)

  // ── render container ─────────────────────────────────────────────────────
  // Wrap the capture container in a zero-size fixed wrapper so the user never
  // sees it, but the browser still fully lays out and paints the content —
  // which is required for html-to-image to produce a non-blank image.
  const wrapper = document.createElement('div')
  Object.assign(wrapper.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '0px',
    height: '0px',
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: '0',
  })

  const container = document.createElement('div')
  container.className = themeClassName
  Object.assign(container.style, {
    width: `${A4_W}px`,
    position: 'relative',
    background: themeVariables['--card-bg'] ?? '#ffffff',
    boxSizing: 'border-box',
    padding: `${DOC_PADDING}px`,
  })

  // Apply theme CSS variables
  for (const [key, val] of Object.entries(themeVariables)) {
    container.style.setProperty(key, val)
  }

  // Apply user overrides
  if (overrides.fgColor)      container.style.setProperty('--card-fg', overrides.fgColor)
  if (overrides.headingColor) container.style.setProperty('--heading-color', overrides.headingColor)
  if (overrides.accentColor)  container.style.setProperty('--accent', overrides.accentColor)
  if (overrides.fontFamily) {
    container.style.setProperty('--body-font', overrides.fontFamily)
    container.style.setProperty('--heading-font', overrides.fontFamily)
  }
  container.style.setProperty('--font-scale', String(overrides.fontScale ?? 1))

  wrapper.appendChild(container)
  document.body.appendChild(wrapper)

  // ── render markdown via React ─────────────────────────────────────────────
  const [{ createRoot }, { flushSync }, React, { MarkdownCardBody }] = await Promise.all([
    import('react-dom/client'),
    import('react-dom'),
    import('react'),
    import('@/features/preview/MarkdownCardBody'),
  ])

  const root = createRoot(container)
  try {
  // flushSync forces synchronous React render before reading layout
  flushSync(() => {
    root.render(React.createElement(MarkdownCardBody, { content: docMarkdown }))
  })
  await prepareExportAssets(container)

  const fullHeight = container.scrollHeight
  if (fullHeight === 0) {
    throw new Error('文档渲染失败，内容高度为 0')
  }
  validateCaptureSize(A4_W, fullHeight, pixelRatio)
  // 表头和富内容保持整体；表格正文逐行测量，允许长数据行跨页。
  const rootTop = container.getBoundingClientRect().top
  const intervals: { top: number; bottom: number }[] = []
  const atomic = 'img, pre, thead, svg, [data-diagram-state]'
  for (const el of container.querySelectorAll(atomic)) {
    if (el.parentElement?.closest(atomic)) continue
    const rect = el.getBoundingClientRect()
    if (rect.height) intervals.push({ top: rect.top - rootTop, bottom: rect.bottom - rootTop })
  }
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.textContent?.trim() || node.parentElement?.closest(`${atomic}, .katex-mathml`)) continue
    const range = document.createRange(); range.selectNodeContents(node)
    for (const rect of range.getClientRects()) if (rect.height) intervals.push({ top: rect.top - rootTop, bottom: rect.bottom - rootTop })
  }
  const cuts = findPageCuts(fullHeight, A4_H, intervals)

  // ── capture full document as one image ───────────────────────────────────
  // Briefly expand the wrapper so html-to-image can paint the full element.
  wrapper.style.width = `${A4_W}px`
  wrapper.style.height = `${fullHeight}px`

  const restore = inlineComputedColors(container)
  let fullDataUrl: string
  try {
    fullDataUrl = await toPng(container, {
      pixelRatio,
      includeQueryParams: true,
    })
  } finally {
    restore()
    wrapper.style.width = '0px'
    wrapper.style.height = '0px'
  }

  // ── slice into A4 pages using canvas ─────────────────────────────────────
  const img = new Image()
  img.src = fullDataUrl
  await img.decode()

  const pages = cuts.length - 1
  const physW = A4_W * pixelRatio
  const physPageH = A4_H * pixelRatio

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'px',
    format: [A4_W, A4_H],
    hotfixes: ['px_scaling'],
  })

  for (let i = 0; i < pages; i++) {
    const canvas = document.createElement('canvas')
    canvas.width = physW
    canvas.height = physPageH
    const ctx = canvas.getContext('2d')!
    // 使用本段末行填充剩余页空白，再按安全边界绘制内容。
    const top = Math.round(cuts[i]! * pixelRatio)
    const bottom = Math.min(img.naturalHeight, Math.round(cuts[i + 1]! * pixelRatio))
    const sliceHeight = bottom - top
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, physW, physPageH)
    ctx.drawImage(img, 0, Math.max(0, bottom - 1), img.naturalWidth, 1, 0, 0, physW, physPageH)
    ctx.drawImage(img, 0, top, img.naturalWidth, sliceHeight, 0, 0, physW, sliceHeight)
    const pageDataUrl = canvas.toDataURL('image/png')

    if (i > 0) pdf.addPage([A4_W, A4_H])
    pdf.addImage(pageDataUrl, 'PNG', 0, 0, A4_W, A4_H)
  }

  pdf.save(fileName)

  // ── cleanup ───────────────────────────────────────────────────────────────
  } finally {
    root.unmount()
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
