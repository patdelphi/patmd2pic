import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { FileText } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useEditor, useEditorViewBridge } from '@/state/EditorContext'
import { getBackgroundPreset } from '@/themes/backgroundPresets'
import { getCardTheme } from '@/themes/cardThemes'
import { getLightOverlay } from '@/themes/lightOverlays'
import { CardFrame } from '@/features/preview/CardFrame'
import { replacePageBreaks, splitMarkdown } from '@/features/preview/splitMarkdown'
import { useMeasuredPages } from '@/features/preview/useMeasuredPages'
import { findCardOverride } from '@/features/preview/cardOverrides'
import { CardStyleControls } from '@/features/preview/CardStyleControls'
import { normalizeTableLineBreaks } from '@/features/preview/normalizeTableLineBreaks'
import { sameMarkdownContent } from '@/features/preview/sameMarkdownContent'
import { splitWideTables } from '@/features/preview/splitWideTables'

export function CardPreview({
  cardRefs,
  autoPagination,
  splitHeadings,
  onPaginationStatus,
}: {
  cardRefs: MutableRefObject<(HTMLDivElement | null)[]>
  autoPagination: boolean
  splitHeadings: boolean
  onPaginationStatus: (status: { pending: boolean; count: number; error: boolean; oversize: boolean }) => void
}) {
  const { state, dispatch } = useEditor()
  const { view } = useEditorViewBridge()
  const {
    markdown,
    cardThemeId,
    backgroundId,
    overlayId,
    splitMode,
    splitWideTables: shouldSplitWideTables,
    fullHeight,
    cardWidth,
    cardHeight,
    fontScale,
    hideOverflow,
    previewZoom,
    showPageNumbers,
    activeCardIndex,
    fgColor,
    headingColor,
    accentColor,
    pageNumberColor,
    fontFamily,
    headerText,
    footerText,
    watermark,
    logo,
  } = state

  // 编辑器正文采用防抖更新；导出前检查预览是否仍落后。
  const isPreviewStale = useCallback(() => Boolean(view && !sameMarkdownContent(view.state.doc.toString(), markdown)), [view, markdown])

  const renderMarkdown = useMemo(() => {
    const normalized = normalizeTableLineBreaks(markdown)
    return shouldSplitWideTables ? splitWideTables(normalized, cardWidth) : normalized
  }, [markdown, shouldSplitWideTables, cardWidth])
  const manualSegments = useMemo(() => {
    if (fullHeight) return [replacePageBreaks(renderMarkdown, splitMode)]
    if (!splitMode) return [renderMarkdown]
    const parts = splitMarkdown(renderMarkdown)
    return parts.length ? parts : [renderMarkdown]
  }, [renderMarkdown, splitMode, fullHeight])

  const theme = getCardTheme(cardThemeId)
  const bg = getBackgroundPreset(backgroundId)
  const overlay = getLightOverlay(overlayId)
  const measureProps = useMemo(() => ({
    // 背景和光影只影响装饰，不改变正文尺寸，无需重新分页。
    theme, overlay: getLightOverlay('none'), fgColor, headingColor, accentColor,
    pageNumberColor, fontFamily, headerText, footerText, watermark, logo, width: cardWidth, height: cardHeight,
    fontScale, hideOverflow: false, previewZoom: 1, showPageNumbers, pageIndex: 0, pageTotal: 1,
  }), [theme, fgColor, headingColor, accentColor, pageNumberColor, fontFamily, headerText, footerText,
    watermark, logo, cardWidth, cardHeight, fontScale, showPageNumbers])
  const measureKey = JSON.stringify([markdown, cardThemeId, fgColor,
    headingColor, accentColor, pageNumberColor, fontFamily, headerText, footerText, watermark, logo, cardWidth,
    cardHeight, fontScale, showPageNumbers, splitHeadings, splitMode, shouldSplitWideTables])
  const paginate = autoPagination && !fullHeight
  const measured = useMeasuredPages(paginate, renderMarkdown, measureProps, measureKey, splitHeadings, splitMode)
  const segments = paginate ? measured.pages.map((page) => page.content) : manualSegments
  const oversize = paginate && measured.pages.some((page) => page.oversize)

  useLayoutEffect(() => {
    onPaginationStatus({ pending: measured.pending, count: segments.length, error: Boolean(measured.error), oversize })
  }, [measured.pending, measured.error, segments.length, oversize, onPaginationStatus])

  const multiCard = segments.length > 1

  // Refs to the wrapper div of each card — used to scroll into view on nav click
  const cardWrapperRefs = useRef<(HTMLDivElement | null)[]>([])
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  // Tracks last scroll-derived active index to suppress no-op dispatches
  const lastScrollActiveRef = useRef(activeCardIndex)

  // Auto-fit zoom: shrink the card on narrow viewports so it never overflows.
  // Layers on top of the user's previewZoom — we take the min so explicit zoom-out still wins.
  const [containerWidth, setContainerWidth] = useState(0)
  useEffect(() => {
    const el = scrollContainerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setContainerWidth(entry.contentRect.width)
    })
    ro.observe(el)
    setContainerWidth(Math.max(0, el.clientWidth - 32))
    return () => ro.disconnect()
  }, [])
  // contentRect 已扣除容器内边距；为右侧操作按钮预留空间。
  const ACTION_WIDTH = 48
  const availableWidth = Math.max(0, containerWidth - ACTION_WIDTH)
  const fitZoom = availableWidth > 0 && cardWidth > availableWidth
    ? availableWidth / cardWidth
    : 1
  const effectiveZoom = Math.min(previewZoom, fitZoom)

  useEffect(() => {
    lastScrollActiveRef.current = activeCardIndex
  }, [activeCardIndex])

  useEffect(() => {
    if (activeCardIndex >= segments.length) {
      dispatch({ type: 'setActiveCardIndex', payload: Math.max(0, segments.length - 1) })
    }
  }, [activeCardIndex, segments.length, dispatch])

  // Update active card index while the user scrolls the preview
  useEffect(() => {
    const container = scrollContainerRef.current
    if (!container || !multiCard) return
    const update = () => {
      const { top: cTop, bottom: cBottom } = container.getBoundingClientRect()
      const cMid = (cTop + cBottom) / 2
      let closest = 0
      let closestDist = Infinity
      cardWrapperRefs.current.forEach((el, i) => {
        if (!el) return
        const { top, bottom } = el.getBoundingClientRect()
        const dist = Math.abs((top + bottom) / 2 - cMid)
        if (dist < closestDist) { closestDist = dist; closest = i }
      })
      if (closest !== lastScrollActiveRef.current) {
        lastScrollActiveRef.current = closest
        dispatch({ type: 'setActiveCardIndex', payload: closest })
      }
    }
    container.addEventListener('scroll', update, { passive: true })
    return () => container.removeEventListener('scroll', update)
  }, [multiCard, dispatch])

  const handleActivate = useCallback(
    (index: number) => dispatch({ type: 'setActiveCardIndex', payload: index }),
    [dispatch],
  )

  const handleNavClick = useCallback(
    (index: number) => {
      dispatch({ type: 'setActiveCardIndex', payload: index })
      cardWrapperRefs.current[index]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    },
    [dispatch],
  )

  return (
    <div
      className="app-panel relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
    >
      <div className="app-panel-titlebar border-b border-[var(--border)] px-4 py-2.5 text-xs font-medium text-[var(--muted-foreground)]">
        预览
        {multiCard ? ` · ${segments.length} 张卡片` : ''}
      </div>
      <div ref={scrollContainerRef} className="flex min-h-0 flex-1 items-start justify-center overflow-auto bg-(--surface-soft) p-4 [scrollbar-gutter:stable]">
        {paginate && ((measured.pending && !segments.length) || measured.error) ? (
          <p className="text-sm text-(--muted-foreground)">{measured.pending ? '正在自动分页…' : `自动分页失败：${measured.error}`}</p>
        ) : !markdown.trim() ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-(--muted-foreground)">
            <FileText className="size-10 opacity-30" />
            <p className="text-sm">在左侧编辑器输入内容，卡片预览将显示在这里</p>
          </div>
        ) : (
        <div className="flex w-full max-w-full flex-col items-center gap-8 py-4">
          {segments.map((chunk, i) => {
            const override = paginate || fullHeight ? null : findCardOverride(state.cardOverrides, i, chunk)
            return (
            <div
              key={i}
              ref={(el) => { cardWrapperRefs.current[i] = el }}
            >
              {paginate && measured.pages[i]?.oversize && (
                <p role="alert" className="mb-2 text-xs text-amber-600">该内容超出卡片，请调整内容、署名或尺寸。</p>
              )}
              <CardFrame
                content={chunk}
                theme={override?.theme ? getCardTheme(override.theme) : theme}
                overlay={overlay}
                canvasStyle={override?.background ? getBackgroundPreset(override.background).canvasStyle : bg.canvasStyle}
                fgColor={fgColor}
                headingColor={headingColor}
                accentColor={accentColor}
                pageNumberColor={pageNumberColor}
                fontFamily={fontFamily}
                headerText={override?.header ?? headerText}
                footerText={override?.footer ?? footerText}
                watermark={watermark}
                logo={logo}
                width={cardWidth}
                height={cardHeight}
                fullHeight={fullHeight}
                growOverflow={!fullHeight && !paginate && !hideOverflow}
                fontScale={fontScale}
                hideOverflow={hideOverflow}
                previewZoom={effectiveZoom}
                pageIndex={i}
                pageTotal={segments.length}
                showPageNumbers={showPageNumbers}
                exportDisabled={paginate && (measured.pending || Boolean(measured.pages[i]?.oversize))}
                isPreviewStale={isPreviewStale}
                isActive={activeCardIndex === i}
                onActivate={handleActivate}
                exportRef={(el) => {
                  cardRefs.current[i] = el
                }}
              />
              {!paginate && !fullHeight && <CardStyleControls index={i} content={chunk} />}
            </div>
          )})}
        </div>
        )}
      </div>

      {paginate && measured.pending && segments.length > 0 && (
        <div role="status" className="pointer-events-none absolute right-3 top-10 z-10 rounded bg-(--card-shell) px-2 py-1 text-xs text-(--muted-foreground) shadow">正在自动分页…</div>
      )}
      {multiCard && (
        <div className="app-panel-titlebar flex shrink-0 items-center justify-center gap-1.5 border-t border-[var(--border)] px-3 py-2">
          {segments.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => handleNavClick(i)}
              aria-label={`跳到第 ${i + 1} 张`}
              className={cn(
                'flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-[11px] font-medium transition-colors',
                activeCardIndex === i
                  ? 'bg-(--accent-solid) text-white'
                  : 'bg-(--background) text-(--muted-foreground) hover:bg-(--accent-ui)/15 hover:text-(--accent-ui)',
              )}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
