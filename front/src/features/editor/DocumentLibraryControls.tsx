/** 管理本地文档及手动快照，存储失败时保留当前编辑状态。 */
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { saveAs } from 'file-saver'
import { useEditor, useEditorViewBridge, initialEditorState } from '@/state/EditorContext'
import type { EditorState } from '@/state/EditorContext'
import { isValidEditorPayload } from '@/state/validateEditorPayload'
import { initialLibrary, switchDocument, duplicateDocument, addHistory, restoreHistory, deleteDocument, addAutomaticHistory } from '@/state/documentLibrary'
import type { DocumentLibrary, StoredEditor } from '@/state/documentLibrary'
import { initializeLibraryGuard, writeGuardedDraft } from '@/state/draftGuard'

const KEY = 'md2card_document_library_v1'
function readLibrary(state: EditorState): { value: DocumentLibrary; error: boolean } {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { value: initialLibrary(state, 'initial'), error: false }
    const value = JSON.parse(raw) as DocumentLibrary
    if (value.version !== 1 || !Array.isArray(value.documents) || !value.documents.some(doc => doc.id === value.activeId) ||
      value.documents.some(doc => typeof doc.id !== 'string' || typeof doc.name !== 'string' || !isValidEditorPayload(doc.editor) || typeof doc.editor.markdown !== 'string' || !Array.isArray(doc.history) || doc.history.some(snapshot => !snapshot || !Number.isFinite(snapshot.timestamp) || !isValidEditorPayload(snapshot.editor) || typeof snapshot.editor.markdown !== 'string'))) throw new Error('文档库格式无效')
    return { value, error: false }
  } catch { return { value: initialLibrary(state, 'initial'), error: true } }
}

