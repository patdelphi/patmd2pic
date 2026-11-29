/** 将未转义的 ==文字== 转成 mark，保留内部行内格式。 */
type Node = { type: string; value?: string; children?: Node[]; data?: { hName: string }; position?: { start: { offset?: number }; end: { offset?: number } } }
type Part = { node?: Node; marker?: boolean }
const inlineParents = new Set(['paragraph', 'heading', 'tableCell', 'strong', 'emphasis', 'delete', 'link'])

export function remarkHighlight() {
  return (tree: Node, file: { value?: unknown }) => {
    const source = typeof file.value === 'string' ? file.value : ''
    const visit = (node: Node) => {
      for (const child of node.children ?? []) visit(child)
      if (!inlineParents.has(node.type) || !node.children) return
      const parts: Part[] = []
      for (const child of node.children) {
        if (child.type !== 'text' || !child.value) { parts.push({ node: child }); continue }
        const matches = [...child.value.matchAll(/(?<![=])==(?!=)/g)]
        if (!matches.length) { parts.push({ node: child }); continue }
        const start = child.position?.start.offset, end = child.position?.end.offset
        const raw = start === undefined || end === undefined ? child.value : source.slice(start, end)
        const rawMatches = [...raw.matchAll(/(?<![=])==(?!=)/g)]
        if (rawMatches.length !== matches.length) { parts.push({ node: child }); continue }
        let cursor = 0
        matches.forEach((match, index) => {
          const at = match.index
          if (at > cursor) parts.push({ node: { type: 'text', value: child.value!.slice(cursor, at) } })
          let slashes = 0
          for (let i = rawMatches[index]!.index - 1; i >= 0 && raw[i] === '\\'; i--) slashes++
          parts.push(slashes % 2 ? { node: { type: 'text', value: '==' } } : { marker: true })
          cursor = at + 2
        })
        if (cursor < child.value.length) parts.push({ node: { type: 'text', value: child.value.slice(cursor) } })
      }
      const starts = (part: Part | undefined) => Boolean(part?.node && (part.node.type !== 'text' || /^\S/.test(part.node.value ?? '')))
      const ends = (part: Part | undefined) => Boolean(part?.node && (part.node.type !== 'text' || /\S$/.test(part.node.value ?? '')))
      const output: Node[] = []
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i]!
        if (part.marker && starts(parts[i + 1])) {
          let end = i + 2
          while (end < parts.length && (!parts[end]!.marker || !ends(parts[end - 1]))) end++
          if (end < parts.length) {
            const children = parts.slice(i + 1, end).map(item => item.node ?? { type: 'text', value: '==' })
            output.push({ type: 'highlight', data: { hName: 'mark' }, children })
            i = end
            continue
          }
        }
        output.push(part.node ?? { type: 'text', value: '==' })
      }
      node.children = output
    }
    visit(tree)
  }
}
