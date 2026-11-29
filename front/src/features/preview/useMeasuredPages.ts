/** 异步执行实际卡片测量，避免旧任务覆盖新内容。 */
import { useEffect, useState, type ComponentProps } from 'react'
import { marked } from 'marked'
import { CardFrame } from './CardFrame'
import { createCardMeasurer } from './measureCard'
import { paginateDocument, type DocumentPage } from './paginateDocument'
import type { SourceToken } from './markdownBlocks'

type CardProps = Omit<ComponentProps<typeof CardFrame>, 'content'>
type Result = { key: string; pages: DocumentPage[]; error: string | null }

export function useMeasuredPages(enabled: boolean, source: string, card: CardProps, key: string, splitHeadings: boolean, manualBreaks: boolean) {
  const [result, setResult] = useState<Result | null>(null)
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    // 防抖避免连续输入时重复挂载测量卡片。
    const timer = window.setTimeout(() => {
      void (async () => {
        let measurer: ReturnType<typeof createCardMeasurer> | undefined
        try {
          measurer = createCardMeasurer(card, controller.signal)
          const pages = await paginateDocument(
            source,
            (text) => marked.lexer(text) as unknown as SourceToken[],
            (text) => measurer!.fits(text),
            controller.signal,
            splitHeadings,
            manualBreaks,
          )
          if (!controller.signal.aborted) setResult({ key, pages, error: null })
        } catch (error) {
          if (!controller.signal.aborted) {
            setResult({ key, pages: [], error: error instanceof Error ? error.message : '自动分页失败' })
          }
        } finally {
          measurer?.dispose()
        }
      })()
    }, 180)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [enabled, source, card, key, splitHeadings, manualBreaks])
  const current = enabled && result?.key === key ? result : null
  // 新测量进行时保留上一次预览，避免卡片和滚动位置突然消失。
  const pending = enabled && !current
  return { pages: current?.pages ?? (pending ? result?.pages : undefined) ?? [], error: current?.error ?? null, pending }
}
