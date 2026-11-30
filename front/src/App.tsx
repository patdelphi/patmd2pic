import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BookOpen, Check, Eye, FileEdit, LogOut, Moon, RotateCcw, Settings2, Sun } from 'lucide-react'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { Toaster, toast } from 'sonner'
import { saveAs } from 'file-saver'
import { BrandMark } from '@/components/BrandMark'
import {
  EditorProvider,
  EditorViewBridge,
  useEditor,
  useEditorViewBridge,
} from '@/state/EditorContext'
import { MarkdownEditor } from '@/features/editor/MarkdownEditor'
import { CardPreview } from '@/features/preview/CardPreview'
import { BottomPanel } from '@/features/settings/BottomPanel'
import { DocsPage } from '@/pages/DocsPage'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { cn } from '@/lib/utils'
import { trackPageView } from '@/lib/analytics'
import { requireLocalSession } from '@/state/localSession'
import { editorSplitRatio } from '@/features/editor/editorSplitRatio'
import { writeGuardedDraft } from '@/state/draftGuard'
import { hasWorkspaceLease } from '@/state/workspaceLease'
import { setWorkspaceRestoring } from '@/state/workspaceBackup'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

function useHash() {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const handler = () => setHash(window.location.hash)
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])
  return hash
}

function SaveIndicator() {
  const { savedAt, corruptDraft } = useEditor()
  if (corruptDraft !== null) return null

  if (!savedAt) return null
  return (
    <span className="hidden items-center gap-1 text-xs text-(--muted-foreground) sm:flex">
      <Check className="size-3 text-green-500" />
      已自动保存
    </span>
  )
}

function CorruptDraftWarning() {
  const { corruptDraft } = useEditor()
  if (corruptDraft === null) return null
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-xs text-amber-600">
      <span>本地草稿无法读取，自动保存已暂停。可下载备份后使用重置恢复。</span>
      <button type="button" className="underline" onClick={() => {
        const backup = `\uFEFF${JSON.stringify({ raw: corruptDraft }, null, 2).replace(/\n/g, '\r\n')}`
        saveAs(new Blob([backup], { type: 'application/json;charset=utf-8' }), 'md2card-draft-backup.json')
      }}>下载原始草稿</button>
    </div>
  )
}

function useDocumentTitle() {
  const { state } = useEditor()
  useEffect(() => {
    const h1 = /^#\s+(.+)$/m.exec(state.markdown)?.[1]?.trim()
    document.title = h1 ? `${h1} — MD2Card` : 'MD2Card'
    return () => { document.title = 'MD2Card' }
  }, [state.markdown])
}

type MobileTab = 'editor' | 'preview' | 'settings'

