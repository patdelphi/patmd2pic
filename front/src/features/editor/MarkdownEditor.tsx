import CodeMirror, { ExternalChange } from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { oneDark } from '@codemirror/theme-one-dark'
import { EditorView } from '@codemirror/view'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useEditor, useEditorViewBridge } from '@/state/EditorContext'
import { splitMarkdown } from '@/features/preview/splitMarkdown'
import { sameMarkdownContent } from '@/features/preview/sameMarkdownContent'
import { lightEditorTheme } from '@/editor/editorTheme'
import { markdownShortcutsExtension } from '@/editor/markdownShortcuts'
import { MarkdownToolbar } from '@/features/editor/MarkdownToolbar'
import { imageFileToMarkdown } from '@/features/editor/imageImport'
import { isImageTargetUnchanged } from '@/features/editor/imageTarget'
import { cn } from '@/lib/utils'
import { saveDraft } from '@/state/saveDraft'
import { documentOutline } from '@/features/editor/documentOutline'
import { isWorkspaceRestoring } from '@/state/workspaceBackup'
import { hasWorkspaceLease } from '@/state/workspaceLease'

const IMAGE_SIZE_WARN = 500 * 1024

const imagePasteExtension = EditorView.domEventHandlers({
  paste(event, view) {
    const files = event.clipboardData?.files
    if (!files?.length) return false
    const imageFile = Array.from(files).find((f) => f.type.startsWith('image/'))
    if (!imageFile) return false
    event.preventDefault()
    if (imageFile.size > IMAGE_SIZE_WARN) {
      toast.warning('图片较大，嵌入后会增加文件体积，建议使用图床链接代替')
    }
    const doc = view.state.doc
    const selection = view.state.selection.main
    const target = { doc: doc.toString(), from: selection.from, to: selection.to }
    void imageFileToMarkdown(imageFile).then((markdown) => {
      const current = view.state.selection.main
      if (view.state.doc !== doc || !isImageTargetUnchanged(target, { doc: view.state.doc.toString(), from: current.from, to: current.to })) throw new Error('图片处理期间文档或光标已变化，请重新插入')
      view.dispatch(view.state.replaceSelection(markdown))
    }).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : '图片读取失败')
    })
    return true
  },
})

