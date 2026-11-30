/** 导出和导入当前项目；导入先验证并写入本地，避免失败覆盖现有草稿。 */
import { useEffect, useRef } from 'react'
import { saveAs } from 'file-saver'
import { toast } from 'sonner'
import { useEditor, useEditorViewBridge } from '@/state/EditorContext'
import type { EditorState } from '@/state/EditorContext'
import { encodeProject, decodeProject } from '@/state/projectBackup'
import { assertCurrentDraft, assertCurrentLibrary, initializeDraftGuard, writeGuardedDraft } from '@/state/draftGuard'
import { decodeWorkspace, encodeWorkspace, restoreWorkspace, setWorkspaceRestoring, WORKSPACE_KEYS, RECOVERY_KEY } from '@/state/workspaceBackup'

export function ProjectBackupControls() {
  const { state, dispatch, corruptDraft, getLocalEdit } = useEditor()
  const { view } = useEditorViewBridge()
  const input = useRef<HTMLInputElement>(null)
  const workspaceInput = useRef<HTMLInputElement>(null)
  const latestState = useRef(state)
  useEffect(() => { latestState.current = state }, [state])

  async function importWorkspace(file: File) {
    try {
      if (corruptDraft !== null) throw new Error('请先备份并处理损坏的草稿')
      if (file.size > 50 * 1024 * 1024) throw new Error('工作区文件超过 50 MB')
      assertCurrentDraft()
      assertCurrentLibrary()
      const capturedState = state
      const currentText = view?.state.doc.toString() ?? state.markdown
      const before = WORKSPACE_KEYS.map(key => localStorage.getItem(key))
      const data = decodeWorkspace(await file.text())
      if (!window.confirm('导入将替换全部文档、历史、样式预设、文案与 AI 模板。请确认已备份当前工作区；继续后页面将重新加载。')) return
      assertCurrentDraft()
      assertCurrentLibrary()
      if (latestState.current !== capturedState || (view?.state.doc.toString() ?? state.markdown) !== currentText || WORKSPACE_KEYS.some((key, index) => localStorage.getItem(key) !== before[index])) throw new Error('读取期间工作区发生变化，请重新导入')
      setWorkspaceRestoring(true)
      try { restoreWorkspace(localStorage, data, { ...capturedState, markdown: currentText }) } catch (error) {
        let pending = false
        try { pending = localStorage.getItem(RECOVERY_KEY) !== null } catch { /* 保留页面以便用户导出当前草稿。 */ }
        if (pending) { window.location.reload(); return }
        // 已成功回滚时重建检查基线，避免把本页未保存的草稿误判成外部修改。
        try {
          const saved = localStorage.getItem('md2card_editor_state')
          if (saved === before[0] || saved === JSON.stringify({ ...capturedState, markdown: currentText })) initializeDraftGuard(localStorage, 'md2card_editor_state')
        } catch { /* 存储不可用时保留原错误。 */ }
        setWorkspaceRestoring(false); throw error
      }
      window.location.reload()
    } catch (error) { toast.error(error instanceof Error ? error.message : '工作区导入失败') }
  }

  async function importFile(file: File) {
    try {
      if (corruptDraft !== null) throw new Error('请先下载损坏草稿备份并重置，再导入项目')
      if (file.size > 50 * 1024 * 1024) throw new Error('项目文件超过 50 MB')
      assertCurrentDraft(); assertCurrentLibrary()
      const capturedState = state
      const currentText = view?.state.doc.toString() ?? state.markdown
      const revision = getLocalEdit().revision
      const library = localStorage.getItem('md2card_document_library_v1')
      const editor = decodeProject(await file.text())
      const assertUnchanged = () => {
        assertCurrentDraft(); assertCurrentLibrary()
        if (latestState.current !== capturedState || getLocalEdit().revision !== revision || (view?.state.doc.toString() ?? state.markdown) !== currentText || localStorage.getItem('md2card_document_library_v1') !== library) throw new Error('读取期间工作区发生变化，请重新导入')
      }
      assertUnchanged()
      if (!window.confirm('导入项目将替换当前草稿，请确认已备份当前内容。继续吗？')) return
      assertUnchanged()
      // 先写入完整内容；配额不足时不会替换当前编辑器状态。
      writeGuardedDraft(localStorage, 'md2card_editor_state', JSON.stringify(editor))
      dispatch({ type: 'loadCloud', payload: editor as Partial<EditorState> })
      toast.success('项目已导入')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '项目导入失败')
    }
  }

  return <div className="flex flex-wrap gap-2">
    <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => {
      try {
        if (corruptDraft !== null) throw new Error('请先使用页面提示下载损坏的原始草稿')
        saveAs(new Blob([encodeProject({ ...state, markdown: view?.state.doc.toString() ?? state.markdown })], { type: 'application/json;charset=utf-8' }), 'md2card-project.json')
      } catch (error) { toast.error(error instanceof Error ? error.message : '项目导出失败') }
    }}>备份项目</button>
    <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => input.current?.click()}>导入项目</button>
    <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => {
      try {
        if (corruptDraft !== null) throw new Error('请先下载损坏草稿的原始备份')
        assertCurrentDraft(); assertCurrentLibrary()
        saveAs(new Blob([encodeWorkspace(localStorage, { ...state, markdown: view?.state.doc.toString() ?? state.markdown })], { type: 'application/json;charset=utf-8' }), 'md2card-workspace.json')
      } catch (error) { toast.error(error instanceof Error ? error.message : '工作区备份失败') }
    }}>备份全部文档</button>
    <button type="button" className="rounded border px-2 py-1 text-xs" onClick={() => workspaceInput.current?.click()}>恢复全部文档</button>
    <input ref={workspaceInput} type="file" accept=".json,application/json" className="hidden" aria-label="选择工作区备份" onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file) void importWorkspace(file)
    }} />
    <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file) void importFile(file)
    }} />
  </div>
}
