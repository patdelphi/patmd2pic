/** 在屏幕外使用实际卡片组件测量分页候选内容。 */
import { type ComponentProps } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { CardFrame } from './CardFrame'
import { cardContentFits } from './cardContentFits'
import { waitForRenderAssets } from './waitForRenderAssets'

type CardProps = ComponentProps<typeof CardFrame>

export function createCardMeasurer(props: Omit<CardProps, 'content'>, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const host = document.createElement('div')
  // 保留布局与绘制，不能使用 display:none 或 visibility:hidden。
  Object.assign(host.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    // 裁切测量宿主，防止高卡片扩大网页滚动范围。
    width: '0',
    height: '0',
    overflow: 'hidden',
    pointerEvents: 'none',
  })
  host.setAttribute('aria-hidden', 'true')
  if (document.querySelector('.dark')) host.classList.add('dark')
  document.body.appendChild(host)
  const root = createRoot(host)
  let disposed = false

  return {
    async fits(content: string): Promise<boolean> {
      signal?.throwIfAborted()
      if (disposed) throw new Error('卡片测量器已关闭')
      flushSync(() => root.render(<CardFrame {...props} content={content} previewZoom={1} />))
      await waitForRenderAssets(host, document.fonts.ready, signal)
      signal?.throwIfAborted()
      return cardContentFits(host)
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      root.unmount()
      host.remove()
    },
  }
}
