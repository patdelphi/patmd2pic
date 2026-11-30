/** 从 Markdown 块级语法提取标题及其在编辑器中的位置。 */
import { marked } from 'marked'

export function documentOutline(source: string): { title: string; level: number; from: number }[] {
  const normalized = source.replace(/\r\n?/g, '\n')
  let offset = 0
  const result: { title: string; level: number; from: number }[] = []
  for (const token of marked.lexer(normalized)) {
    if (token.type === 'heading') result.push({ title: token.text, level: token.depth, from: offset })
    offset += token.raw.length
  }
  return result
}
