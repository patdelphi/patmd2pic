import { memo, useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type RefCallback } from 'react'
import { Copy, Download } from 'lucide-react'
import { toast } from 'sonner'
import { saveAs } from 'file-saver'
import type { CardTheme } from '@/themes/cardThemes'
import type { LightOverlayPreset } from '@/themes/lightOverlays'
import { MarkdownCardBody } from '@/features/preview/MarkdownCardBody'
import { CardWatermark, type WatermarkConfig } from '@/features/preview/CardWatermark'
import { CardLogo, type LogoConfig } from '@/features/preview/CardLogo'
import { exportNodeToPng } from '@/export/exportPng'
import { copyCardPngToClipboard } from '@/export/copyToClipboard'
import { cn } from '@/lib/utils'
import { requireLocalSession } from '@/state/localSession'
import { cardContentFits } from './cardContentFits'

type Props = {
  content: string
  theme: CardTheme
  overlay: LightOverlayPreset
  canvasStyle?: CSSProperties
  fgColor?: string | null
  headingColor?: string | null
  accentColor?: string | null
  pageNumberColor?: string | null
  fontFamily?: string | null
  headerText?: string
  footerText?: string
  watermark?: WatermarkConfig
  logo?: LogoConfig
  width: number
  height: number
  fullHeight?: boolean
  growOverflow?: boolean
  fontScale: number
  hideOverflow: boolean
  previewZoom: number
  pageIndex?: number
  pageTotal?: number
  showPageNumbers: boolean
  exportRef?: RefCallback<HTMLDivElement | null>
  exportDisabled?: boolean
  isPreviewStale?: () => boolean
  isActive?: boolean
  onActivate?: (index: number) => void
}

