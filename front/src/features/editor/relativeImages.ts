/** 定位 Markdown 中可安全替换的相对图片，不修改代码围栏。 */
import { marked } from 'marked'

type Token = { type: string; raw: string; href?: string; tokens?: Token[]; items?: Token[] }
export type ImageSpan = { start: number; end: number; path: string; raw: string }

export function findLocalImageSpans(source: string): ImageSpan[] {
  return findImageSpans(source, href => !/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(href))
}

/** 提取 Markdown 行内图片的原文位置；不会读取代码块。 */
export function findImageSpans(source: string, matches: (href: string) => boolean): ImageSpan[] {
  const result: ImageSpan[] = []
  // marked 将 CRLF 规范化为 LF；保留位置映射以免替换错位。
  let normalized = ''
  const positions: number[] = []
  for (let index = 0; index < source.length; index++) {
    positions.push(index)
    if (source[index] === '\r') {
      normalized += '\n'
      if (source[index + 1] === '\n') index++
    } else normalized += source[index]
  }
  positions.push(source.length)
  function visit(tokens: Token[], parent: string, offset: number) {
    let cursor = 0
    for (const token of tokens) {
      const start = parent.indexOf(token.raw, cursor)
      if (start < 0) continue
      cursor = start + token.raw.length
      if (token.type === 'image' && token.href && matches(token.href)) {
        const originalStart = positions[offset + start]!
        const originalEnd = positions[offset + cursor]!
        result.push({ start: originalStart, end: originalEnd, path: token.href, raw: source.slice(originalStart, originalEnd) })
      } else if (!['code', 'codespan'].includes(token.type)) {
        if (Array.isArray(token.tokens)) visit(token.tokens, token.raw, offset + start)
        if (Array.isArray(token.items)) visit(token.items, token.raw, offset + start)
      }
    }
  }
  visit(marked.lexer(normalized) as Token[], normalized, 0)
  return result
}

export function matchDirectoryImage<T extends { webkitRelativePath: string }>(path: string, files: T[]): T | null {
  let decoded: string
  try { decoded = decodeURIComponent(path) } catch { return null }
  const segments = decoded.replaceAll('\\', '/').replace(/^\.\//, '').split('/')
  if (!segments.length || segments.some(part => !part || part === '.' || part === '..')) return null
  const wanted = segments.join('/')
  const matches = files.filter(file => file.webkitRelativePath.split('/').slice(1).join('/') === wanted)
  return matches.length === 1 ? matches[0]! : null
}
