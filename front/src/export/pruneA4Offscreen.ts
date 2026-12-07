// A4 逐页截图时暂时简化页外内容，并保证文档布局可恢复。
export function pruneA4Offscreen(root: HTMLElement, top: number, height: number): () => void {
  const body = root.querySelector<HTMLElement>('.markdown-card-body')
  if (!body) return () => {}

  const rootTop = root.getBoundingClientRect().top
  const blocks = Array.from(body.children).filter((node): node is HTMLElement => node instanceof HTMLElement)
  const measured = blocks.map(node => ({ node, rect: node.getBoundingClientRect() }))
  const replacements: { original: HTMLElement; placeholder: HTMLElement }[] = []
  const buffer = 64

  const restore = () => {
    for (const { original, placeholder } of replacements) placeholder.replaceWith(original)
  }

  try {
    for (const { node, rect } of measured) {
      const blockTop = rect.top - rootTop
      const blockBottom = rect.bottom - rootTop
      if (blockBottom >= top - buffer && blockTop <= top + height + buffer) continue

      // 保留标签、样式和外边距，避免页外元素的移除改变相邻内容位置。
      const placeholder = node.cloneNode(false) as HTMLElement
      placeholder.style.setProperty('box-sizing', 'border-box', 'important')
      placeholder.style.setProperty('height', `${rect.height}px`, 'important')
      placeholder.style.setProperty('min-height', `${rect.height}px`, 'important')
      placeholder.style.setProperty('max-height', `${rect.height}px`, 'important')
      placeholder.style.setProperty('visibility', 'hidden', 'important')
      node.replaceWith(placeholder)
      replacements.push({ original: node, placeholder })
    }

    // 特殊 CSS 或外边距折叠可能改变布局，此时保留完整文档截图。
    const current = Array.from(body.children).filter((node): node is HTMLElement => node instanceof HTMLElement)
    const changed = current.length !== measured.length || current.some((node, index) => {
      const before = measured[index]!.rect
      const after = node.getBoundingClientRect()
      return Math.abs(before.top - after.top) > 0.25 || Math.abs(before.height - after.height) > 0.25 ||
        Math.abs(before.left - after.left) > 0.25 || Math.abs(before.width - after.width) > 0.25
    })
    if (changed) {
      restore()
      return () => {}
    }
    return restore
  } catch (error) {
    restore()
    throw error
  }
}
