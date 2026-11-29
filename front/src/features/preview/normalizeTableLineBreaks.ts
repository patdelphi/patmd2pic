/** 兼容表格单元格中由 br 标签分隔的多行内容，不修改编辑器原文。 */
export function normalizeTableLineBreaks(source: string): string {
  const lines = source.split('\n')
  let fence: { marker: string; length: number } | null = null
  let table = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (marker) {
      if (!fence && !(marker[1]![0] === '`' && marker[2]!.includes('`'))) fence = { marker: marker[1]![0]!, length: marker[1]!.length }
      else if (fence && marker[1]![0] === fence.marker && marker[1]!.length >= fence.length && !marker[2]!.trim()) fence = null
      table = false
      continue
    }
    if (fence) continue
    if (/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line) && i > 0 && lines[i - 1]!.includes('|')) { table = true; continue }
    if (!table) continue
    if (!line.includes('|') && !/<br\s*\/?>\s*$/i.test(line)) { table = false; continue }
    let row = line
    let next = i + 1
    // 仅在未结束的表格行以 br 结尾、后续仍以 br 开始时合并。
    while (/<br\s*\/?>\s*$/i.test(row)) {
      let end = next
      while (end < lines.length && !lines[end]!.trim()) end++
      if (end === next || !/^\s*<br\s*\/?>/i.test(lines[end] ?? '')) break
      row = row.replace(/\r$/, '') + lines[end]!.trimStart()
      next = end + 1
    }
    if (next > i + 1 && row.includes('|')) lines.splice(i, next - i, row)
    // 单价中的美元符号容易与后续金额配对成数学公式；保留行内代码原样。
    lines[i] = lines[i]!.split(/(`+[^`]*`+)/).map((part, index) => {
      if (index % 2) return part
      const formulas: string[] = []
      let marker = '\uE000'
      while (part.includes(marker)) marker += '\uE000'
      const protectedText = part.replace(/(?<!\\)\$(?!\/)[^$\r\n|]+\$/g, (match, offset: number) => {
        // 明显跨越两个金额的片段不是公式；完整公式保持原样。
        if (/^\$\d/.test(match) && (/[\u4e00-\u9fff、]|\*\*/.test(match) || /^\d/.test(part.slice(offset + match.length)))) return match
        return `${marker}${formulas.push(match) - 1}${marker}`
      })
      return protectedText.replace(/(?<!\\)\$(?=\/[A-Za-z]|\d+(?:[.,]\d+)*(?:\s*[-–]\s*\d+)?\/[A-Za-z])/g, '\\$')
        .replace(new RegExp(`${marker}(\\d+)${marker}`, 'g'), (_match, number: string) => formulas[Number(number)]!)
    }).join('')
  }
  return lines.join('\n')
}