export function MarkdownEditor() {
  const { state, dispatch, markLocalEdit, getLocalEdit, corruptDraft } = useEditor()
  const { view, setView } = useEditorViewBridge()
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [lineWrap, setLineWrap] = useState(() => {
    try { return localStorage.getItem('md2card_editor_line_wrap') !== 'false' } catch { return true }
  })
  const [outlineOpen, setOutlineOpen] = useState(false)
  const headings = useMemo(() => outlineOpen ? documentOutline(state.markdown) : [], [outlineOpen, state.markdown])
  const [localStats, setLocalStats] = useState(() => ({
    chars: state.markdown.replace(/\s/g, '').length,
    lines: state.markdown ? state.markdown.split('\n').length : 0,
    cards: splitMarkdown(state.markdown).length,
  }))

  const extensions = useMemo(
    () => [markdown(), imagePasteExtension, markdownShortcutsExtension, ...(lineWrap ? [EditorView.lineWrapping] : [])],
    [lineWrap],
  )
  const themeExt = state.appTheme === 'dark' ? oneDark : lightEditorTheme

  // Push external state changes (reset, share-URL load) into the uncontrolled editor.
  // Compare against the editor's actual content to avoid spurious updates during typing.
  useEffect(() => {
    if (!view) return
    if (sameMarkdownContent(view.state.doc.toString(), state.markdown)) return
    if (timerRef.current) clearTimeout(timerRef.current)
    queueMicrotask(() => {
      setLocalStats({
        chars: state.markdown.replace(/\s/g, '').length,
        lines: state.markdown ? state.markdown.split('\n').length : 0,
        cards: splitMarkdown(state.markdown).length,
      })
    })
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: state.markdown },
      // 外部草稿恢复不应触发编辑回调或覆盖云端版本。
      annotations: ExternalChange.of(true),
    })
  }, [state.markdown, view])

  // 切换路由或布局卸载编辑器时，提交防抖期间尚未同步的正文。
  useEffect(() => () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
      if (view) dispatch({ type: 'setMarkdown', payload: view.state.doc.toString() })
    }
  }, [view, dispatch])

  // 页面退出或切到后台时同步保存编辑器当前值，不等待防抖计时器。
  useEffect(() => {
    if (!view) return
    const flush = () => {
      if (isWorkspaceRestoring()) return true
      if (corruptDraft !== null) return getLocalEdit().revision === 0
      try {
        saveDraft(localStorage, 'md2card_editor_state', 'md2card_editor_ts',
          { ...state, markdown: view.state.doc.toString() }, getLocalEdit().timestamp)
        return true
      } catch (error) {
        toast.error(error instanceof Error && error.message.includes('其他标签页') ? error.message : '草稿未能保存，请检查存储空间并导出备份')
        return false
      }
    }
    const onHide = () => { flush() }
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }
    const onBeforeUnload = (event: BeforeUnloadEvent) => { if (!flush()) event.preventDefault() }
    const onRouteReload = (event: Event) => {
      if (!hasWorkspaceLease() && getLocalEdit().revision === 0) return
      if (!flush() && !window.confirm('当前页面的内容无法保存。请先导出 Markdown，仍要离开吗？')) event.preventDefault()
    }
    window.addEventListener('pagehide', onHide)
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('md2card-before-route-reload', onRouteReload)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('md2card-before-route-reload', onRouteReload)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [view, state, corruptDraft, getLocalEdit])

  const handleChange = useCallback(
    (v: string) => {
      markLocalEdit()
      setLocalStats({
        chars: v.replace(/\s/g, '').length,
        lines: v ? v.split('\n').length : 0,
        cards: splitMarkdown(v).length,
      })
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        dispatch({ type: 'setMarkdown', payload: v })
      }, 150)
    },
    [dispatch, markLocalEdit],
  )

  return (
    <div
      className={cn(
        'app-panel flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
      )}
    >
      <MarkdownToolbar />
      {outlineOpen && <nav aria-label="文档大纲" className="max-h-40 shrink-0 overflow-auto border-b border-(--border) px-3 py-2 text-xs">
        {headings.length ? headings.map((heading, index) => <button key={`${heading.from}-${index}`} type="button" className="block w-full truncate rounded py-1 text-left hover:bg-(--border)/40" style={{ paddingLeft: `${(heading.level - 1) * 12}px` }} onClick={() => {
          if (!view) return
          view.dispatch({ selection: { anchor: Math.min(heading.from, view.state.doc.length) }, effects: EditorView.scrollIntoView(Math.min(heading.from, view.state.doc.length), { y: 'center' }) })
          view.focus()
        }}>{heading.title}</button>) : <span>暂无标题</span>}
      </nav>}
      <div className="flex min-h-[280px] flex-1 flex-col overflow-hidden md:min-h-0">
        <CodeMirror
          defaultValue={state.markdown}
          height="100%"
          className="h-full min-h-0 flex-1"
          theme={themeExt}
          extensions={extensions}
          onChange={handleChange}
          onCreateEditor={(v) => setView(v)}
        />
      </div>
      <div className="app-panel-titlebar flex shrink-0 items-center gap-3 border-t border-[var(--border)] px-3 py-1.5 text-[11px] text-[var(--muted-foreground)]">
        <button type="button" aria-label="切换文档大纲" aria-expanded={outlineOpen} onClick={() => setOutlineOpen(open => !open)}>大纲</button>
        <label className="flex shrink-0 items-center gap-1">
          <input type="checkbox" aria-label="编辑器自动换行" checked={lineWrap} onChange={(event) => {
            const enabled = event.target.checked
            setLineWrap(enabled)
            try { localStorage.setItem('md2card_editor_line_wrap', String(enabled)) } catch { /* 存储不可用时仅保留当前会话设置。 */ }
          }} />自动换行
        </label>
        {!state.splitMode && localStats.cards > 1 && (
          <button
            type="button"
            className="mr-auto rounded border border-amber-500/30 bg-amber-500/8 px-1.5 py-0.5 text-amber-600 transition-colors hover:bg-amber-500/15 dark:text-amber-400"
            onClick={() => dispatch({ type: 'setSplitMode', payload: true })}
          >
            检测到 === 分页线，点击启用多卡片模式
          </button>
        )}
        {state.splitMode && localStats.cards > 1 && (
          <span className="ml-auto text-(--accent-ui)">{localStats.cards} 张卡片</span>
        )}
        <span className={state.splitMode && localStats.cards > 1 ? '' : 'ml-auto'}>{localStats.chars} 字</span>
        <span>{localStats.lines} 行</span>
      </div>
    </div>
  )
}
