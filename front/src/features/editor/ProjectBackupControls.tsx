/** 导出和导入当前项目；导入先验证并写入本地，避免失败覆盖现有草稿。 */
import { useRef } from 'react'
import { saveAs } from 'file-saver'
import { toast } from 'sonner'
import { useEditor, useEditorViewBridge } from '@/state/EditorContext'
import type { EditorState } from '@/state/EditorContext'
import { encodeProject, decodeProject } from '@/state/projectBackup'
import { writeGuardedDraft } from '@/state/draftGuard'

export function ProjectBackupControls() {
  const { state, dispatch, corruptDraft } = useEditor()
  const { view } = useEditorViewBridge()
  const input = useRef<HTMLInputElement>(null)

  async function importFile(file: File) {
    try {
      if (corruptDraft !== null) throw new Error('请先下载损坏草稿备份并重置，再导入项目')
      if (file.size > 50 * 1024 * 1024) throw new Error('项目文件超过 50 MB')
      const editor = decodeProject(await file.text())
      if (!window.confirm('导入项目将替换当前草稿，请确认已备份当前内容。继续吗？')) return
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
    <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file) void importFile(file)
    }} />
  </div>
}
