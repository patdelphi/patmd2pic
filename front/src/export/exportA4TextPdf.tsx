// 使用浏览器打印生成保留文字对象的 A4 PDF。
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { CSSProperties, ReactNode } from 'react'
import { MarkdownCardBody } from '@/features/preview/MarkdownCardBody'
import { CardLogo, type LogoConfig } from '@/features/preview/CardLogo'
import { CardWatermark, type WatermarkConfig } from '@/features/preview/CardWatermark'
import type { LightOverlayPreset } from '@/themes/lightOverlays'
import { replacePageBreaks } from '@/features/preview/splitMarkdown'
import { normalizeTableLineBreaks } from '@/features/preview/normalizeTableLineBreaks'
import { splitWideTables } from '@/features/preview/splitWideTables'
import { waitForRenderAssets } from '@/features/preview/waitForRenderAssets'
import { prepareA4CodeBlocks } from './prepareA4CodeBlocks'

type TextPdfOverrides = {
  fgColor?: string | null
  headingColor?: string | null
  accentColor?: string | null
  fontFamily?: string | null
  fontScale?: number
}

type TextPdfAppearance = {
  backgroundStyle?: CSSProperties
  overlay?: LightOverlayPreset
  headerText?: string
  footerText?: string
  showPageNumbers?: boolean
  pageNumberColor?: string | null
  logo?: LogoConfig
  watermark?: WatermarkConfig
  manualBreaks?: boolean
  splitWideTableWidth?: number
  title?: string
}

const CJK_FONT_STACK = '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif'
const CJK_TEXT_RUN = /[\u2e80-\ua4cf\u3040-\u30ff\u3100-\u312f\u3130-\u318f\u31a0-\u31bf\u31c0-\u31ef\u3200-\u33ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef\u{20000}-\u{2fa1f}]+/gu

// 页边盒子的内容是 CSS 字符串，用户输入不能改变打印样式。
function cssText(value: string): string {
  const clean = Array.from(value).filter(char => char.charCodeAt(0) >= 32 || char === '\n' || char === '\r').join('')
  return '"' + clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r\n?|\n/g, '\\a ') + '"'
}

// 只替换等宽字体不覆盖的中日韩字符，避免中文字体接管整段拉丁文字。
function applyCjkFontFallback(root: HTMLElement): void {
  const filter = root.ownerDocument.defaultView?.NodeFilter.SHOW_TEXT ?? 4
  const walker = root.ownerDocument.createTreeWalker(root, filter)
  const nodes: Text[] = []
  let current = walker.nextNode()
  while (current) {
    if (current.nodeType === 3 && CJK_TEXT_RUN.test(current.nodeValue ?? '')) nodes.push(current as Text)
    CJK_TEXT_RUN.lastIndex = 0
    current = walker.nextNode()
  }
  for (const node of nodes) {
    const text = node.nodeValue ?? ''
    const fragment = root.ownerDocument.createDocumentFragment()
    let start = 0
    CJK_TEXT_RUN.lastIndex = 0
    for (const match of text.matchAll(CJK_TEXT_RUN)) {
      const index = match.index ?? 0
      if (index > start) fragment.appendChild(root.ownerDocument.createTextNode(text.slice(start, index)))
      const span = root.ownerDocument.createElement('span')
      span.dataset.a4CjkFallback = ''
      span.style.fontFamily = CJK_FONT_STACK
      span.textContent = match[0]
      fragment.appendChild(span)
      start = index + match[0].length
    }
    if (start < text.length) fragment.appendChild(root.ownerDocument.createTextNode(text.slice(start)))
    node.parentNode?.replaceChild(fragment, node)
  }
}

