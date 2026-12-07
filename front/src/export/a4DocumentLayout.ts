// 计算 A4 正文分页，并为跨页表格的续页表头预留空间。
export type A4TableHeader = { top: number; bottom: number; headerHeight: number }
export type A4Interval = { top: number; bottom: number }
export type A4DocumentPage<T extends A4TableHeader> = { top: number; bottom: number; header?: T }

export function paginateA4Document<T extends A4TableHeader>(
  height: number,
  contentHeight: number,
  intervals: readonly A4Interval[],
  tables: readonly T[],
): A4DocumentPage<T>[] {
  const pages: A4DocumentPage<T>[] = []
  let top = 0
  while (top < height) {
    const header = tables.find(table => top > 0 && table.top <= top && table.bottom > top)
    const capacity = contentHeight - (header?.headerHeight ?? 0)
    if (capacity <= 0) throw new Error('表头超过 A4 页面可用高度')
    let bottom = Math.min(height, top + capacity)
    while (bottom < height) {
      const crossing = intervals.filter(item => item.top < bottom && item.bottom > bottom)
      if (!crossing.length) break
      const next = Math.min(...crossing.map(item => Math.floor(item.top)))
      if (next <= top) throw new Error('内容块超过 A4 页面可用高度，请拆分内容后重试')
      bottom = next
    }
    pages.push({ top, bottom, header })
    top = bottom
  }
  return pages
}