function AppLayout() {
  // 编辑器只滚动内部面板，防止页面滚动条改变整个工作区宽度。
  useLayoutEffect(() => {
    document.documentElement.classList.add('editor-workspace')
    return () => document.documentElement.classList.remove('editor-workspace')
  }, [])
  useDocumentTitle()
  const { state, dispatch, resetToDefault, corruptDraft, getLocalEdit } = useEditor()
  const { view } = useEditorViewBridge()
  const cardRefs = useRef<(HTMLDivElement | null)[]>([])
  const workspaceRef = useRef<HTMLElement>(null)
  const [editorRatio, setEditorRatio] = useState(() => {
    try {
      const value = Number(localStorage.getItem('md2card_editor_split_ratio'))
      return Number.isFinite(value) && value >= 0.1 && value <= 0.9 ? value : 0.5
    } catch { return 0.5 }
  })
  const { autoPagination, splitHeadings } = state
  const setAutoPagination = (value: boolean) => dispatch({ type: 'setAutoPagination', payload: value })
  const setSplitHeadings = (value: boolean) => dispatch({ type: 'setSplitHeadings', payload: value })
  const [paginationStatus, setPaginationStatus] = useState({ pending: false, count: 0, error: false, oversize: false })
  const [dialog, setDialog] = useState<'reset' | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  const isMobile = useMediaQuery('(max-width: 1023px)')
  const [mobileTab, setMobileTab] = useState<MobileTab>('editor')

  // 根据实际两个面板的尺寸计算比例，控制面板宽度不参与拖动。
  function moveDivider(clientX: number) {
    const main = workspaceRef.current
    if (!main) return
    const editor = main.children[0]?.getBoundingClientRect()
    const divider = main.children[1]?.getBoundingClientRect()
    const preview = main.children[2]?.getBoundingClientRect()
    if (!editor || !divider || !preview) return
    const available = editor.width + preview.width
    setEditorRatio(editorSplitRatio(editor.width + clientX - (divider.left + divider.width / 2), 0, available))
  }

  useEffect(() => {
    try { localStorage.setItem('md2card_editor_split_ratio', String(editorRatio)) } catch { /* 存储不可用时仅保留当前会话设置。 */ }
  }, [editorRatio])

  function handleResetConfirm() {
    setDialog(null)
    resetToDefault()
  }

  return (
    <div
      className={cn(
        'flex h-dvh flex-col overflow-hidden bg-(--background) text-(--foreground)',
        state.appTheme === 'dark' && 'dark',
      )} inert={loggingOut} aria-busy={loggingOut}>
      <header className="app-chrome-header sticky top-0 z-20 shrink-0">
        <div className="flex w-full items-center gap-6 px-3 py-3 md:px-5">
          <a
            href="#/"
            className="flex shrink-0 items-center gap-2.5 transition-opacity hover:opacity-90"
            aria-label="MD2Card 首页">
            <BrandMark />
            <span className="text-[15px] font-semibold tracking-tight text-(--foreground)">
              MD2Card
            </span>
          </a>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <SaveIndicator />
            <a
              href="https://github.com/patdelphi/patmd2pic"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-(--border) bg-(--card-shell)/70 px-2.5 text-sm text-(--muted-foreground) transition-colors hover:border-(--accent-ui)/30 hover:bg-(--surface-wash) hover:text-(--foreground)"
            >
              <svg className="size-3.5" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.36c-2.23.48-2.7-.94-2.7-.94-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.22.82 1.22.82.71 1.21 1.87.86 2.33.66.07-.52.28-.86.51-1.06-1.78-.2-3.64-.89-3.64-3.95 0-.88.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.6 7.6 0 0 1 8 3.69c.68 0 1.36.09 2 .27 1.53-1.03 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.37c0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" /></svg>
              <span className="hidden sm:inline">GitHub</span>
            </a>
            <a
              href="#/docs"
              className="hidden h-8 items-center gap-1.5 rounded-md border border-(--border) bg-(--card-shell)/70 px-2.5 text-sm text-(--muted-foreground) transition-colors hover:border-(--accent-ui)/30 hover:bg-(--surface-wash) hover:text-(--foreground) sm:inline-flex"
            >
              <BookOpen className="size-3.5" />
              文档
            </a>
            <button
              type="button"
              title={
                state.appTheme === 'dark' ? '切换到亮色模式' : '切换到暗色模式'
              }
              onClick={() =>
                dispatch({
                  type: 'setAppTheme',
                  payload: state.appTheme === 'dark' ? 'light' : 'dark',
                })
              }
              className="inline-flex size-8 items-center justify-center rounded-md border border-(--border) bg-(--card-shell)/70 text-(--muted-foreground) transition-colors hover:border-(--accent-ui)/30 hover:bg-(--surface-wash) hover:text-(--foreground)">
              {state.appTheme === 'dark' ? (
                <Sun className="size-3.5" />
              ) : (
                <Moon className="size-3.5" />
              )}
            </button>
            <button type="button" title="退出授权登录" aria-label="退出授权登录" onClick={() => {
              void (async () => {
                if ((!hasWorkspaceLease() || corruptDraft !== null) && getLocalEdit().revision > 0 && !window.confirm('当前页面的修改尚未保存。请先导出 Markdown，仍要退出吗？')) return
                setLoggingOut(true)
                try {
                  // 退出前保存编辑器中尚未进入防抖队列的正文。
                  if (hasWorkspaceLease()) {
                    if (corruptDraft === null) writeGuardedDraft(localStorage, 'md2card_editor_state', JSON.stringify({ ...state, markdown: view?.state.doc.toString() ?? state.markdown }))
                  }
                  const controller = new AbortController()
                  const timeout = window.setTimeout(() => controller.abort(), 15000)
                  let response: Response
                  try { response = await fetch('/api/local-auth/logout', { method: 'POST', credentials: 'same-origin', signal: controller.signal }) }
                  catch (error) { if (controller.signal.aborted) throw new Error('退出请求超时，请重试'); throw error }
                  finally { window.clearTimeout(timeout) }
                  if (!response.ok) throw new Error('退出失败')
                  setWorkspaceRestoring(true)
                  window.location.reload()
                } catch (error) { setLoggingOut(false); toast.error(error instanceof Error ? error.message : '退出失败') }
              })()
            }} className="inline-flex size-8 items-center justify-center rounded-md border border-(--border) bg-(--card-shell)/70 text-(--muted-foreground)">
              <LogOut className="size-3.5" />
            </button>
            <button
              type="button"
              title="恢复默认设置（清除已保存的草稿和配置）"
              onClick={() => setDialog('reset')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-(--border) bg-(--card-shell)/70 px-2.5 text-sm text-(--muted-foreground) transition-colors hover:border-(--accent-ui)/30 hover:bg-(--surface-wash) hover:text-(--foreground)">
              <RotateCcw className="size-3.5" />
              <span className="hidden sm:inline">重置</span>
            </button>

          </div>
        </div>
      </header>
      <CorruptDraftWarning />

      <main ref={workspaceRef} className={cn('flex min-h-0 flex-1 flex-col gap-3 bg-[radial-gradient(circle_at_18%_8%,rgba(255,92,40,0.06),transparent_34%),radial-gradient(circle_at_82%_92%,rgba(232,179,58,0.05),transparent_42%)] p-3', !isMobile && 'md:grid md:gap-4 md:p-5')} style={!isMobile ? { gridTemplateColumns: `minmax(0, ${editorRatio}fr) 8px minmax(0, ${1 - editorRatio}fr) 340px` } : undefined}>
        {isMobile ? (
          <>
            <div className={cn('flex min-h-0 flex-1', mobileTab === 'editor' ? '' : 'hidden')}>
              <MarkdownEditor />
            </div>
            <div
              className={cn('flex min-h-0 flex-1', mobileTab !== 'preview' && 'pointer-events-none fixed top-0 h-dvh w-full')}
              style={mobileTab !== 'preview' ? { left: '-100000px' } : undefined}
              aria-hidden={mobileTab !== 'preview'}
              inert={mobileTab !== 'preview'}
            >
              <CardPreview cardRefs={cardRefs} autoPagination={autoPagination} splitHeadings={splitHeadings} onPaginationStatus={setPaginationStatus} />
            </div>
            <div className={cn('flex min-h-0 flex-1 [&>aside]:!w-full', mobileTab === 'settings' ? '' : 'hidden')}>
              <BottomPanel cardRefs={cardRefs} autoPagination={autoPagination} setAutoPagination={setAutoPagination} splitHeadings={splitHeadings} setSplitHeadings={setSplitHeadings} paginationStatus={paginationStatus} />
            </div>
          </>
        ) : (
          <>
            <MarkdownEditor />
            <div role="separator" aria-label="调整编辑区和预览区宽度" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(editorRatio * 100)} tabIndex={0}
              className="group flex h-full touch-none cursor-col-resize items-center justify-center rounded outline-none focus-visible:ring-2 focus-visible:ring-(--accent-ui)"
              onPointerDown={(event) => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId) }}
              onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) moveDivider(event.clientX) }}
              onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}
              onDoubleClick={() => setEditorRatio(0.5)}
              onKeyDown={(event) => { if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return; event.preventDefault(); const bounds = event.currentTarget.getBoundingClientRect(); moveDivider(bounds.left + bounds.width / 2 + (event.key === 'ArrowLeft' ? -24 : 24)) }}>
              <span className="h-12 w-1 rounded-full bg-(--border) transition-colors group-hover:bg-(--accent-ui) group-focus-visible:bg-(--accent-ui)" />
            </div>
            <CardPreview cardRefs={cardRefs} autoPagination={autoPagination} splitHeadings={splitHeadings} onPaginationStatus={setPaginationStatus} />
            <BottomPanel cardRefs={cardRefs} autoPagination={autoPagination} setAutoPagination={setAutoPagination} splitHeadings={splitHeadings} setSplitHeadings={setSplitHeadings} paginationStatus={paginationStatus} />
          </>
        )}
      </main>

      {isMobile && (
        <nav
          className="grid shrink-0 grid-cols-3 border-t border-(--border) bg-(--card-shell)/95 backdrop-blur supports-[backdrop-filter]:bg-(--card-shell)/80"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {(
            [
              { id: 'editor', label: '编辑', Icon: FileEdit },
              { id: 'preview', label: '预览', Icon: Eye },
              { id: 'settings', label: '设置', Icon: Settings2 },
            ] as { id: MobileTab; label: string; Icon: typeof FileEdit }[]
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMobileTab(id)}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors',
                mobileTab === id
                  ? 'text-(--accent-ui)'
                  : 'text-(--muted-foreground) hover:text-(--foreground)',
              )}
              aria-pressed={mobileTab === id}>
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </nav>
      )}

      <Dialog
        open={dialog === 'reset'}
        onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>确认重置</DialogTitle>
            <DialogDescription className="pt-1">
              将清除所有内容和配置，恢复到默认状态。此操作无法撤销。
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setDialog(null)}>
              取消
            </Button>
            <Button size="sm" onClick={handleResetConfirm}>
              确认重置
            </Button>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  )
}