export async function prepareA4TextDocument(
  markdown: string,
  themeVariables: Record<string, string>,
  overrides: TextPdfOverrides,
  themeClassName = '',
  appearance: TextPdfAppearance = {},
): Promise<{ iframe: HTMLIFrameElement; dispose: () => void }> {
  if (!markdown.trim()) throw new Error('没有可导出的内容')
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.tabIndex = -1
  Object.assign(iframe.style, { position: 'fixed', left: '-10000px', top: '0', width: '794px', height: '1123px', border: '0' })
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument
  if (!doc || !iframe.contentWindow) {
    iframe.remove()
    throw new Error('无法创建打印页面')
  }
  doc.title = appearance.title || 'A4 文档'
  const base = doc.createElement('base')
  base.href = document.baseURI
  doc.head.appendChild(base)
  const cssLinks: HTMLLinkElement[] = []
  for (const source of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
    const clone = source.cloneNode(true) as HTMLStyleElement | HTMLLinkElement
    if (clone instanceof HTMLLinkElement) {
      clone.href = (source as HTMLLinkElement).href
      cssLinks.push(clone)
    }
    doc.head.appendChild(clone)
  }
  // 页边文字较长时按实际换行高度扩展边距，并为页码保留独立宽度。
  const requestedFont = overrides.fontFamily || themeVariables['--body-font'] || 'sans-serif'
  const usesGenericMono = /\bmonospace\b/i.test(requestedFont)
  const hasCjkFont = /Microsoft YaHei|PingFang SC|Noto Sans CJK|Source Han Sans/i.test(requestedFont)
  const needsCjkFallback = usesGenericMono && !hasCjkFont
  // 浏览器的通用等宽族可能映射到未嵌入 PDF 的基础字体；显式使用本机等宽字体。
  const printFont = usesGenericMono ? `"Consolas", ${requestedFont}` : requestedFont
  const marginFont = needsCjkFallback ? `${printFont}, ${CJK_FONT_STACK}` : printFont
  doc.documentElement.style.setProperty('--a4-margin-font', marginFont)
  const measureMarginText = (text: string | undefined, width: number) => {
    if (!text) return 0
    const probe = doc.createElement('div')
    probe.textContent = text
    Object.assign(probe.style, { position: 'fixed', left: '-10000px', top: '0', width: `${width}px`, fontFamily: printFont, fontSize: '10px', lineHeight: '14px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' })
    doc.body.appendChild(probe)
    const height = Math.ceil(probe.getBoundingClientRect().height)
    probe.remove()
    return height
  }
  const footerWidth = appearance.showPageNumbers ? 602 : 682
  const topMargin = Math.max(56, measureMarginText(appearance.headerText, 682) + 28)
  const bottomMargin = Math.max(56, measureMarginText(appearance.footerText, footerWidth) + 28)
  if (topMargin + bottomMargin > 1000) {
    iframe.remove()
    throw new Error('页眉或页脚过长，请缩短后再导出')
  }
  const background = doc.createElement('div')
  if (appearance.backgroundStyle && Object.keys(appearance.backgroundStyle).length) Object.assign(background.style, appearance.backgroundStyle)
  else background.style.background = themeVariables['--card-bg'] || '#fff'
  // Chromium 的 @page 不绘制背景图片；底色覆盖全页，纹理在正文区逐页重复。
  const pageBackground = doc.createElement('div')
  pageBackground.style.backgroundColor = background.style.backgroundColor || themeVariables['--card-bg'] || '#fff'
  const pageStyle = doc.createElement('style')
  const pageNumber = appearance.showPageNumbers ? 'counter(page) " / " counter(pages)' : 'none'
  const muted = themeVariables['--card-muted']
  const marginColor = muted && CSS.supports('color', muted) ? muted : '#666'
  const pageNumberColor = appearance.pageNumberColor && CSS.supports('color', appearance.pageNumberColor) ? appearance.pageNumberColor : marginColor
  pageStyle.textContent = `
    @page {
      size: A4;
      ${pageBackground.style.cssText}
      margin: ${topMargin}px 56px ${bottomMargin}px;
      @top-left { content: ${appearance.headerText ? cssText(appearance.headerText) : 'none'}; font-family: var(--a4-margin-font); font-size: 10px; line-height: 14px; color: ${marginColor}; white-space: pre-wrap; overflow-wrap: anywhere; width: 682px; }
      @bottom-left { content: ${appearance.footerText ? cssText(appearance.footerText) : 'none'}; font-family: var(--a4-margin-font); font-size: 10px; line-height: 14px; color: ${marginColor}; white-space: pre-wrap; overflow-wrap: anywhere; width: ${footerWidth}px; }
      @bottom-right { content: ${pageNumber}; font-family: var(--a4-margin-font); font-size: 10px; line-height: 14px; color: ${pageNumberColor}; width: 70px; text-align: right; white-space: nowrap; }
    }
    html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; margin: 0; padding: 0; color-scheme: light; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    /* 主题顶栏占用独立空间，避免压住首页标题。 */
    body.xhs-pro-card .a4-text-content, body.card-blue-modern .a4-text-content { padding-top: 14px; }
    .a4-text-content { width: 100%; overflow: visible; }
    .a4-text-content h1, .a4-text-content h2, .a4-text-content h3, .a4-text-content h4 { break-after: avoid; }
    .a4-text-content p { orphans: 2; widows: 2; }
    .a4-text-content thead { display: table-header-group; }
    .a4-text-content tr, .a4-text-content img, .a4-text-content svg { break-inside: avoid; }
    .a4-text-content img { max-width: 100%; max-height: none; height: auto; object-fit: contain; }
    .a4-text-content pre, .a4-text-content pre code { white-space: pre-wrap !important; overflow-wrap: anywhere !important; word-break: break-word !important; overflow: visible !important; max-width: 100% !important; }
    .a4-text-content .markdown-table-wide { container-type: normal; }
    .a4-text-content .markdown-table-wide table { width: 100%; table-layout: fixed; zoom: 1; }
    .a4-text-content [data-diagram-kind] { overflow: visible; }
  `
  if (overrides.headingColor) pageStyle.textContent += '\n.a4-text-content h1, .a4-text-content h2, .a4-text-content h3, .a4-text-content h4, .a4-text-content h5, .a4-text-content h6 { color: var(--heading-color) !important; }'
  doc.head.appendChild(pageStyle)
  doc.body.className = themeClassName
  for (const [key, value] of Object.entries(themeVariables)) doc.body.style.setProperty(key, value)
  if (overrides.fgColor) doc.body.style.setProperty('--card-fg', overrides.fgColor)
  if (overrides.headingColor) doc.body.style.setProperty('--heading-color', overrides.headingColor)
  if (overrides.accentColor) doc.body.style.setProperty('--accent', overrides.accentColor)
  if (overrides.fontFamily) {
    doc.body.style.setProperty('--body-font', printFont)
    doc.body.style.setProperty('--heading-font', printFont)
  } else if (needsCjkFallback) {
    doc.body.style.setProperty('--body-font', printFont)
  }
  doc.body.style.setProperty('--font-scale', String(overrides.fontScale ?? 1))
  doc.body.style.color = overrides.fgColor || themeVariables['--card-fg'] || ''
  doc.body.style.background = 'transparent'
  if (background.style.backgroundImage && background.style.backgroundImage !== 'none') {
    const layer = doc.createElement('div')
    layer.style.cssText = background.style.cssText
    Object.assign(layer.style, { position: 'fixed', inset: '0', zIndex: '-1' })
    doc.body.appendChild(layer)
  }
  const content = doc.createElement('main')
  content.className = 'a4-text-content'
  doc.body.appendChild(content)
  const root = createRoot(content)
  const decorationRoots = [root]
  const decorationHosts: HTMLDivElement[] = []
  let disposed = false
  const mountDecoration = (name: 'overlay' | 'watermark' | 'logo', zIndex: number, children: ReactNode) => {
    const host = doc.createElement('div')
    host.setAttribute(`data-a4-${name}`, '')
    Object.assign(host.style, { position: 'fixed', inset: '0', zIndex: String(zIndex), pointerEvents: 'none', fontFamily: printFont })
    doc.body.appendChild(host)
    decorationHosts.push(host)
    const decorationRoot = createRoot(host)
    decorationRoots.push(decorationRoot)
    flushSync(() => decorationRoot.render(children))
    if (needsCjkFallback) applyCjkFontFallback(host)
  }
  const dispose = () => {
    if (disposed) return
    disposed = true
    for (const decorationRoot of decorationRoots.reverse()) decorationRoot.unmount()
    for (const host of decorationHosts) host.remove()
    iframe.remove()
  }
  try {
    const overlay = appearance.overlay
    if (overlay && overlay.id !== 'none' && (overlay.overlayClassName || overlay.overlayStyle)) {
      mountDecoration('overlay', 10, <div
        aria-hidden
        className={overlay.overlayClassName}
        style={{ ...overlay.overlayStyle, position: 'absolute', inset: 0, pointerEvents: 'none' }}
      />)
    }
    if (appearance.watermark?.enabled && appearance.watermark.text.trim()) {
      mountDecoration('watermark', 10, <CardWatermark
        config={appearance.watermark}
        fallbackColor={overrides.accentColor || themeVariables['--accent'] || '#888'}
      />)
    }
    if (appearance.logo?.dataUrl) {
      mountDecoration('logo', 20, <CardLogo config={appearance.logo} />)
    }
    const normalized = normalizeTableLineBreaks(markdown)
    const wide = appearance.splitWideTableWidth ? splitWideTables(normalized, appearance.splitWideTableWidth) : normalized
    const prepared = replacePageBreaks(wide, appearance.manualBreaks ?? true)
    flushSync(() => root.render(<MarkdownCardBody content={prepared} />))
    prepareA4CodeBlocks(content)
    if (needsCjkFallback) applyCjkFontFallback(content)
    // 链接样式加载完成后再测量和打印，避免打印时字体或主题丢失。
    await Promise.all(cssLinks.map(link => link.sheet ? Promise.resolve() : new Promise<void>((resolve, reject) => {
      link.addEventListener('load', () => resolve(), { once: true })
      link.addEventListener('error', () => reject(new Error('打印样式加载失败')), { once: true })
      setTimeout(() => reject(new Error('等待打印样式超时')), 15000)
    })))
    await waitForRenderAssets(doc.body, doc.fonts.ready)
    return { iframe, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}

export async function printMarkdownA4TextPdf(
  markdown: string,
  themeVariables: Record<string, string>,
  overrides: TextPdfOverrides,
  themeClassName = '',
  appearance: TextPdfAppearance = {},
): Promise<void> {
  const prepared = await prepareA4TextDocument(markdown, themeVariables, overrides, themeClassName, appearance)
  const target = prepared.iframe.contentWindow
  if (!target) {
    prepared.dispose()
    throw new Error('无法打开打印页面')
  }
  try {
    target.addEventListener('afterprint', prepared.dispose, { once: true })
    target.focus()
    target.print()
  } catch (error) {
    prepared.dispose()
    throw error
  }
}
