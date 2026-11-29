/**
 * 按独立的 === 行拆分卡片，保留代码围栏内的正文。
 */
function classifyLines(source: string): { line: string; isBreak: boolean }[] {
  let fence: { marker: string; length: number } | null = null
  return source.split(/\r\n?|\n/).map((line) => {
    const match = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (match) {
      const marker = match[1]![0]!
      const length = match[1]!.length
      if (!fence && !(marker === '`' && match[2]!.includes('`'))) {
        fence = { marker, length }
      } else if (fence && marker === fence.marker && length >= fence.length && !match[2]!.trim()) {
        fence = null
      }
    }
    return { line, isBreak: !fence && /^===\s*$/.test(line) }
  })
}

export function splitMarkdown(source: string): string[] {
  const chunks: string[][] = []
  let current: string[] = []
  for (const { line, isBreak } of classifyLines(source)) {
    if (isBreak) {
      const joined = current.join('\n').trim()
      if (joined) chunks.push(joined.split('\n'))
      current = []
    } else {
      current.push(line)
    }
  }
  const last = current.join('\n').trim()
  if (last) chunks.push(last.split('\n'))

  return chunks.map((c) => c.join('\n').trim()).filter(Boolean)
}

/** 为 A4 文档保留代码内容，并将分页符显示为分隔线。 */
export function replacePageBreaks(source: string, enabled = true): string {
  if (!enabled) return source
  return classifyLines(source).map(({ line, isBreak }) => isBreak ? '\n---\n' : line).join('\n')
}