function AppRouter() {
  const hash = useHash()

  useEffect(() => {
    trackPageView(hash || '#/')
  }, [hash])

  if (hash === '#/docs') return <DocsPage />
  // 根地址及旧首页入口统一显示编辑器。
  return <EditorProvider><EditorViewBridge><AppLayout /><AppToaster /></EditorViewBridge></EditorProvider>
}

export default function App() {
  return (
    <ErrorBoundary>
      <SessionGuard>
        <AppRouter />
      </SessionGuard>
    </ErrorBoundary>
  )
}

function AppToaster() {
  const { state } = useEditor()
  // 弹窗通过 Portal 挂载到 body，主题必须同时作用于页面根节点。
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', state.appTheme === 'dark')
    return () => document.documentElement.classList.remove('dark')
  }, [state.appTheme])
  return <Toaster theme={state.appTheme} richColors position="bottom-right" />
}

// 会话失效时锁住现有界面，保留未保存的编辑状态。
function SessionGuard({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(false)
  const retry = useRef<() => void>(() => {})
  useEffect(() => {
    let active = true
    let sequence = 0
    const lock = () => { sequence++; if (active) setLocked(true) }
    const check = () => {
      if (document.visibilityState !== 'visible') return
      const current = ++sequence
      void requireLocalSession().then(() => { if (active && current === sequence) setLocked(false) }).catch(() => { if (active && current === sequence) setLocked(true) })
    }
    retry.current = check
    window.addEventListener('md2card-session-expired', lock)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    const timer = window.setInterval(check, 15000)
    check()
    return () => { active = false; retry.current = () => {}; clearInterval(timer); window.removeEventListener('md2card-session-expired', lock); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check) }
  }, [])
  return <>
    <div style={{ display: 'contents' }} inert={locked} aria-hidden={locked}>{children}</div>
    {locked && <div role="alert" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-(--background) p-6 text-center text-(--foreground)">
      <p>授权已失效或本地服务不可用，请重新登录。</p>
      <p>请在新标签页重新登录，然后返回此页重试；当前编辑内容会保留。</p>
      <a href="/#/app" target="_blank" rel="noreferrer" className="rounded border px-4 py-2">打开登录页面</a>
      <button type="button" data-retry-session className="rounded border px-4 py-2" onClick={() => retry.current()}>重试授权</button>
    </div>}
  </>
}
