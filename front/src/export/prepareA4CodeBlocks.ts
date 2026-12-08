/** 在 A4 导出中让代码块在正文宽度内换行，并移除内部滚动条。 */
export function prepareA4CodeBlocks(root: ParentNode): void {
  for (const pre of root.querySelectorAll<HTMLElement>('pre')) {
    const code = pre.querySelectorAll<HTMLElement>('code')
    for (const element of [pre, ...code]) {
      element.style.setProperty('white-space', 'pre-wrap', 'important')
      element.style.setProperty('overflow-wrap', 'anywhere', 'important')
      element.style.setProperty('word-break', 'break-word', 'important')
      element.style.setProperty('overflow-x', 'visible', 'important')
      element.style.setProperty('overflow-y', 'visible', 'important')
      element.style.setProperty('max-width', '100%', 'important')
    }
    for (const element of code) element.style.setProperty('display', 'block', 'important')
  }
}
