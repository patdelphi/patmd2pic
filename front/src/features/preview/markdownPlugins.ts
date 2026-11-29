/** 在过滤不可信 HTML 后渲染公式，预览、测量与导出共用。 */
import rehypeRaw from 'rehype-raw'
import rehypeKatex from 'rehype-katex'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { rehypeSafeMarkdown } from './sanitizeMarkdownTree.ts'
import { remarkHighlight } from './remarkHighlight.ts'

type Node = { type: string; value?: string; children?: Node[] }

/** 将明显的两个美元金额恢复为普通文本，保留其他行内公式。 */
function remarkCurrencyText() {
  return (tree: Node) => {
    const visit = (node: Node) => {
      const children = node.children ?? []
      for (let index = 0; index < children.length; index++) {
        const current = children[index]!
        const next = children[index + 1]
        if (current.type === 'inlineMath' && /^\d+(?:[.,]\d+)*\s*(?:和|与|及|、|and|to)\s*$/i.test(current.value ?? '') && next?.type === 'text' && /^\d/.test(next.value ?? '')) {
          children[index] = { type: 'text', value: `$${current.value}$` }
        } else visit(current)
      }
    }
    visit(tree)
  }
}

export const markdownRemarkPlugins = [remarkGfm, remarkBreaks, remarkMath, remarkCurrencyText, remarkHighlight]
export const markdownRehypePlugins = [rehypeRaw, rehypeSafeMarkdown, rehypeKatex]
