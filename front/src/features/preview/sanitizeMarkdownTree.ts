/** 清理 Markdown 生成的 HTML 树，保留常用排版并移除可执行内容。 */
type MarkdownNode = {
  type: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: MarkdownNode[]
}

const allowedTags = new Set([
  'a', 'blockquote', 'br', 'code', 'del', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'img', 'input', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 's', 'section', 'span',
  'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul',
])
const discardTags = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'textarea', 'select', 'button', 'video', 'audio', 'link', 'meta'])
const allowedClasses = new Set(['contains-task-list', 'task-list-item', 'footnotes', 'sr-only', 'data-footnote-backref'])

function safeAddress(value: unknown, image: boolean): string | undefined {
  // URL 中的控制字符可能改变浏览器对协议的解释。
  // eslint-disable-next-line no-control-regex
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) return undefined
  const url = value.trim()
  if (image && /^data:image\//i.test(url)) return url
  if (/^(?:https?:|\/|\.)/i.test(url)) return url
  if (!image && /^(?:mailto:|tel:|#)/i.test(url)) {
    if (url.startsWith('#') && url.length > 1 && !url.startsWith('#user-content-')) return `#user-content-${url.slice(1)}`
    return url
  }
  // 标准相对地址可以没有 ./ 前缀；拒绝其他协议和反斜杠。
  if (!/^[^/?#]*:/.test(url) && !url.includes('\\')) return url
  return undefined
}

function boundedInteger(value: unknown, max: number): number | undefined {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN
  return Number.isSafeInteger(number) && number > 0 && number <= max ? number : undefined
}

function cleanProperties(tag: string, input: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {}
  if (typeof input.title === 'string') output.title = input.title
  if (typeof input.id === 'string' && /^[\p{L}\p{N}_.:-]{1,200}$/u.test(input.id)) {
    output.id = input.id.startsWith('user-content-') ? input.id : `user-content-${input.id}`
  }
  if (typeof input.ariaLabel === 'string') output.ariaLabel = input.ariaLabel
  const described = Array.isArray(input.ariaDescribedBy) ? input.ariaDescribedBy : typeof input.ariaDescribedBy === 'string' ? input.ariaDescribedBy.split(/\s+/) : []
  const safeDescriptions = described.filter((id): id is string => typeof id === 'string' && /^[\p{L}\p{N}_.:-]{1,200}$/u.test(id))
    .map((id) => id.startsWith('user-content-') ? id : `user-content-${id}`)
  if (safeDescriptions.length) output.ariaDescribedBy = safeDescriptions
  if (input.dataFootnotes === true || input.dataFootnotes === '') output.dataFootnotes = input.dataFootnotes
  if (input.dataFootnoteRef === true || input.dataFootnoteRef === '') output.dataFootnoteRef = input.dataFootnoteRef
  if (input.dataFootnoteBackref === true || input.dataFootnoteBackref === '') output.dataFootnoteBackref = input.dataFootnoteBackref
  const classes = Array.isArray(input.className) ? input.className : typeof input.className === 'string' ? input.className.split(/\s+/) : []
  const kept = classes.filter((name): name is string => typeof name === 'string' && (allowedClasses.has(name) || (tag === 'code' && /^language-[\w-]+$/.test(name))))
  if (kept.length) output.className = kept
  if (tag === 'a') {
    const href = safeAddress(input.href, false)
    if (href) output.href = href
  }
  if (tag === 'img') {
    const src = safeAddress(input.src, true)
    if (src) output.src = src
    if (typeof input.alt === 'string') output.alt = input.alt
    const width = boundedInteger(input.width, 4096)
    const height = boundedInteger(input.height, 4096)
    if (width) output.width = width
    if (height) output.height = height
  }
  if (tag === 'ol' && typeof input.start === 'number' && Number.isSafeInteger(input.start)) output.start = input.start
  if (tag === 'td' || tag === 'th') {
    if (typeof input.align === 'string' && ['left', 'right', 'center'].includes(input.align)) output.align = input.align
    const colSpan = boundedInteger(input.colSpan, 100)
    const rowSpan = boundedInteger(input.rowSpan, 100)
    if (colSpan) output.colSpan = colSpan
    if (rowSpan) output.rowSpan = rowSpan
  }
  if (tag === 'input') {
    output.type = 'checkbox'
    if (typeof input.checked === 'boolean') output.checked = input.checked
    output.disabled = true
  }
  return output
}

export function sanitizeMarkdownTree(tree: MarkdownNode): void {
  function clean(node: MarkdownNode): MarkdownNode[] {
    if (node.type === 'text') return [node]
    if (node.type !== 'element' || !node.tagName) return []
    const tag = node.tagName.toLowerCase()
    if (discardTags.has(tag) || (tag === 'input' && node.properties?.type !== 'checkbox')) return []
    const children = (node.children ?? []).flatMap(clean)
    if (!allowedTags.has(tag)) return children
    node.tagName = tag
    node.properties = cleanProperties(tag, node.properties ?? {})
    node.children = children
    return [node]
  }
  tree.children = (tree.children ?? []).flatMap(clean)
}

export function rehypeSafeMarkdown() {
  return sanitizeMarkdownTree
}
