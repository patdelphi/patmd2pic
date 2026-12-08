// 设置面板：管理卡片外观、分页和导出操作。
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Download, FileText, ImageIcon, RotateCcw, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { saveAs } from 'file-saver'
import JSZip from 'jszip'
import { cn } from '@/lib/utils'
import { useEditor, useEditorViewBridge } from '@/state/EditorContext'
import { CARD_THEMES, getCardTheme } from '@/themes/cardThemes'
import { BACKGROUND_PRESETS, getBackgroundPreset } from '@/themes/backgroundPresets'
import { LIGHT_OVERLAYS, getLightOverlay } from '@/themes/lightOverlays'
import { FONT_PRESETS } from '@/themes/fontPresets'
import { splitMarkdown } from '@/features/preview/splitMarkdown'
import { sameMarkdownContent } from '@/features/preview/sameMarkdownContent'
import { trackEvent } from '@/lib/analytics'
import { ProjectBackupControls } from '@/features/editor/ProjectBackupControls'
import { DocumentLibraryControls } from '@/features/editor/DocumentLibraryControls'
import { StylePresets } from '@/features/settings/StylePresets'
import { exportNodeToPng } from '@/export/exportPng'
import { exportNodeToJpeg } from '@/export/exportJpeg'
import { exportCardsToLongPng } from '@/export/exportLongPng'
import { prepareExportAssets } from '@/export/prepareExportAssets'
import { inspectExportPages } from '@/export/exportPreflight'
import { ensureExportImagesReadable } from '@/export/ensureExportImagesReadable'
import { ensureFullHeightFits } from '@/export/fullHeightCapture'
import { cardExportError } from '@/export/captureCardPages'
import { markdownFileText } from '@/export/markdownFileText'
import { createMarkdownPackage } from '@/export/markdownPackage'
import { requireLocalSession } from '@/state/localSession'
import { collectExportNodes } from '@/export/collectExportNodes'
import { parseExportRange } from '@/export/exportRange'
import { exportNodeToSvg } from '@/export/exportSvg'
import { downloadCardsAsPngZip } from '@/export/downloadZip'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { SliderField } from '@/components/ui/slider-field'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { MutableRefObject } from 'react'

type Props = {
  cardRefs: MutableRefObject<(HTMLDivElement | null)[]>
  autoPagination: boolean
  setAutoPagination: (value: boolean) => void
  splitHeadings: boolean
  setSplitHeadings: (value: boolean) => void
  paginationStatus: { pending: boolean; count: number; error: boolean; oversize: boolean }
}

const DEFAULT_OPEN = new Set(['appearance', 'export'])