function CardFrameInner({
  content,
  theme,
  overlay,
  canvasStyle,
  fgColor,
  headingColor,
  accentColor,
  pageNumberColor,
  fontFamily,
  headerText,
  footerText,
  watermark,
  logo,
  width,
  height,
  fullHeight = false,
  growOverflow = false,
  fontScale,
  previewZoom,
  pageIndex,
  pageTotal,
  showPageNumbers,
  exportRef,
  exportDisabled,
  isPreviewStale,
  isActive,
  onActivate,
}: Props) {
  const adaptiveHeight = fullHeight || growOverflow
  const showBadge =
    showPageNumbers && pageIndex != null && pageTotal != null && pageTotal > 0
  // 为角落 Logo 留出垂直空间，分页测量和实际导出使用同一布局。
  const logoInset = logo?.dataUrl && Number.isFinite(logo.size) && logo.size > 0 ? logo.size + 22 : 20
  const watermarkSize = watermark?.enabled && watermark.text?.trim() && Number.isFinite(watermark.fontSize)
    ? Math.max(0, watermark.fontSize) : 0
  const angle = Number.isFinite(watermark?.rotate) ? watermark!.rotate * Math.PI / 180 : 0
  // 角落旋转水印按保守投影预留；居中和平铺水印仍按叠加层处理。
  const watermarkHeight = watermarkSize * (1.5 * Math.abs(Math.cos(angle)) + Array.from(watermark?.text ?? '').length * 1.25 * Math.abs(Math.sin(angle)))
  const watermarkWidth = watermarkSize * (1.5 * Math.abs(Math.sin(angle)) + Array.from(watermark?.text ?? '').length * 1.25 * Math.abs(Math.cos(angle)))
  const plainWatermarkWidth = watermarkSize * Array.from(watermark?.text ?? '').length * 1.25
  const watermarkOffset = logo?.dataUrl && watermarkSize && logo.position === watermark?.position
    ? Math.ceil(logo.size + 8 + Math.max(0, (watermarkWidth - plainWatermarkWidth) / 2)) : 0
  const watermarkInset = watermarkSize ? Math.ceil(22 + watermarkHeight) : 20
  const paddingTop = Math.max(20, logo?.position?.startsWith('top-') ? logoInset : 20,
    watermark?.position?.startsWith('top-') ? watermarkInset : 20)
  const paddingBottom = Math.max(showBadge ? 30 : 20, logo?.position?.startsWith('bottom-') ? logoInset : 20,
    watermark?.position?.startsWith('bottom-') ? watermarkInset : 20)
  const badgeRight = Math.max(12, logo?.dataUrl && logo.position === 'bottom-right' ? logoInset : 12,
    watermarkSize && watermark?.position === 'bottom-right' ? Math.ceil(22 + watermarkOffset + watermarkWidth) : 12)

  const localRef = useRef<HTMLDivElement | null>(null)
  const scaledWrapperRef = useRef<HTMLDivElement | null>(null)
  const [busy, setBusy] = useState<null | 'png' | 'copy'>(null)
  const [clipped, setClipped] = useState(false)

  useLayoutEffect(() => {
    const node = localRef.current
    const wrapper = scaledWrapperRef.current
    if (!adaptiveHeight || !node || !wrapper) return
    // 直接同步占位高度，避免图片加载时通过 React 重渲染反复卸载图片。
    const update = () => { wrapper.style.height = `${node.offsetHeight * previewZoom}px` }
    const observer = new ResizeObserver(update)
    observer.observe(node)
    update()
    return () => observer.disconnect()
  }, [adaptiveHeight, previewZoom])

  useLayoutEffect(() => {
    const node = localRef.current
    if (!node || adaptiveHeight) { setClipped(false); return }
    const update = () => { try { setClipped(!cardContentFits(node)) } catch { setClipped(false) } }
    const observer = new ResizeObserver(update)
    observer.observe(node)
    const body = node.querySelector('.markdown-card-body')
    if (body) observer.observe(body)
    update()
    return () => observer.disconnect()
  }, [adaptiveHeight, content, width, height, fontScale, theme, headerText, footerText, logo, watermark])

  const setRef: RefCallback<HTMLDivElement | null> = useCallback(
    (el) => {
      localRef.current = el
      exportRef?.(el)
    },
    [exportRef],
  )

  const fileBaseName =
    pageIndex != null && pageTotal != null && pageTotal > 1
      ? `card_${String(pageIndex + 1).padStart(2, '0')}`
      : 'card'

  const runAction = async (
    kind: 'png' | 'copy',
    fn: (el: HTMLElement) => Promise<void>,
  ) => {
    const el = localRef.current
    if (!el || exportDisabled || clipped) return
    if (isPreviewStale?.()) { toast.warning('预览尚未更新，请稍后重试'); return }
    setBusy(kind)
    try {
      await requireLocalSession()
      await fn(el)
    } catch (e) {
      console.error(e)
      toast.error(e instanceof Error ? e.message : '操作失败')
    } finally {
      setBusy(null)
    }
  }

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation()
    void runAction('png', async (el) => {
      const dataUrl = await exportNodeToPng(el)
      saveAs(dataUrl, `${fileBaseName}.png`)
    })
  }

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation()
    void runAction('copy', async (el) => {
      await copyCardPngToClipboard(el)
      toast.success('已复制到剪贴板')
    })
  }

  return (
    <div
      className="flex items-start gap-3"
      onClick={() => onActivate?.(pageIndex ?? 0)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onActivate?.(pageIndex ?? 0)
      }}
      role={onActivate ? 'button' : undefined}
      tabIndex={onActivate ? 0 : undefined}
    >
      <div
        ref={scaledWrapperRef}
        className="overflow-hidden"
        style={{ width: width * previewZoom, height: adaptiveHeight ? 'auto' : height * previewZoom }}
      >
        <div style={{ width, transform: `scale(${previewZoom})`, transformOrigin: 'top left' }}>
        <div
          ref={setRef}
          className={cn(
            'card-export-root relative box-border',
            adaptiveHeight && 'card-full-height',
            theme.cardClassName,
            isActive && 'ring-2 ring-[var(--accent-ui)] ring-offset-2 ring-offset-[var(--background)]',
          )}
          style={{
            ...(theme.variables as CSSProperties),
            ...(fgColor ? { ['--card-fg' as string]: fgColor } : {}),
            ...(headingColor
              ? { ['--heading-color' as string]: headingColor }
              : {}),
            ...(accentColor
              ? { ['--accent' as string]: accentColor }
              : {}),
            ...(fontFamily
              ? {
                  ['--body-font' as string]: fontFamily,
                  ['--heading-font' as string]: fontFamily,
                }
              : {}),
            width,
            height: adaptiveHeight ? 'auto' : height,
            minHeight: growOverflow ? height : undefined,
            // Never mix `background` shorthand with `background-*` longhands —
            // the two forms interact unpredictably during React style diffing.
            // If canvasStyle supplies its own background values, use only those;
            // otherwise fall back to the theme's bg color via the shorthand.
            ...(canvasStyle && Object.keys(canvasStyle).length > 0
              ? canvasStyle
              : { background: theme.variables['--card-bg'] as string }),
            color: fgColor ?? theme.variables['--card-fg'],
            borderRadius: theme.variables['--card-radius'],
            boxShadow: theme.variables['--card-shadow'],
            ['--font-scale' as string]: String(fontScale),
            overflow: 'hidden',
          }}
        >
          {overlay.id !== 'none' && (
            <div
              className={cn(
                'pointer-events-none absolute inset-0 z-10 rounded-[inherit]',
                overlay.overlayClassName,
              )}
              style={overlay.overlayStyle}
              aria-hidden
            />
          )}
          <div className={cn('relative z-0 flex box-border flex-col p-5', !adaptiveHeight && 'h-full')} style={{ paddingTop, paddingBottom }}>
            {headerText && (
              <div className="mb-2 shrink-0 whitespace-pre-wrap break-words text-xs text-[var(--card-muted)]" data-card-header
                style={{
                  paddingLeft: logo?.dataUrl && logo.position === 'top-left' ? logo.size + 8 : undefined,
                  paddingRight: logo?.dataUrl && logo.position === 'top-right' ? logo.size + 8 : undefined,
                }}>
                {headerText}
              </div>
            )}
            <div className={cn('min-h-0 min-w-0', !adaptiveHeight && 'flex-1', !adaptiveHeight && 'overflow-hidden')}>
              <MarkdownCardBody content={content} />
            </div>
            {footerText && (
              <div className="mt-2 shrink-0 whitespace-pre-wrap break-words text-xs text-[var(--card-muted)]" data-card-footer
                style={{
                  paddingLeft: logo?.dataUrl && logo.position === 'bottom-left' ? logo.size + 8 : undefined,
                  paddingRight: Math.max(showBadge ? 64 : 0, logo?.dataUrl && logo.position === 'bottom-right' ? logo.size + 8 : 0),
                }}>
                {footerText}
              </div>
            )}
          </div>
          {watermark && (
            <CardWatermark
              config={watermark}
              fallbackColor={accentColor ?? theme.variables['--accent']}
              cornerOffset={watermarkOffset}
            />
          )}
          {logo && <CardLogo config={logo} />}
          {showBadge && (
            <div
              className="pointer-events-none absolute bottom-2 right-3 z-20 rounded-full bg-(--card-fg)/10 px-2 py-0.5 text-[10px] font-medium"
              data-card-bounds
              style={{
                color: pageNumberColor ?? theme.variables['--card-muted'],
                right: badgeRight,
              }}
            >
              {pageIndex! + 1} / {pageTotal}
            </div>
          )}
        </div>
        </div>
      </div>

      <div
        className="flex flex-col gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        {clipped && <p role="alert" className="w-24 text-xs text-amber-600">内容超出卡片，请启用自动分页或全文模式。</p>}
        <button
          type="button"
          disabled={busy != null || exportDisabled || clipped}
          onClick={handleDownload}
          title={busy === 'png' ? '下载中…' : '下载这张'}
          aria-label="下载这张卡片"
          className="inline-flex size-9 items-center justify-center rounded-md border border-(--border) bg-(--card-shell) text-(--foreground) transition-colors hover:bg-(--accent-ui)/15 hover:text-(--accent-ui) disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Download className="size-4" />
        </button>
        <button
          type="button"
          disabled={busy != null || exportDisabled || clipped}
          onClick={handleCopy}
          title={busy === 'copy' ? '复制中…' : '复制这张'}
          aria-label="复制这张卡片"
          className="inline-flex size-9 items-center justify-center rounded-md border border-(--border) bg-(--card-shell) text-(--foreground) transition-colors hover:bg-(--accent-ui)/15 hover:text-(--accent-ui) disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Copy className="size-4" />
        </button>
      </div>
    </div>
  )
}

