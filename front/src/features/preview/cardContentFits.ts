/** 检查真实卡片正文容器的布局尺寸和溢出情况。 */
export function cardContentFits(
  card: ParentNode,
  getStyle: (element: Element) => Pick<CSSStyleDeclaration, 'overflowX' | 'overflowY'> = (element) => getComputedStyle(element),
): boolean {
  const body = card.querySelector('.markdown-card-body')
  const area = body?.parentElement
  if (!area || area.clientWidth <= 0 || area.clientHeight <= 0) {
    throw new Error('卡片测量容器未完成布局')
  }
  if (area.scrollWidth > area.clientWidth + 1 || area.scrollHeight > area.clientHeight + 1) return false
  // 署名、Logo 和页码也必须完整位于卡片内，不能被静默裁切。
  const artwork = body.closest('.card-export-root')
  if (artwork) {
    const bounds = artwork.getBoundingClientRect()
    for (const element of artwork.querySelectorAll('[data-card-bounds]')) {
      const rect = element.getBoundingClientRect()
      if (rect.left < bounds.left - 1 || rect.top < bounds.top - 1 || rect.right > bounds.right + 1 || rect.bottom > bounds.bottom + 1) return false
    }
  }
  // 表格或代码块可能在内部滚动，外层尺寸正常时内容仍会被截断。
  for (const element of body.querySelectorAll<HTMLElement>('*')) {
    // KaTeX 的 MathML 层供读屏使用，视觉上刻意隐藏并缩小。
    if (element.closest?.('.katex-mathml')) continue
    const style = getStyle(element)
    if (element.clientWidth > 0 && style.overflowX !== 'visible' && element.scrollWidth > element.clientWidth + 1) return false
    if (element.clientHeight > 0 && style.overflowY !== 'visible' && element.scrollHeight > element.clientHeight + 1) return false
  }
  return true
}
