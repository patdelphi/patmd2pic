/** 在不切断内容行或不可拆分元素的位置计算 A4 页面边界。 */
export function findPageCuts(height: number, pageHeight: number, intervals: readonly { top: number; bottom: number }[]): number[] {
  const cuts = [0]
  while (height - cuts[cuts.length - 1]! > pageHeight) {
    const start = cuts[cuts.length - 1]!
    let end = start + pageHeight
    for (;;) {
      const crossing = intervals.filter(item => item.top < end && item.bottom > end)
      if (!crossing.length) break
      const next = Math.min(...crossing.map(item => Math.floor(item.top)))
      if (next <= start) throw new Error('内容块超过 A4 页面高度，请拆分内容后重试')
      end = next
    }
    cuts.push(end)
  }
  cuts.push(height)
  return cuts
}
