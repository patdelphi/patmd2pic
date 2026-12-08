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
      // 普通内容尽量整块移到下一页；高于单页容量的块必须允许跨页，避免整份导出失败。
      const safeCuts = crossing
        .filter(item => item.bottom - item.top <= capacity)
        .map(item => Math.floor(item.top))
        .filter(cut => cut > top)
      if (!safeCuts.length) break
      const next = Math.min(...safeCuts)
      bottom = next
    }
    pages.push({ top, bottom, header })
    top = bottom
  }
  return pages
}
