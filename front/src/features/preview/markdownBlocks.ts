/** 将 Markdown 解析器的源文块转换为分页输入，不改变原始内容。 */
import { splitPlainText } from './splitPlainText.ts'
import { marked } from 'marked'

type InlineToken = { type: string; raw: string; text?: string }
export type SourceToken = { type: string; raw: string; depth?: number; tokens?: InlineToken[]; items?: { raw: string }[]; ordered?: boolean; start?: number; rows?: unknown[] }
export type MarkdownBlock = { raw: string; headingDepth?: number; splittable: boolean; kind?: 'code' | 'list' | 'inline' | 'table' | 'wrapped'; items?: string[]; inlineTokens?: InlineToken[]; orderedStart?: number; tableHeader?: string; breakBefore?: boolean; rowContinuation?: boolean; listContinuation?: boolean; listIdentity?: object; highlightIdentity?: object; highlightContinuation?: boolean; wrappedIdentity?: object; wrappedContinuation?: boolean }

/** 同一表格的相邻续段合并到一张卡片，避免重复表头成为数据行。 */
export function mergeMarkdownContinuation(previous: MarkdownBlock, next: MarkdownBlock): MarkdownBlock | null {
  if (next.wrappedContinuation && previous.wrappedIdentity && previous.wrappedIdentity === next.wrappedIdentity) {
    const left = wrappedParts(previous.raw), right = wrappedParts(next.raw)
    if (left && right && left.open === right.open && left.close === right.close && !left.tail) return { ...previous, raw: `${left.open}${left.text}${right.text}${right.close}${right.tail}` }
  }
  if (next.highlightContinuation && previous.highlightIdentity && previous.highlightIdentity === next.highlightIdentity && previous.raw.endsWith('==') && next.raw.startsWith('==')) {
    return { ...previous, raw: previous.raw.slice(0, -2) + next.raw.slice(2) }
  }
  if (previous.kind === 'list' && next.kind === 'list' && next.listContinuation && previous.listIdentity && previous.listIdentity === next.listIdentity && previous.items?.length === 1 && next.items?.length === 1) {
    const pattern = /^( {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+)([^\n]*)(\n*)$/
    const left = previous.items[0]!.match(pattern); const right = next.items[0]!.match(pattern)
    if (!left || !right || left[1] !== right[1]) return null
    const raw = `${left[1]}${left[2]}${right[2]}${right[3]}`
    return { ...previous, raw, items: [raw], splittable: true }
  }
  if (previous.kind !== 'table' || next.kind !== 'table' || !next.breakBefore || next.rowContinuation || !previous.tableHeader || previous.tableHeader !== next.tableHeader || !previous.items || !next.items) return null
  const items = [...previous.items, ...next.items]
  const suffix = next.raw.match(/\n*$/)?.[0] ?? ''
  return { raw: `${previous.tableHeader}\n${items.join('\n')}${suffix}`, kind: 'table', tableHeader: previous.tableHeader, items, splittable: true, breakBefore: previous.breakBefore, rowContinuation: previous.rowContinuation }
}

/** 只拆分可验证的完整粗体和简单链接，复杂嵌套留给溢出保护处理。 */
function wrappedParts(raw: string): { open: string; close: string; text: string; tail: string } | null {
  const link = raw.match(/^\[([^\s\\`*_[\]<>!$|&=]+)\]\((https?:\/\/[^\s()]+)\)(\n*)$/)
  if (link) return { open: '[', close: `](${link[2]})`, text: link[1]!, tail: link[3]! }
  const match = raw.match(/^(==\*\*|\*\*|__)([^\s\\`*_[\]<>!$|&=]+)(\*\*==|\*\*|__)(\n*)$/)
  if (!match) return null
  const open = match[1]!, close = match[3]!
  if ((open === '==**' && close !== '**==') || (open !== '==**' && open !== close)) return null
  return { open, close, text: match[2]!, tail: match[4]! }
}

/** 仅处理解析器确认的普通 GFM 表格，按原文行保留转义和对齐标记。 */
function tableParts(token: SourceToken): { header: string; rows: string[] } | null {
  if (token.type !== 'table' || !Array.isArray(token.rows) || token.rows.length < 1) return null
  const lines = token.raw.split('\n')
  const header = lines.slice(0, 2).join('\n')
  const rows = lines.slice(2, 2 + token.rows.length)
  const tail = lines.slice(2 + token.rows.length)
  if (rows.length !== token.rows.length || tail.some(line => line.trim())) return null
  return { header, rows }
}

/** 只在解析器识别的纯文本中拆分超高表格行，其他行内语法原样保留。 */
function splitTableRow(header: string, row: string): [string, string] | null {
  let source = row.trim()
  if (source.startsWith('|')) source = source.slice(1)
  if (source.endsWith('|') && !source.endsWith('\\|')) source = source.slice(0, -1)
  const cells: string[] = []
  let start = 0
  for (let i = 0; i < source.length; i++) {
    if (source[i] !== '|') continue
    let slashes = 0
    for (let j = i - 1; j >= 0 && source[j] === '\\'; j--) slashes++
    if (slashes % 2) continue
    cells.push(source.slice(start, i).trim()); start = i + 1
  }
  cells.push(source.slice(start).trim())
  const token = marked.lexer(`${header}\n${row}`)[0]
  if (token?.type !== 'table' || token.rows.length !== 1 || token.rows[0]!.length !== cells.length) return null
  let best: { cell: number; from: number; left: string; right: string } | null = null
  let longest = 0
  for (let cellIndex = 0; cellIndex < cells.length; cellIndex++) {
    const cell = cells[cellIndex]!
    // marked 的表格单元格会去掉竖线转义；建立偏移映射保留原始 Markdown。
    let normalized = ''
    const positions: number[] = []
    for (let index = 0; index < cell.length; index++) {
      if (cell[index] === '\\' && cell[index + 1] === '|') index++
      positions.push(index); normalized += cell[index]
    }
    let cursor = 0
    for (const item of token.rows[0]![cellIndex]!.tokens) {
      const tokenStart = normalized.indexOf(item.raw, cursor)
      if (tokenStart < 0) break
      cursor = tokenStart + item.raw.length
      const from = positions[tokenStart]!
      if (item.type !== 'text' || item.raw !== item.text || item.raw.length < 16 || item.raw.includes('==') || /[\\`*_[\]<>!$|&]/.test(item.raw)) continue
      const parts = splitPlainText(item.raw)
      if (!parts) continue
      let position = parts[0].length
      while (position < item.raw.length - 1 && (/\s/.test(item.raw[position - 1]!) || /\s/.test(item.raw[position]!))) position++
      if (position >= item.raw.length - 1 || item.raw.length <= longest) continue
      longest = item.raw.length
      best = { cell: cellIndex, from, left: item.raw.slice(0, position), right: item.raw.slice(position) }
    }
  }
  if (!best) return null
  const chosen = cells[best.cell]!
  // 后续列随续页移动，保持从左到右、从上到下的阅读顺序。
  const left = cells.map((cell, index) => index <= best!.cell ? cell : '')
  const right = cells.map((cell, index) => index > best!.cell ? cell : '')
  left[best.cell] = chosen.slice(0, best.from) + best.left
  right[best.cell] = best.right + chosen.slice(best.from + best.left.length + best.right.length)
  const render = (values: string[]) => `| ${values.join(' | ')} |`
  return [render(left), render(right)]
}

/** 拆分单段列表项的纯文本，保留列表标记和完整行内格式。 */
function splitListItem(raw: string): [string, string] | null {
  const match = raw.match(/^( {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+)([^\n]*)(\n*)$/)
  if (!match || /^\[[ xX]\][ \t]/.test(match[2]!)) return null
  const content = match[2]!
  let cursor = 0
  let best: { from: number; left: string; right: string } | null = null
  let longest = 0
  for (const token of marked.Lexer.lexInline(content)) {
    const from = content.indexOf(token.raw, cursor)
    if (from < 0) return null
    cursor = from + token.raw.length
    if (token.type !== 'text' || token.raw !== token.text || token.raw.length < 16 || token.raw.includes('==') || /[\\`*_[\]<>!$|&]/.test(token.raw)) continue
    const parts = splitPlainText(token.raw)
    if (!parts || token.raw.length <= longest) continue
    let position = parts[0].length
    while (position < token.raw.length - 1 && (/\s/.test(token.raw[position - 1]!) || /\s/.test(token.raw[position]!))) position++
    if (position >= token.raw.length - 1) continue
    longest = token.raw.length
    best = { from, left: token.raw.slice(0, position), right: token.raw.slice(position) }
  }
  if (!best) return null
  return [
    `${match[1]}${content.slice(0, best.from)}${best.left}\n`,
    `${match[1]}${best.right}${content.slice(best.from + best.left.length + best.right.length)}${match[3]}`,
  ]
}

function splitFencedCode(raw: string): [string, string] | null {
  const lines = raw.split('\n')
  const opener = lines[0]?.match(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/)
  if (!opener || /^\s*(mermaid|echarts)(?:\s|$)/i.test(opener[2]!)) return null
  let closing = lines.length - 1
  while (closing > 0 && !lines[closing]!.trim()) closing--
  const marker = opener[1]!
  const closePattern = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`)
  if (!closePattern.test(lines[closing]!)) return null
  const content = lines.slice(1, closing)
  if (content.length < 2) return null
  const middle = Math.floor(content.length / 2)
  const prefix = `${lines[0]}\n`
  const suffix = lines.slice(closing).join('\n')
  return [
    `${prefix}${content.slice(0, middle).join('\n')}\n${lines[closing]}\n`,
    `${prefix}${content.slice(middle).join('\n')}\n${suffix}`,
  ]
}

export function blocksFromTokens(tokens: readonly SourceToken[]): MarkdownBlock[] {
  return tokens.map((token) => {
    const inline = token.tokens
    // 只拆分没有行内标记的段落，避免把链接、转义和代码拆成不同的语法。
    const plain = token.type === 'paragraph' && inline?.length === 1 &&
      inline[0]?.type === 'text' && inline[0].raw === inline[0].text &&
      (token.raw === inline[0].raw || token.raw.trim() === inline[0].raw) && !/[&$\\`*_[\]<>!#>|~-]/.test(token.raw)
    const isCode = token.type === 'code' && splitFencedCode(token.raw) !== null
    const table = tableParts(token)
    const inlineItems = inline?.map((item) => item.raw)
    const wrapped = token.type === 'paragraph' && wrappedParts(token.raw)
    const isInline = token.type === 'paragraph' && !token.raw.includes('$') && !token.raw.includes('==') && Boolean(inline && inline.length > 1 &&
      inlineItems?.join('') === token.raw && inline.every((item) => ['text', 'strong', 'em', 'codespan', 'link', 'del'].includes(item.type)))
    const items = token.type === 'list' ? token.items?.map((item) => item.raw) : undefined
    const isList = Boolean(items && items.length > 0 && items.join('') === token.raw &&
      (!token.ordered || (typeof token.start === 'number' && /^ {0,3}\d{1,9}[.)]\s/.test(items[0]!))))
    return {
      raw: token.raw,
      ...(token.type === 'heading' ? { headingDepth: token.depth } : {}),
      splittable: Boolean(plain || isCode || isList || isInline || table || (wrapped && wrapped.text.length >= 16)),
      ...(wrapped && wrapped.text.length >= 16 ? { kind: 'wrapped' as const } : {}),
      ...(isCode ? { kind: 'code' as const } : {}),
      ...(isList ? { kind: 'list' as const, items, ...(token.ordered ? { orderedStart: token.start } : {}) } : {}),
      ...(isInline ? { kind: 'inline' as const, items: inlineItems, inlineTokens: inline } : {}),
      ...(table ? { kind: 'table' as const, items: table.rows, tableHeader: table.header } : {}),
    }
  })
}

