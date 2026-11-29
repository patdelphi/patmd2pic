/** 在图形簇边界拆分纯文本，调用方须先确认内容不含 Markdown 行内结构。 */
export function splitPlainText(text: string): [string, string] | null {
  // 缺少 Segmenter 时保留原块，避免把组合字符或 emoji 拆坏。
  if (typeof Intl.Segmenter !== 'function') return null
  const parts = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text))
  if (parts.length < 2) return null
  const position = parts[Math.floor(parts.length / 2)]!.index
  return [text.slice(0, position), text.slice(position)]
}
