/** 将过宽的 GFM 表格拆成重复首列的多个表，仅用于预览和导出。 */
import { marked } from 'marked'

function cellsOf(line: string): string[] {
  let source = line.trim()
  if (source.startsWith('|')) source = source.slice(1)
  if (source.endsWith('|') && !source.endsWith('\\|')) source = source.slice(0, -1)
  const cells: string[] = []
  let start = 0
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '|') continue
    let escapes = 0
    for (let j = i - 1; j >= 0 && source[j] === '\\'; j--) escapes++
    if (escapes % 2) continue
    cells.push(source.slice(start, i).trim())
    start = i + 1
  }
  cells.push(source.slice(start).trim())
  return cells
}

export function splitWideTables(markdown: string, cardWidth: number): string {
  const maxColumns = Math.max(2, Math.min(6, Math.floor((cardWidth - 40) / 90)))
  return marked.lexer(markdown).map(token => {
    if (token.type === 'blockquote') {
      const lines = token.raw.split('\n')
      if (lines.some(line => line.trim() && !/^ {0,3}>/.test(line))) return token.raw
      const inner = lines.map(line => line.replace(/^ {0,3}> ?/, '')).join('\n')
      const transformed = splitWideTables(inner, cardWidth)
      if (transformed === inner) return token.raw
      return transformed.split('\n').map(line => line ? `> ${line}` : '>').join('\n')
    }
    if (token.type === 'list') {
      let output = token.raw
      for (const item of [...token.items].reverse()) {
        const lines: string[] = item.raw.split('\n')
        const prefix = lines[0]?.match(/^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+/)?.[0]
        if (!prefix || lines.slice(1).some(line => line.trim() && !line.startsWith(' '.repeat(prefix.length)))) continue
        const inner = [lines[0]!.slice(prefix.length), ...lines.slice(1).map(line => line.trim() ? line.slice(prefix.length) : '')].join('\n')
        const transformed = splitWideTables(inner, cardWidth)
        if (transformed === inner) continue
        const rebuilt = transformed.split('\n').map((line, index) => index === 0 ? prefix + line : line ? ' '.repeat(prefix.length) + line : '').join('\n')
        const index = output.lastIndexOf(item.raw)
        if (index >= 0) output = output.slice(0, index) + rebuilt + output.slice(index + item.raw.length)
      }
      return output
    }
    if (token.type !== 'table' || token.header.length <= maxColumns) return token.raw
    const lines = token.raw.split('\n')
    const sourceRows = lines.slice(0, token.rows.length + 2).map(cellsOf)
    if (sourceRows.length !== token.rows.length + 2 || sourceRows[0]?.length !== token.header.length || sourceRows[1]?.length !== token.header.length) return token.raw
    // GFM 允许数据行缺少单元格，也会忽略超出表头的单元格。
    for (const row of sourceRows.slice(2)) {
      row.length = Math.min(row.length, token.header.length)
      while (row.length < token.header.length) row.push('')
    }
    const tables: string[] = []
    for (let start = 1; start < token.header.length; start += maxColumns - 1) {
      const indexes = [0, ...Array.from({ length: Math.min(maxColumns - 1, token.header.length - start) }, (_, index) => start + index)]
      tables.push(sourceRows.map(row => `| ${indexes.map(index => row[index]).join(' | ')} |`).join('\n'))
    }
    return tables.join('\n\n') + (token.raw.match(/\n*$/)?.[0] ?? '')
  }).join('')
}