export function DocumentLibraryControls() {
  const { state, dispatch, corruptDraft } = useEditor()
  const { view } = useEditorViewBridge()
  const current = () => ({ ...state, markdown: view?.state.doc.toString() ?? state.markdown })
  const [initial] = useState(() => readLibrary(state))
  const [libraryGuard] = useState(() => ({ current: (() => { try { return initializeLibraryGuard(localStorage, KEY) } catch { return null } })() }))
  const [library, setLibrary] = useState(initial.value)
  const [libraryError, setLibraryError] = useState(initial.error)
  const [historyPreview, setHistoryPreview] = useState<{ docId: string; snapshot: DocumentLibrary['documents'][number]['history'][number] } | null>(null)
  const active = library.documents.find(doc => doc.id === library.activeId)

  function save(next: DocumentLibrary, editor?: StoredEditor) {
    if (libraryError || corruptDraft !== null) { toast.error('本地数据无法读取，请先备份并恢复'); return }
    let before: string | null = null
    let libraryWritten = false
    try {
      before = localStorage.getItem(KEY)
      if (!libraryGuard.current) throw new Error('本地文档库不可用')
      libraryGuard.current.write(JSON.stringify(next))
      libraryWritten = true
      if (editor) writeGuardedDraft(localStorage, 'md2card_editor_state', JSON.stringify(editor))
      setLibrary(next)
      if (editor) dispatch({ type: 'loadCloud', payload: editor as Partial<EditorState> })
    } catch (error) {
      try { if (libraryWritten) { if (before === null) libraryGuard.current?.remove(); else libraryGuard.current?.write(before) } } catch { /* 保留其他页面的新数据。 */ }
      toast.error(error instanceof Error && error.message.includes('其他标签页') ? error.message : '本地存储失败，文档未切换；请导出备份并检查存储空间')
    }
  }

  // 使用最新文档和守卫；五分钟内没有新编辑时生成有限快照。
  const automaticSnapshot = useRef<() => void>(() => {})
  useEffect(() => {
    automaticSnapshot.current = () => {
      if (libraryError || corruptDraft !== null) return
      const next = addAutomaticHistory(library, current(), Date.now())
      if (next !== library) save(next)
    }
  })
  useEffect(() => {
    const timer = window.setTimeout(() => automaticSnapshot.current(), 5 * 60 * 1000)
    return () => window.clearTimeout(timer)
  }, [state.markdown, library.activeId])

  function switchTo(id: string) {
    if (id === library.activeId) return
    try { const result = switchDocument(library, id, current()); save(result.library, result.editor) }
    catch { toast.error('文档不存在') }
  }

  function create(copy: boolean) {
    const name = window.prompt(copy ? '输入副本文档名称' : '输入新文档名称')?.trim()
    if (!name) return
    const editor = current()
    const saved = { ...library, documents: library.documents.map(doc => doc.id === library.activeId ? { ...doc, editor } : doc) }
    const id = crypto.randomUUID()
    const next = duplicateDocument(saved, id, name.slice(0, 100))
    if (!copy) next.documents[next.documents.length - 1]!.editor = { ...initialEditorState, markdown: '' }
    const result = switchDocument(next, id, editor)
    save(result.library, result.editor)
  }

  if (libraryError) return <div data-library-recovery role="alert" className="space-y-2 rounded border border-amber-500 p-2 text-xs">
    <p>文档库无法读取。请先备份原始数据，再恢复或重新读取。</p>
    <button type="button" data-library-backup className="underline mr-3" onClick={() => {
      try {
        const raw = localStorage.getItem(KEY)
        if (raw === null) throw new Error('没有可备份的文档库数据')
        saveAs(new Blob([raw], { type: 'application/json;charset=utf-8' }), 'md2card-library-damaged.json')
      } catch (error) { toast.error(error instanceof Error ? error.message : '备份失败') }
    }}>下载损坏的文档库</button>
    <button type="button" className="underline mr-3" onClick={() => {
      const result = readLibrary(state)
      if (result.error) { toast.error('文档库仍无法读取'); return }
      try { libraryGuard.current = initializeLibraryGuard(localStorage, KEY) } catch { toast.error('文档库仍无法读取'); return }
      setLibrary(result.value); setLibraryError(false)
    }}>重新读取</button>
    <button type="button" data-library-reset className="underline" onClick={() => {
      if (!window.confirm('重建文档库会替换损坏数据，请确认已下载备份。继续吗？')) return
      try {
        const next = initialLibrary(current(), 'initial')
        if (!libraryGuard.current) throw new Error('文档库不可用')
        libraryGuard.current.write(JSON.stringify(next)); setLibrary(next); setLibraryError(false)
      } catch { toast.error('文档库恢复失败，请检查存储空间') }
    }}>重建文档库</button>
  </div>

  return <div className="space-y-2 rounded border p-2 text-xs">
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="local-documents">文档</label>
      <select id="local-documents" value={library.activeId} onChange={event => switchTo(event.target.value)} className="max-w-40 rounded border bg-transparent p-1">
        {library.documents.map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
      </select>
      <button type="button" className="underline" onClick={() => create(false)}>新建</button>
      <button type="button" className="underline" onClick={() => create(true)}>复制</button>
      <button type="button" className="underline" onClick={() => {
        const name = window.prompt('输入文档名称', active?.name)?.trim()
        if (name) save({ ...library, documents: library.documents.map(doc => doc.id === library.activeId ? { ...doc, name: name.slice(0, 100), editor: current() } : doc) })
      }}>重命名</button>
      <button type="button" className="underline" disabled={library.documents.length < 2} onClick={() => {
        if (!window.confirm(`删除文档“${active?.name ?? ''}”及其历史版本？此操作不可撤销。`)) return
        try { const result = deleteDocument(library); save(result.library, result.editor) }
        catch (error) { toast.error(error instanceof Error ? error.message : '删除失败') }
      }}>删除</button>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="underline" onClick={() => save(addHistory(library, current(), Date.now()))}>保存历史版本</button>
      <select aria-label="恢复历史版本" value={historyPreview?.docId === library.activeId && active?.history.includes(historyPreview.snapshot) ? String(active.history.indexOf(historyPreview.snapshot) + 1) : ''} onChange={event => {
        const snapshot = active?.history[Number(event.target.value) - 1]
        setHistoryPreview(snapshot ? { docId: library.activeId, snapshot } : null)
      }} className="max-w-44 rounded border bg-transparent p-1">
        <option value="">选择历史版本</option>
        {active?.history.map((item, index) => <option key={`${item.timestamp}-${index}`} value={index + 1}>{new Date(item.timestamp).toLocaleString()}</option>)}
      </select>
    </div>
    {historyPreview?.docId === library.activeId && active?.history.includes(historyPreview.snapshot) && <div className="space-y-2">
      <label className="block">当前正文<textarea aria-label="当前正文对照" readOnly value={view?.state.doc.toString() ?? state.markdown} className="mt-1 h-24 w-full resize-y rounded border bg-transparent p-1" /></label>
      <label className="block">历史正文<textarea aria-label="历史正文对照" readOnly value={historyPreview.snapshot.editor.markdown} className="mt-1 h-24 w-full resize-y rounded border bg-transparent p-1" /></label>
      <button type="button" className="rounded border px-2 py-1" onClick={() => {
        const index = active.history.indexOf(historyPreview.snapshot)
        if (index < 0) { toast.error('历史版本已变化，请重新选择'); return }
        if (!window.confirm('恢复历史版本会替换当前内容，继续吗？')) return
        try { const result = restoreHistory(library, index, current(), Date.now()); save(result.library, result.editor); setHistoryPreview(null) }
        catch { toast.error('历史版本不存在') }
      }}>恢复选中版本</button>
    </div>}
  </div>
}