// Custom comparator: skip re-render when only unstable callback refs changed.
// onActivate and exportRef always do the same thing for a given card index,
// so ignoring them is safe and eliminates re-renders on every parent update.
export const CardFrame = memo(CardFrameInner, (prev, next) =>
  prev.content === next.content &&
  prev.theme === next.theme &&
  prev.overlay === next.overlay &&
  prev.canvasStyle === next.canvasStyle &&
  prev.fgColor === next.fgColor &&
  prev.headingColor === next.headingColor &&
  prev.accentColor === next.accentColor &&
  prev.pageNumberColor === next.pageNumberColor &&
  prev.fontFamily === next.fontFamily &&
  prev.headerText === next.headerText &&
  prev.footerText === next.footerText &&
  prev.watermark === next.watermark &&
  prev.logo === next.logo &&
  prev.width === next.width &&
  prev.height === next.height &&
  prev.fullHeight === next.fullHeight &&
  prev.growOverflow === next.growOverflow &&
  prev.fontScale === next.fontScale &&
  prev.hideOverflow === next.hideOverflow &&
  prev.previewZoom === next.previewZoom &&
  prev.pageIndex === next.pageIndex &&
  prev.pageTotal === next.pageTotal &&
  prev.showPageNumbers === next.showPageNumbers &&
  prev.exportDisabled === next.exportDisabled &&
  prev.isPreviewStale === next.isPreviewStale &&
  prev.isActive === next.isActive
)
