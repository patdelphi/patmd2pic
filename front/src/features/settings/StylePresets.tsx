/** 保存和应用浏览器本地的卡片样式预设。 */
import { useState } from 'react'
import { toast } from 'sonner'
import { useEditor, useEditorViewBridge } from '@/state/EditorContext'
import type { EditorState } from '@/state/EditorContext'
import { isValidEditorPayload } from '@/state/validateEditorPayload'
import { createStylePreset } from '@/state/stylePreset'

type Preset = { id: string; name: string; style: Record<string, unknown> }
const KEY = 'md2card_style_presets_v1'
export function StylePresets() {
  const { state, dispatch } = useEditor()
  const { view } = useEditorViewBridge()
  const [initial] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY)
      const items: unknown = raw ? JSON.parse(raw) : []
      if (!Array.isArray(items) || items.some(item => !item || typeof item.id !== 'string' || typeof item.name !== 'string' || !isValidEditorPayload(item.style))) throw new Error('invalid')
      return { items: items as Preset[], error: false }
    } catch { return { items: [] as Preset[], error: true } }
  })
  const [items, setItems] = useState(initial.items)
  function savePreset() {
    if (initial.error) { toast.error('样式预设无法读取，请先备份浏览器数据'); return }
    const name = window.prompt('输入样式预设名称')?.trim()
    if (!name) return
    try {
      const next = [...items, { id: crypto.randomUUID(), name: name.slice(0, 100), style: createStylePreset(state) }]
      localStorage.setItem(KEY, JSON.stringify(next)); setItems(next)
    } catch { toast.error('样式保存失败，请检查浏览器存储空间') }
  }
  return <div className="flex flex-wrap items-center gap-2 text-xs">
    <button type="button" className="underline" onClick={savePreset}>保存样式预设</button>
    <select aria-label="应用样式预设" value="" className="max-w-40 rounded border bg-transparent p-1" onChange={event => {
      const preset = items.find(item => item.id === event.target.value)
      if (preset) dispatch({ type: 'loadCloud', payload: { ...state, ...createStylePreset(preset.style), markdown: view?.state.doc.toString() ?? state.markdown } as Partial<EditorState> })
    }}>
      <option value="">应用样式预设</option>
      {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
  </div>
}
