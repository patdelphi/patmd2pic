/** 将用户输入的页码解析为按原文顺序排列的零基索引。 */
export function parseExportRange(input: string, total: number): number[] {
  if (!Number.isSafeInteger(total) || total < 1) throw new Error('没有可导出的卡片')
  if (!input.trim()) return Array.from({ length: total }, (_, index) => index)
  const pages = new Set<number>()
  for (const part of input.split(',')) {
    const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part)
    if (!match) throw new Error('页码格式错误，请输入例如 1,3-5')
    const first = Number(match[1]); const last = match[2] ? Number(match[2]) : first
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last > total || first > last) throw new Error('页码超出范围')
    for (let page = first; page <= last; page++) pages.add(page - 1)
  }
  return [...pages].sort((a, b) => a - b)
}
