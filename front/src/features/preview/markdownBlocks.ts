/** 将 Markdown 解析器的源文块转换为分页输入，不改变原始内容。 */
import { splitPlainText } from './splitPlainText.ts'

type InlineToken = { type: string; raw: string; text?: string }
export type SourceToken = { type: string; raw: string; depth?: number; tokens?: InlineToken[]; items?: { raw: string }[]; ordered?: boolean; start?: number }
export type MarkdownBlock = { raw: string; headingDepth?: number; splittable: boolean; kind?: 'code' | 'list' | 'inline'; items?: string[]; inlineTokens?: InlineToken[]; orderedStart?: number }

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
    const inlineItems = inline?.map((item) => item.raw)
    const isInline = token.type === 'paragraph' && !token.raw.includes('$') && Boolean(inline && inline.length > 1 &&
      inlineItems?.join('') === token.raw && inline.every((item) => ['text', 'strong', 'em', 'codespan', 'link', 'del'].includes(item.type)))
    const items = token.type === 'list' ? token.items?.map((item) => item.raw) : undefined
    const isList = Boolean(items && items.length > 1 && items.join('') === token.raw &&
      (!token.ordered || (typeof token.start === 'number' && /^ {0,3}\d{1,9}[.)]\s/.test(items[0]!))))
    return {
      raw: token.raw,
      ...(token.type === 'heading' ? { headingDepth: token.depth } : {}),
      splittable: Boolean(plain || isCode || isList || isInline),
      ...(isCode ? { kind: 'code' as const } : {}),
      ...(isList ? { kind: 'list' as const, items, ...(token.ordered ? { orderedStart: token.start } : {}) } : {}),
      ...(isInline ? { kind: 'inline' as const, items: inlineItems, inlineTokens: inline } : {}),
    }
  })
}

export function splitMarkdownBlock(block: MarkdownBlock): [MarkdownBlock, MarkdownBlock] | null {
  if (!block.splittable) return null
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
      { raw: left.join(''), kind: 'list', items: left, splittable: left.length > 1, orderedStart: block.orderedStart },
      { raw: right.join(''), kind: 'list', items: right, splittable: right.length > 1, orderedStart: nextStart },
    ]
  }
  const parts = block.kind === 'code' ? splitFencedCode(block.raw) : splitPlainText(block.raw)
  if (!parts) return null
  // 续页独立解析，行首数字或缩进可能被当作列表或代码块。
  if (!block.kind && /^(?:[ \t]*\n)*[ ]{0,3}\d{1,9}[.)][ \t]|^(?:[ \t]*\n)*(?: {4}|\t)/.test(parts[1])) return null
  return parts.map((raw) => ({ raw, splittable: true, ...(block.kind ? { kind: block.kind } : {}) })) as [MarkdownBlock, MarkdownBlock]
}