export function BottomPanel({ cardRefs, autoPagination, setAutoPagination, splitHeadings, setSplitHeadings, paginationStatus }: Props) {
  const { state, dispatch } = useEditor()
  const { view } = useEditorViewBridge()
  const [busyCount, setBusyCount] = useState(0)
  const busy = busyCount > 0 || (!state.fullHeight && autoPagination && (paginationStatus.pending || paginationStatus.error || paginationStatus.oversize))
  const logoFileRef = useRef<HTMLInputElement | null>(null)
  const [openSections, setOpenSections] = useState<Set<string>>(() => new Set(DEFAULT_OPEN))
  const [showManual, setShowManual] = useState(false)
  const [exportRange, setExportRange] = useState('')
  const [exportPrefix, setExportPrefix] = useState('')
  const [startNumber, setStartNumber] = useState(1)
  const [numberDigits, setNumberDigits] = useState(2)
  const [preflight, setPreflight] = useState<{ page: number; message: string }[] | null>(null)
  const toggle = useCallback((id: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件（PNG / JPG / SVG / WebP 等）')
      e.target.value = ''
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.warning('图片超过 2MB，过大的图片会拖慢导出速度。')
    }
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result as string
      dispatch({ type: 'patchLogo', payload: { dataUrl } })
    }
    reader.onerror = () => {
      toast.error('读取文件失败')
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const segments = state.splitMode
    ? splitMarkdown(state.markdown)
    : [state.markdown]
  const effectiveSegments = segments.length ? segments : [state.markdown]
  const n = state.fullHeight ? 1 : autoPagination ? paginationStatus.count : effectiveSegments.length

  const runExport = useCallback(async (fn: () => Promise<void>) => {
    setBusyCount((c) => c + 1)
    try {
      await requireLocalSession()
      if (view && !sameMarkdownContent(view.state.doc.toString(), state.markdown)) throw new Error('预览尚未更新，请稍后重试')
      await fn()
    } catch (e) {
      console.error(e)
      toast.error(e instanceof Error ? e.message : '导出失败')
    } finally {
      setBusyCount((c) => c - 1)
    }
  }, [view, state.markdown])

  const fileBaseName = (() => {
    const prefix = exportPrefix.trim().replace(/[\\/:*?"<>|]/g, '').slice(0, 40)
    if (prefix) return prefix
    const match = /^#\s+(.+)$/m.exec(state.markdown)
    if (!match) return 'card'
    return match[1]!.trim().replace(/[\\/:*?"<>|]/g, '').slice(0, 40) || 'card'
  })()
  const selectedNodes = () => {
    const nodes = collectExportNodes(cardRefs.current, n)
    return parseExportRange(exportRange, nodes.length).map(index => {
      const node = nodes[index]!
      ensureFullHeightFits(node, state.exportScale)
      return node
    })
  }

  const handleDownloadPng = () => {
    void runExport(async () => {
      const nodes = selectedNodes()
      if (nodes.length === 0) throw new Error('没有可导出的卡片')
      trackEvent('export_png', { cards: nodes.length })
      if (nodes.length === 1) {
        const dataUrl = await exportNodeToPng(nodes[0]!, state.exportScale)
        saveAs(dataUrl, `${fileBaseName}.png`)
        return
      }
      await downloadCardsAsPngZip(nodes, fileBaseName, state.exportScale, startNumber, numberDigits)
    })
  }

  const handleDownloadJpeg = () => {
    void runExport(async () => {
      const nodes = selectedNodes()
      if (!nodes.length) throw new Error('没有可导出的卡片')
      trackEvent('export_jpeg', { cards: nodes.length })
      if (nodes.length === 1) {
        saveAs(await exportNodeToJpeg(nodes[0]!, state.exportScale), `${fileBaseName}.jpg`)
        return
      }
      const zip = new JSZip()
      for (const [index, node] of nodes.entries()) {
        try {
          const dataUrl = await exportNodeToJpeg(node, state.exportScale)
          const response = await fetch(dataUrl)
          if (!response.ok) throw new Error('图片数据读取失败')
          zip.file(`${fileBaseName}_${String(index + startNumber).padStart(numberDigits, '0')}.jpg`, await response.blob())
        } catch (cause) {
          throw cardExportError(index, cause)
        }
      }
      saveAs(await zip.generateAsync({ type: 'blob' }), `${fileBaseName}.zip`)
    })
  }

  const handleDownloadLongPng = () => {
    void runExport(async () => {
      const nodes = selectedNodes()
      if (!nodes.length) throw new Error('没有可导出的卡片')
      trackEvent('export_long_png', { cards: nodes.length })
      if (state.fullHeight) {
        saveAs(await exportNodeToPng(nodes[0]!, state.exportScale), `${fileBaseName}-long.png`)
        return
      }
      saveAs(await exportCardsToLongPng(nodes, state.exportScale), `${fileBaseName}-long.png`)
    })
  }

  const handleDownloadSvg = () => {
    void runExport(async () => {
      const nodes = selectedNodes()
      if (nodes.length === 0) throw new Error('没有可导出的卡片')
      trackEvent('export_svg', { cards: nodes.length })
      if (nodes.length === 1) {
        const svg = await exportNodeToSvg(nodes[0]!)
        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
        saveAs(blob, `${fileBaseName}.svg`)
        return
      }
      const zip = new JSZip()
      let i = 0
      for (const node of nodes) {
        i += 1
        const svg = await exportNodeToSvg(node)
        zip.file(`${fileBaseName}_${String(startNumber + i - 1).padStart(numberDigits, '0')}.svg`, svg)
      }
      const out = await zip.generateAsync({ type: 'blob' })
      saveAs(out, `${fileBaseName}.zip`)
    })
  }

  const handleDownloadPdf = () => {
    void runExport(async () => {
      const nodes = selectedNodes()
      if (nodes.length === 0) throw new Error('没有可导出的卡片')
      trackEvent('export_pdf', { cards: nodes.length })
      if (state.fullHeight) {
        await prepareExportAssets(nodes[0]!)
        ensureFullHeightFits(nodes[0]!, state.exportScale)
        if (nodes[0]!.offsetHeight > 14400) throw new Error('全文高度超过 PDF 页面限制，请使用 PNG 导出')
      }
      const { exportCardsToPdf } = await import('@/export/exportPdf')
      await exportCardsToPdf(
        nodes,
        state.cardWidth,
        state.fullHeight ? nodes[0]!.offsetHeight : state.cardHeight,
        state.exportScale,
        `${fileBaseName}.pdf`,
      )
    })
  }

  const handleDownloadA4Pdf = () => {
    void runExport(async () => {
      if (!state.markdown.trim()) throw new Error('没有可导出的内容')
      trackEvent('export_a4_pdf')
      const theme = getCardTheme(state.cardThemeId)
      const { exportMarkdownToA4Pdf } = await import('@/export/exportPdf')
      await exportMarkdownToA4Pdf(
        state.markdown,
        theme.variables as Record<string, string>,
        {
          fgColor: state.fgColor,
          headingColor: state.headingColor,
          accentColor: state.accentColor,
          fontFamily: state.fontFamily,
          fontScale: state.fontScale,
        },
        state.exportScale,
        `${fileBaseName}-a4.pdf`,
        state.splitMode,
        theme.cardClassName,
        state.splitWideTables ? state.cardWidth : undefined,
        {
          backgroundStyle: getBackgroundPreset(state.backgroundId).canvasStyle,
          overlay: getLightOverlay(state.overlayId),
          headerText: state.headerText,
          footerText: state.footerText,
          logo: state.logo,
          watermark: state.watermark,
          showPageNumbers: state.showPageNumbers,
          pageNumberColor: state.pageNumberColor,
        },
      )
    })
  }

  // 将当前编辑器内容和页面选项交给浏览器打印成文字 PDF。
  const handlePrintA4TextPdf = () => {
    void runExport(async () => {
      if (!state.markdown.trim()) throw new Error('没有可导出的内容')
      const theme = getCardTheme(state.cardThemeId)
      const { printMarkdownA4TextPdf } = await import('@/export/exportA4TextPdf')
      await printMarkdownA4TextPdf(
        state.markdown,
        theme.variables as Record<string, string>,
        {
          fgColor: state.fgColor,
          headingColor: state.headingColor,
          accentColor: state.accentColor,
          fontFamily: state.fontFamily,
          fontScale: state.fontScale,
        },
        theme.cardClassName,
        {
          backgroundStyle: getBackgroundPreset(state.backgroundId).canvasStyle,
          overlay: getLightOverlay(state.overlayId),
          headerText: state.headerText,
          footerText: state.footerText,
          showPageNumbers: state.showPageNumbers,
          pageNumberColor: state.pageNumberColor,
          logo: state.logo,
          watermark: state.watermark,
          manualBreaks: state.splitMode,
          splitWideTableWidth: state.splitWideTables ? state.cardWidth : undefined,
          title: `${fileBaseName}-a4`,
        },
      )
    })
  }

  const handleDownloadMarkdown = () => {
    trackEvent('export_md')
    const blob = new Blob([markdownFileText(view?.state.doc.toString() ?? state.markdown)], { type: 'text/markdown;charset=utf-8' })
    saveAs(blob, `${fileBaseName}.md`)
  }

  const handleDownloadMarkdownPackage = () => {
    void runExport(async () => {
      const bytes = await createMarkdownPackage(view?.state.doc.toString() ?? state.markdown, fileBaseName)
      saveAs(new Blob([new Uint8Array(bytes)], { type: 'application/zip' }), `${fileBaseName}-markdown.zip`)
    })
  }

  const handlePreflight = () => {
    void runExport(async () => {
      // 返回原始页码，选页时仍能在预览中找到对应卡片。
      const nodes = collectExportNodes(cardRefs.current, n)
      const selected = parseExportRange(exportRange, nodes.length)
      const issues = await inspectExportPages(selected.map(index => nodes[index]!), {
        size: node => {
          if (node.querySelector('[data-diagram-state="pending"]')) throw new Error('图表仍在渲染，请稍后重试')
          ensureFullHeightFits(node, state.exportScale)
        },
        diagrams: node => node.querySelectorAll('[data-diagram-state="error"]').length,
        images: async node => {
          if ([...node.querySelectorAll('img')].some(image => image.complete && !image.naturalWidth)) throw new Error('图片加载失败，请检查图片地址')
          await ensureExportImagesReadable(node)
        },
      })
      setPreflight(issues.map(issue => ({ page: selected[issue.page - 1]!, message: issue.message })))
    })
  }

  return (
    <aside className="app-panel flex min-h-0 w-full shrink-0 flex-col overflow-hidden md:w-[340px]">
      <div className="app-panel-titlebar border-b border-(--border) px-4 py-2.5 text-sm font-medium text-(--foreground)">
        控制面板
      </div>
      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3">

        {/* ── 外观 ── */}
        <PanelSection
          id="appearance"
          title="外观"
          open={openSections.has('appearance')}
          onToggle={() => toggle('appearance')}
        >
          <StylePresets />
          {(() => {
            const themeVars = getCardTheme(state.cardThemeId).variables
            const fgFallback = themeVars['--card-fg'] as string
            const accentFallback = themeVars['--accent'] as string
            const mutedFallback = themeVars['--card-muted'] as string
            const hasColorOverride = state.fgColor != null || state.headingColor != null || state.accentColor != null || state.pageNumberColor != null
            return (
              <>
                {/* Theme swatches */}
                <div className="grid grid-cols-4 gap-1">
                  {CARD_THEMES.map((t) => {
                    const isActive = state.cardThemeId === t.id
                    const bg = t.variables['--card-bg'] as string
                    const accent = t.variables['--accent'] as string
                    const fg = t.variables['--card-fg'] as string
                    return (
                      <button
                        key={t.id}
                        type="button"
                        title={t.label}
                        onClick={() => dispatch({ type: 'setCardThemeId', payload: t.id })}
                        className={cn(
                          'flex flex-col items-center gap-0.5 overflow-hidden rounded-md border p-1 transition-all',
                          isActive
                            ? 'border-(--accent-ui) ring-1 ring-(--accent-ui)'
                            : 'border-(--border) hover:border-(--accent-ui)/60',
                        )}
                      >
                        <div
                          className="relative h-7 w-full overflow-hidden rounded-sm"
                          style={{ background: bg }}
                        >
                          <div className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} />
                          <span
                            className="absolute bottom-0.5 left-1 text-[8px] font-bold leading-none"
                            style={{ color: fg }}
                          >
                            Aa
                          </span>
                        </div>
                        <span
                          className={cn(
                            'w-full truncate text-center text-[9px] leading-tight',
                            isActive ? 'font-medium text-(--accent-ui)' : 'text-(--muted-foreground)',
                          )}
                        >
                          {t.label}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {/* Fine-tune toggle */}
                <button
                  type="button"
                  onClick={() => setShowManual((v) => !v)}
                  className="flex w-full items-center gap-2 pt-1"
                >
                  <div className="h-px flex-1 bg-(--border)/60" />
                  <span className="flex items-center gap-1 text-[11px] text-(--muted-foreground) hover:text-(--foreground)">
                    细调
                    <ChevronDown className={cn('size-3 transition-transform duration-200', showManual && 'rotate-180')} />
                  </span>
                  <div className="h-px flex-1 bg-(--border)/60" />
                </button>

                <div
                  className="grid transition-[grid-template-rows] duration-200 ease-in-out"
                  style={{ gridTemplateRows: showManual ? '1fr' : '0fr' }}
                >
                  <div className="overflow-hidden">
                    <div className="space-y-3 pt-1">

                      {/* Background + Overlay */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1.5">
                          <Label>背景</Label>
                          <Select
                            value={state.backgroundId}
                            onValueChange={(v) => dispatch({ type: 'setBackgroundId', payload: v })}>
                            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {BACKGROUND_PRESETS.map((b) => (
                                <SelectItem key={b.id} value={b.id}>{b.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>光影</Label>
                          <Select
                            value={state.overlayId}
                            onValueChange={(v) => dispatch({ type: 'setOverlayId', payload: v })}>
                            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {LIGHT_OVERLAYS.map((o) => (
                                <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {/* Font family */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label>字体</Label>
                          {state.fontFamily != null && (
                            <button
                              type="button"
                              onClick={() => dispatch({ type: 'setFontFamily', payload: null })}
                              className="flex items-center gap-0.5 text-xs text-(--muted-foreground) hover:text-(--foreground)"
                            >
                              <RotateCcw className="size-3" />
                              跟随主题
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {FONT_PRESETS.map((fp) => {
                            const isActive = state.fontFamily === fp.fontFamily
                            return (
                              <button
                                key={fp.id}
                                type="button"
                                onClick={() =>
                                  dispatch({
                                    type: 'setFontFamily',
                                    payload: isActive ? null : fp.fontFamily,
                                  })
                                }
                                className={`flex flex-col items-center gap-0.5 rounded-md border px-1 py-1.5 text-center transition-colors ${
                                  isActive
                                    ? 'border-(--accent-ui) bg-(--accent-ui)/8 text-(--accent-ui)'
                                    : 'border-(--border) bg-(--card-shell) text-(--muted-foreground) hover:border-(--accent-ui)/50'
                                }`}
                              >
                                <span
                                  className="text-base font-semibold leading-none"
                                  style={{ fontFamily: fp.fontFamily }}
                                >
                                  {fp.sample}
                                </span>
                                <span className="text-[10px] leading-tight">{fp.label}</span>
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      {/* Font scale */}
                      <SliderField
                        label="字体大小"
                        value={state.fontScale}
                        min={0.75} max={1.35} step={0.05}
                        fmt={(v) => `${v.toFixed(2)}×`}
                        parse={(s) => { const n = parseFloat(s); return isNaN(n) ? null : Math.max(0.75, Math.min(1.35, n)) }}
                        presets={[0.9, 1.0, 1.15]}
                        onChange={(v) => dispatch({ type: 'setFontScale', payload: v })}
                      />

                      {/* Colors */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>颜色</Label>
                          {hasColorOverride && (
                            <button
                              type="button"
                              onClick={() => dispatch({ type: 'resetCardColors' })}
                              className="flex items-center gap-0.5 text-xs text-(--muted-foreground) hover:text-(--foreground)"
                            >
                              <RotateCcw className="size-3" />
                              跟随主题
                            </button>
                          )}
                        </div>
                        <ColorRow label="正文" fallback={fgFallback} value={state.fgColor} onChange={(v) => dispatch({ type: 'setFgColor', payload: v })} />
                        <ColorRow label="标题" fallback={fgFallback} value={state.headingColor} onChange={(v) => dispatch({ type: 'setHeadingColor', payload: v })} />
                        <ColorRow label="强调" fallback={accentFallback} value={state.accentColor} onChange={(v) => dispatch({ type: 'setAccentColor', payload: v })} />
                        <ColorRow label="页码" fallback={mutedFallback} value={state.pageNumberColor} onChange={(v) => dispatch({ type: 'setPageNumberColor', payload: v })} />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )
          })()}
        </PanelSection>

        {/* ── 导出 ── */}
        <PanelSection
          id="export"
          title="导出"
          open={openSections.has('export')}
          onToggle={() => toggle('export')}
          accent
        >
          <div className="space-y-1">
            <Label>导出分辨率</Label>
            <div className="grid grid-cols-3 gap-1">
              {([1, 2, 3] as const).map((scale) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => dispatch({ type: 'setExportScale', payload: scale })}
                  className={cn(
                    'rounded-md border py-1.5 text-xs font-medium transition-colors',
                    state.exportScale === scale
                      ? 'border-(--accent-ui) bg-(--accent-ui)/10 text-(--accent-ui)'
                      : 'border-(--border) text-(--muted-foreground) hover:border-(--accent-ui)/50',
                  )}
                >
                  {scale}×{scale === 1 ? '（普通）' : scale === 2 ? '（推荐）' : '（高清）'}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2 text-xs">
            <label className="block">导出页码（留空为全部，例：1,3-5）<input aria-label="导出页码" value={exportRange} onChange={event => setExportRange(event.target.value)} className="mt-1 w-full rounded border bg-transparent p-1" /></label>
            <label className="block">文件名前缀<input aria-label="文件名前缀" value={exportPrefix} maxLength={40} onChange={event => setExportPrefix(event.target.value)} className="mt-1 w-full rounded border bg-transparent p-1" /></label>
            <div className="flex gap-2">
              <label>起始编号<input aria-label="起始编号" type="number" min={1} max={9999} value={startNumber} onChange={event => setStartNumber(Math.max(1, Math.min(9999, Math.trunc(Number(event.target.value)) || 1)))} className="ml-1 w-16 rounded border bg-transparent p-1" /></label>
              <label>编号位数<input aria-label="编号位数" type="number" min={1} max={6} value={numberDigits} onChange={event => setNumberDigits(Math.max(1, Math.min(6, Math.trunc(Number(event.target.value)) || 1)))} className="ml-1 w-14 rounded border bg-transparent p-1" /></label>
            </div>
            <p>{state.fullHeight ? `宽 ${state.cardWidth * state.exportScale} 像素，高度随正文自适应` : `每张预计 ${state.cardWidth * state.exportScale} × ${state.cardHeight * state.exportScale} 像素`}；A4 PDF 和 Markdown 导出完整正文。</p>
          </div>
          <Button type="button" variant="outline" className="w-full justify-start" disabled={busyCount > 0 || (!state.fullHeight && autoPagination && (paginationStatus.pending || paginationStatus.error))} onClick={handlePreflight}>检查导出问题</Button>
          {preflight !== null && <div role="status" className="space-y-1 rounded border border-(--border) p-2 text-xs">
            <p>上次检查：{preflight.length ? `发现 ${preflight.length} 项问题` : '未发现尺寸、图表或图片读取问题'}</p>
            {preflight.map((issue, index) => <button type="button" key={`${index}-${issue.page}-${issue.message}`} className="block w-full text-left underline" onClick={() => {
              dispatch({ type: 'setActiveCardIndex', payload: issue.page })
              cardRefs.current[issue.page]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
            }}>第 {issue.page + 1} 页：{issue.message}</button>)}
            <p className="text-(--muted-foreground)">更改内容或设置后请重新检查。</p>
          </div>}
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-start gap-2"
            disabled={busy}
            onClick={handleDownloadPng}>
            <Download className="size-4" />
            下载 PNG{n > 1 ? '（ZIP）' : ''}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-start gap-2"
            disabled={busy}
            onClick={handleDownloadJpeg}>
            <Download className="size-4" />
            下载 JPG{n > 1 ? '（ZIP）' : ''}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-start gap-2"
            disabled={busy}
            onClick={handleDownloadLongPng}>
            <Download className="size-4" />
            下载长图 PNG
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-start gap-2"
            disabled={busy}
            onClick={handleDownloadPdf}>
            <FileText className="size-4" />
            卡片 PDF{n > 1 ? `（${n} 页）` : ''}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-start gap-2"
            disabled={busyCount > 0}
            onClick={handleDownloadA4Pdf}>
            <FileText className="size-4" />
            A4 文档 PDF（图片）
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-start gap-2"
            disabled={busyCount > 0}
            onClick={handlePrintA4TextPdf}>
            <FileText className="size-4" />
            A4 文档 PDF（可编辑文字）
          </Button>
          <p className="text-xs text-(--muted-foreground)">
            浏览器打印时选择「另存为 PDF」并开启「背景图形」；渐变和纹理在正文区域逐页重复，光影、Logo 和水印按页面设置绘制。
          </p>
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-start gap-2"
            disabled={busy}
            onClick={handleDownloadSvg}>
            <ImageIcon className="size-4" />
            下载 SVG{n > 1 ? '（ZIP）' : ''}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start gap-2"
            onClick={handleDownloadMarkdown}>
            <FileText className="size-4" />
            导出 Markdown 文本
          </Button>
          <Button type="button" variant="outline" className="w-full justify-start gap-2" disabled={busyCount > 0} onClick={handleDownloadMarkdownPackage}>
            <FileText className="size-4" />导出 Markdown 与图片 ZIP
          </Button>
          <p className="text-xs text-(--muted-foreground)">
            如果文中插入了{' '}
            <strong className="text-(--foreground)">网上别处的图片链接</strong>
            ，导出时这些图可能加载失败。最稳的做法是把图片先放到「图床」上再使用它给的链接。
          </p>
          <details className="group rounded-md border border-(--border)/70 px-2.5 py-1.5 text-xs text-(--muted-foreground) [&::-webkit-details-marker]:hidden [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer select-none items-center justify-between gap-2 font-medium text-(--foreground)/80 [&::-webkit-details-marker]:hidden">
              <span>为什么会失败？</span>
              <span className="text-(--muted-foreground) transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <div className="mt-2 space-y-2 leading-relaxed">
              <p>
                <strong className="text-(--foreground)">「跨域」是浏览器的安全规则：</strong>
                远程图片服务器需要允许网页读取；如果跨域读取失败，导出会提示更换图片。
              </p>
              <p>
                <strong className="text-(--foreground)">「图床」就是专门放图片的网站，</strong>
                上传后会给你一个稳定的图片链接，并允许其他网页读取。常见的有：
                <a
                  href="https://developer.qiniu.com/kodo/1233/console-quickstart"
                  target="_blank"
                  rel="noreferrer"
                  className="text-(--accent-ui) hover:underline">
                  七牛云
                </a>
                、
                <a
                  href="https://www.aliyun.com/product/oss"
                  target="_blank"
                  rel="noreferrer"
                  className="text-(--accent-ui) hover:underline">
                  阿里云 OSS
                </a>
                等。
              </p>
              <p className="text-(--foreground)/80">
                本地图片可以通过编辑器工具栏选择，也可以直接粘贴；网络图片可用{' '}
                <code className="rounded bg-(--border)/40 px-1">![描述](图片链接)</code> 引用。
                导入文档中的本地相对图片路径需要在编辑器中删除原链接，再重新选择对应图片。
              </p>
            </div>
          </details>
        </PanelSection>

        {/* 文档管理独立于图片和 PDF 导出。 */}
        <PanelSection
          id="documents"
          title="文档与备份"
          open={openSections.has('documents')}
          onToggle={() => toggle('documents')}
        >
          <DocumentLibraryControls />
          <ProjectBackupControls />
        </PanelSection>

        {/* ── 布局与排版 ── */}
        <PanelSection
          id="size"
          title="布局与排版"
          open={openSections.has('size')}
          onToggle={() => toggle('size')}
        >
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="full-height">全文自适应高度（单张图片）</Label>
            <Switch id="full-height" checked={state.fullHeight} onCheckedChange={(value) => dispatch({ type: 'setFullHeight', payload: value })} />
          </div>
          {state.fullHeight && <p className="text-xs text-(--muted-foreground)">全文显示为一张图片，高度随内容增长；原分页和高度设置暂不生效。</p>}
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="auto-pagination">按卡片高度自动分页</Label>
            <Switch id="auto-pagination" checked={!state.fullHeight && autoPagination} disabled={state.fullHeight} onCheckedChange={setAutoPagination} />
          </div>
          {autoPagination && !state.fullHeight && (
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="heading-pagination">二级标题另起一页</Label>
              <Switch id="heading-pagination" checked={splitHeadings} onCheckedChange={setSplitHeadings} />
            </div>
          )}
          {autoPagination && !state.fullHeight && (paginationStatus.pending || paginationStatus.error || paginationStatus.oversize) && (
            <p className="text-xs text-amber-600">{paginationStatus.pending ? '正在分页，请稍候' : paginationStatus.error ? '分页失败，请检查预览提示' : '有内容超出卡片，请调整内容或尺寸'}</p>
          )}
          <div className="space-y-1">
            <Label htmlFor="card-header">页眉</Label>
            <input id="card-header" type="text" maxLength={120} value={state.headerText}
              className="flex h-9 w-full rounded-md border border-(--border) bg-transparent px-2 text-sm"
              onChange={(event) => dispatch({ type: 'setHeaderText', payload: event.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="card-footer">页脚</Label>
            <input id="card-footer" type="text" maxLength={120} value={state.footerText}
              className="flex h-9 w-full rounded-md border border-(--border) bg-transparent px-2 text-sm"
              onChange={(event) => dispatch({ type: 'setFooterText', payload: event.target.value })} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="split">横线拆分多卡片</Label>
            <Switch
              id="split"
              checked={!state.fullHeight && state.splitMode}
              disabled={state.fullHeight}
              onCheckedChange={(v) => dispatch({ type: 'setSplitMode', payload: v })}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="split-wide-tables">自动拆分宽表格</Label>
            <Switch id="split-wide-tables" checked={state.splitWideTables} onCheckedChange={(value) => dispatch({ type: 'setSplitWideTables', payload: value })} />
          </div>
          {state.splitWideTables && <p className="text-xs text-(--muted-foreground)">宽表按列拆成多个表，每个表保留首列；原文不变。</p>}
          {state.splitMode && !state.fullHeight && (
            <p className="text-xs text-(--muted-foreground)">
              单独一行的{' '}
              <code className="rounded bg-(--border)/50 px-1">===</code>{' '}
              作为分页线，每段生成一张卡片。
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="page">显示页码</Label>
            <Switch
              id="page"
              checked={state.showPageNumbers}
              onCheckedChange={(v) => dispatch({ type: 'setShowPageNumbers', payload: v })}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="overflow">高度超出隐藏</Label>
            <Switch
              id="overflow"
              checked={!state.fullHeight && state.hideOverflow}
              disabled={state.fullHeight}
              onCheckedChange={(v) => dispatch({ type: 'setHideOverflow', payload: v })}
            />
          </div>
          {!state.fullHeight && !autoPagination && !state.hideOverflow && <p className="text-xs text-(--muted-foreground)">正文超出时卡片自动增高，预览区统一滚动。</p>}
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="lock">锁定 3:5</Label>
            <Switch
              id="lock"
              checked={state.lockRatio35}
              onCheckedChange={(v) => dispatch({ type: 'setLockRatio35', payload: v })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>宽</Label>
              <input
                type="number"
                className="flex h-9 w-full rounded-md border border-(--border) bg-transparent px-2 text-sm"
                value={state.cardWidth}
                onChange={(e) =>
                  dispatch({ type: 'setCardWidth', payload: Number(e.target.value) || 200 })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>高</Label>
              <input
                type="number"
                className="flex h-9 w-full rounded-md border border-(--border) bg-transparent px-2 text-sm"
                value={state.cardHeight}
                disabled={state.fullHeight}
                onChange={(e) =>
                  dispatch({ type: 'setCardHeight', payload: Number(e.target.value) || 200 })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => dispatch({ type: 'applyXhsPreset' })}>
              3:5 竖版
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => dispatch({ type: 'applySquarePreset' })}>
              1:1 方形
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => dispatch({ type: 'applyStoryPreset' })}>
              9:16 故事
            </Button>
          </div>
          <SliderField
            label="预览缩放"
            value={state.previewZoom}
            min={0.5} max={1} step={0.05}
            fmt={(v) => `${Math.round(v * 100)}%`}
            parse={(s) => { const n = parseFloat(s); return isNaN(n) ? null : Math.max(0.5, Math.min(1, n / 100)) }}
            presets={[0.7, 0.85, 1.0]}
            onChange={(v) => dispatch({ type: 'setPreviewZoom', payload: v })}
          />
        </PanelSection>

        {/* ── 署名（水印 + Logo） ── */}
        <PanelSection
          id="branding"
          title="署名"
          open={openSections.has('branding')}
          onToggle={() => toggle('branding')}
        >
          {/* 水印 */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-(--muted-foreground)">水印</span>
            <Switch
              id="watermark-enabled"
              checked={state.watermark.enabled}
              onCheckedChange={(v) =>
                dispatch({ type: 'patchWatermark', payload: { enabled: v } })
              }
            />
          </div>
          <div className={state.watermark.enabled ? 'space-y-3' : 'pointer-events-none space-y-3 opacity-50'}>
            <div className="space-y-1">
              <Label htmlFor="watermark-text">文字</Label>
              <input
                id="watermark-text"
                type="text"
                placeholder="@your_handle"
                className="flex h-9 w-full rounded-md border border-(--border) bg-transparent px-2 text-sm"
                value={state.watermark.text}
                onChange={(e) =>
                  dispatch({ type: 'patchWatermark', payload: { text: e.target.value } })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>位置</Label>
              <Select
                value={state.watermark.position}
                onValueChange={(v) =>
                  dispatch({ type: 'patchWatermark', payload: { position: v as never } })
                }>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="bottom-right">右下</SelectItem>
                  <SelectItem value="bottom-left">左下</SelectItem>
                  <SelectItem value="top-right">右上</SelectItem>
                  <SelectItem value="top-left">左上</SelectItem>
                  <SelectItem value="center">居中</SelectItem>
                  <SelectItem value="tile">平铺</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <ColorRow
              label="颜色"
              fallback="#1d4ed8"
              value={state.watermark.color}
              onChange={(v) => dispatch({ type: 'patchWatermark', payload: { color: v } })}
            />
            <SliderField
              label="不透明度"
              value={state.watermark.opacity}
              min={0.05} max={1} step={0.05}
              fmt={(v) => `${Math.round(v * 100)}%`}
              parse={(s) => { const n = parseFloat(s); return isNaN(n) ? null : Math.max(0.05, Math.min(1, n / 100)) }}
              presets={[0.1, 0.25, 0.5]}
              onChange={(v) => dispatch({ type: 'patchWatermark', payload: { opacity: v } })}
            />
            <SliderField
              label="字号"
              value={state.watermark.fontSize}
              min={10} max={48} step={1}
              fmt={(v) => `${Math.round(v)}px`}
              parse={(s) => { const n = parseInt(s); return isNaN(n) ? null : Math.max(10, Math.min(48, n)) }}
              presets={[12, 16, 24]}
              onChange={(v) => dispatch({ type: 'patchWatermark', payload: { fontSize: Math.round(v) } })}
            />
            <SliderField
              label="旋转"
              value={state.watermark.rotate}
              min={-90} max={90} step={5}
              fmt={(v) => `${Math.round(v)}°`}
              parse={(s) => { const n = parseInt(s); return isNaN(n) ? null : Math.max(-90, Math.min(90, n)) }}
              presets={[-30, 0, 30]}
              onChange={(v) => dispatch({ type: 'patchWatermark', payload: { rotate: Math.round(v) } })}
            />
            <p className="text-xs text-(--muted-foreground)">
              水印会随导出图一起渲染。颜色留空则跟随当前强调色。
            </p>
          </div>

          <div className="my-0.5 border-t border-(--border)/60" />

          {/* Logo */}
          <div className="text-xs font-semibold uppercase tracking-wide text-(--muted-foreground)">Logo / 头像</div>
          <input
            ref={logoFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleLogoUpload}
          />
          <div className="flex items-center gap-3">
            {state.logo.dataUrl ? (
              <img
                src={state.logo.dataUrl}
                alt="logo preview"
                className="size-12 shrink-0 rounded-md border border-(--border) object-cover"
              />
            ) : (
              <div className="flex size-12 shrink-0 items-center justify-center rounded-md border border-dashed border-(--border) text-(--muted-foreground)">
                <ImageIcon className="size-5" />
              </div>
            )}
            <div className="flex flex-1 flex-col gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="justify-start gap-2"
                onClick={() => logoFileRef.current?.click()}>
                <Upload className="size-4" />
                {state.logo.dataUrl ? '替换图片' : '上传图片'}
              </Button>
              {state.logo.dataUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="justify-start gap-2 text-(--muted-foreground)"
                  onClick={() => dispatch({ type: 'patchLogo', payload: { dataUrl: null } })}>
                  <Trash2 className="size-4" />
                  移除
                </Button>
              )}
            </div>
          </div>
          <div className={state.logo.dataUrl ? 'space-y-3' : 'pointer-events-none space-y-3 opacity-50'}>
            <div className="space-y-1.5">
              <Label>位置</Label>
              <Select
                value={state.logo.position}
                onValueChange={(v) =>
                  dispatch({ type: 'patchLogo', payload: { position: v as never } })
                }>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="top-right">右上</SelectItem>
                  <SelectItem value="top-left">左上</SelectItem>
                  <SelectItem value="bottom-right">右下</SelectItem>
                  <SelectItem value="bottom-left">左下</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <SliderField
              label="大小"
              value={state.logo.size}
              min={20} max={120} step={2}
              fmt={(v) => `${Math.round(v)}px`}
              parse={(s) => { const n = parseInt(s); return isNaN(n) ? null : Math.max(20, Math.min(120, n)) }}
              presets={[30, 40, 60]}
              onChange={(v) => dispatch({ type: 'patchLogo', payload: { size: Math.round(v) } })}
            />
            <SliderField
              label="圆角"
              value={state.logo.radius}
              min={0}
              max={Math.round(state.logo.size / 2)}
              step={1}
              fmt={(v) => v >= Math.round(state.logo.size / 2) ? '圆形' : `${Math.round(v)}px`}
              parse={(s) => {
                if (/圆/.test(s)) return Math.round(state.logo.size / 2)
                const n = parseInt(s)
                return isNaN(n) ? null : Math.max(0, Math.min(Math.round(state.logo.size / 2), n))
              }}
              onChange={(v) => dispatch({ type: 'patchLogo', payload: { radius: Math.round(v) } })}
            />
            <SliderField
              label="不透明度"
              value={state.logo.opacity}
              min={0.1} max={1} step={0.05}
              fmt={(v) => `${Math.round(v * 100)}%`}
              parse={(s) => { const n = parseFloat(s); return isNaN(n) ? null : Math.max(0.1, Math.min(1, n / 100)) }}
              presets={[0.5, 0.75, 1.0]}
              onChange={(v) => dispatch({ type: 'patchLogo', payload: { opacity: v } })}
            />
            <p className="text-xs text-(--muted-foreground)">
              建议使用方形 PNG / SVG，背景透明效果最好。圆角拉到最大变为圆形。
            </p>
          </div>
        </PanelSection>

      </div>
    </aside>
  )
}

type PanelSectionProps = {
  id: string
  title: string
  open: boolean
  onToggle: () => void
  accent?: boolean
  headerAction?: ReactNode
  children: ReactNode
}

function PanelSection({ id, title, open, onToggle, accent, headerAction, children }: PanelSectionProps) {
  return (
    <section
      className={cn(
        'rounded-md border bg-(--card-shell)/70',
        accent ? 'border-(--accent-ui)/40 bg-(--accent-ui)/5' : 'border-(--border)/80',
      )}
    >
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={id}
          className="flex flex-1 items-center justify-between px-3 py-2.5 text-left text-sm font-medium text-(--foreground)"
        >
          {title}
          <ChevronDown
            className={cn(
              'ml-2 size-3.5 shrink-0 text-(--muted-foreground) transition-transform duration-200',
              open && 'rotate-180',
            )}
          />
        </button>
        {headerAction && (
          <div
            className="pr-3"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {headerAction}
          </div>
        )}
      </div>
      <div
        id={id}
        className="grid transition-[grid-template-rows] duration-200 ease-in-out"
        style={{ gridTemplateRows: open ? '1fr' : '0fr' }}
      >
        <div className="overflow-hidden">
          <div className="space-y-3 px-3 pb-3">
            {children}
          </div>
        </div>
      </div>
    </section>
  )
}

type ColorRowProps = {
  label: string
  fallback: string
  value: string | null
  onChange: (v: string | null) => void
}

function ColorRow({ label, fallback, value, onChange }: ColorRowProps) {
  const isInherit = value == null
  const display = value ?? fallback
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <label
          className="relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-(--border)"
          style={{ background: display }}
          aria-label={`${label}：选择颜色`}>
          <input
            type="color"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={display}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
        <input
          type="text"
          inputMode="text"
          spellCheck={false}
          placeholder="跟随主题"
          className="flex h-8 flex-1 rounded-md border border-(--border) bg-transparent px-2 font-mono text-xs text-(--foreground) placeholder:text-(--muted-foreground)"
          value={isInherit ? '' : value!}
          onChange={(e) => {
            const v = e.target.value.trim()
            onChange(v ? v : null)
          }}
        />
        {!isInherit && (
          <button
            type="button"
            onClick={() => onChange(null)}
            title="跟随主题"
            aria-label={`${label}：恢复跟随主题`}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-(--border) text-(--muted-foreground) transition-colors hover:bg-(--accent-ui)/15 hover:text-(--accent-ui)">
            <RotateCcw className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}