export function splitMarkdownBlock(block: MarkdownBlock): [MarkdownBlock, MarkdownBlock] | null {
  if (!block.splittable) return null
  if (block.kind === 'wrapped') {
    const wrapped = wrappedParts(block.raw)
    const parts = wrapped && splitPlainText(wrapped.text)
    if (!wrapped || !parts) return null
    const wrappedIdentity = block.wrappedIdentity ?? {}
    return [
      { raw: `${wrapped.open}${parts[0]}${wrapped.close}`, kind: 'wrapped', splittable: true, wrappedIdentity, breakBefore: block.breakBefore, wrappedContinuation: block.wrappedContinuation },
      { raw: `${wrapped.open}${parts[1]}${wrapped.close}${wrapped.tail}`, kind: 'wrapped', splittable: true, wrappedIdentity, breakBefore: true, wrappedContinuation: true },
    ]
  }
  if (block.kind === 'table' && block.tableHeader && block.items && block.items.length === 1) {
    const rows = splitTableRow(block.tableHeader, block.items[0]!)
    if (!rows) return null
    return rows.map((row, index) => ({ raw: `${block.tableHeader}\n${row}\n`, kind: 'table' as const, tableHeader: block.tableHeader, items: [row], splittable: true, breakBefore: index > 0 || block.breakBefore, rowContinuation: index > 0 || block.rowContinuation })) as [MarkdownBlock, MarkdownBlock]
  }
  if (block.kind === 'table' && block.tableHeader && block.items && block.items.length > 1) {
    const middle = Math.floor(block.items.length / 2)
    const left = block.items.slice(0, middle)
    const right = block.items.slice(middle)
    const suffix = block.raw.match(/\n*$/)?.[0] ?? ''
    return [
      { raw: `${block.tableHeader}\n${left.join('\n')}\n`, kind: 'table', tableHeader: block.tableHeader, items: left, splittable: true, breakBefore: block.breakBefore, rowContinuation: block.rowContinuation },
      { raw: `${block.tableHeader}\n${right.join('\n')}${suffix}`, kind: 'table', tableHeader: block.tableHeader, items: right, splittable: true, breakBefore: true },
    ]
  }
  if (block.kind === 'inline' && block.items && block.inlineTokens && block.items.length > 1) {
    const middle = Math.floor(block.items.length / 2)
    const left = block.items.slice(0, middle)
    const right = block.items.slice(middle)
    const tail = right.join('')
    // 防止续页开头被独立解析成列表、标题或缩进代码。
    if (/^(?:[ \t]*\n)*(?: {4}|\t| {0,3}(?:\d{1,9}[.)][ \t]|[#>][ \t]|[-+*][ \t]))/.test(tail)) return null
    // 重新判断两个片段，让纯文本子片段继续按字符拆分。
    return [
      blocksFromTokens([{ type: 'paragraph', raw: left.join(''), tokens: block.inlineTokens.slice(0, middle) }])[0]!,
      blocksFromTokens([{ type: 'paragraph', raw: tail, tokens: block.inlineTokens.slice(middle) }])[0]!,
    ]
  }
  if (block.kind === 'list' && block.items?.length === 1) {
    const parts = splitListItem(block.items[0]!)
    if (!parts) return null
    const listIdentity = block.listIdentity ?? {}
    return parts.map((raw, index) => ({ raw, kind: 'list' as const, items: [raw], splittable: true, orderedStart: block.orderedStart, breakBefore: index > 0 || block.breakBefore, listContinuation: index > 0 || block.listContinuation, listIdentity })) as [MarkdownBlock, MarkdownBlock]
  }
  if (block.kind === 'list' && block.items && block.items.length > 1) {
    const middle = Math.floor(block.items.length / 2)
    const left = block.items.slice(0, middle)
    const right = block.items.slice(middle)
    const nextStart = block.orderedStart === undefined ? undefined : block.orderedStart + middle
    if (nextStart !== undefined) {
      if (nextStart > 999999999 || !/^ {0,3}\d{1,9}[.)]\s/.test(right[0]!)) return null
      right[0] = right[0]!.replace(/^( {0,3})\d{1,9}([.)])/, (_match, indent: string, mark: string) => `${indent}${nextStart}${mark}`)
    }
    return [
      { raw: left.join(''), kind: 'list', items: left, splittable: true, orderedStart: block.orderedStart, breakBefore: block.breakBefore },
      { raw: right.join(''), kind: 'list', items: right, splittable: true, orderedStart: nextStart },
    ]
  }
  let parts = block.kind === 'code' ? splitFencedCode(block.raw) : splitPlainText(block.raw)
  if (!parts) return null
  let highlightSplit = false
  if (!block.kind && block.raw.includes('==')) {
    // 分页后分别补齐高亮定界符，避免续页丢失高亮。
    const markers = [...block.raw.matchAll(/(?<![\\=])==(?!=)/g)].map(match => match.index!)
    if (markers.length % 2 || markers.some(index => parts![0].length === index + 1)) return null
    if (markers.filter(index => index < parts![0].length).length % 2) {
      parts = [`${parts[0]}==`, `==${parts[1]}`]
      highlightSplit = true
    }
  }
  // 续页独立解析，行首数字或缩进可能被当作列表或代码块。
  if (!block.kind && /^(?:[ \t]*\n)*[ ]{0,3}\d{1,9}[.)][ \t]|^(?:[ \t]*\n)*(?: {4}|\t)/.test(parts[1])) return null
  const highlightIdentity = highlightSplit ? block.highlightIdentity ?? {} : block.highlightIdentity
  return parts.map((raw, index) => ({ raw, splittable: true, ...(block.kind ? { kind: block.kind } : {}), ...(highlightIdentity ? { highlightIdentity } : {}), ...(index === 0 ? { breakBefore: block.breakBefore, highlightContinuation: block.highlightContinuation } : highlightSplit ? { breakBefore: true, highlightContinuation: true } : {}) })) as [MarkdownBlock, MarkdownBlock]
}
