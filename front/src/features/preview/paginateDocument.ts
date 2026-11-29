/** 协调手动分页、Markdown 内容块和异步卡片测量。 */
import { splitMarkdown } from './splitMarkdown.ts'
import { blocksFromTokens, mergeMarkdownContinuation, splitMarkdownBlock, type SourceToken } from './markdownBlocks.ts'
import { paginateBlocks } from './paginateBlocks.ts'

export type DocumentPage = { content: string; oversize: boolean }

export async function paginateDocument(
  source: string,
  lex: (source: string) => readonly SourceToken[],
  fits: (content: string) => Promise<boolean>,
  signal?: AbortSignal,
  splitHeadings = false,
  manualBreaks = true,
): Promise<DocumentPage[]> {
  signal?.throwIfAborted()
  const result: DocumentPage[] = []
  // 引用定义不显示，把它们附到每页以便跨页链接仍能解析。
  const definitions = lex(source.replace(/\r\n?/g, '\n')).filter(token => token.type === 'def').map(token => token.raw.trim()).join('\n')
  const withDefinitions = (content: string) => definitions && content.trim() ? `${content.trimEnd()}\n\n${definitions}\n` : content
  const sections = manualBreaks ? splitMarkdown(source) : [source.replace(/\r\n?/g, '\n')]
  for (const section of sections) {
    signal?.throwIfAborted()
    const tokens = lex(section)
    let blocks = blocksFromTokens(tokens)
    // 避免解析器跳过内容时生成缺字的卡片。
    if (blocks.map((block) => block.raw).join('') !== section) {
      throw new Error('Markdown 解析结果未保留完整正文')
    }
    blocks = blocks.filter((_block, index) => tokens[index]?.type !== 'def')
    const groups: (typeof blocks)[] = [[]]
    for (const block of blocks) {
      const current = groups[groups.length - 1]!
      if (splitHeadings && block.headingDepth === 2 && current.some((item) => item.raw.trim())) groups.push([])
      groups[groups.length - 1]!.push(block)
    }
    for (const group of groups) {
      const pages = await paginateBlocks(
        group,
        (items) => fits(withDefinitions(items.map((item) => item.raw).join(''))),
        signal,
        async (item) => splitMarkdownBlock(item),
        (item) => item.breakBefore === true,
        mergeMarkdownContinuation,
      )
      result.push(...pages.map((page) => ({
        content: withDefinitions(page.blocks.map((block) => block.raw).join('')),
        oversize: page.oversize,
      })))
    }
  }
  return result
}
