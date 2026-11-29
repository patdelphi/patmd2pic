/** 为手动分页的单张卡片设置主题、背景和页眉页脚。 */
import { toast } from 'sonner'
import { useEditor } from '@/state/EditorContext'
import { CARD_THEMES } from '@/themes/cardThemes'
import { BACKGROUND_PRESETS } from '@/themes/backgroundPresets'
import { findCardOverride, setCardOverride, type CardStyle } from './cardOverrides'

export function CardStyleControls({ index, content }: { index: number; content: string }) {
  const { state, dispatch } = useEditor()
  const current = findCardOverride(state.cardOverrides, index, content) ?? {}
  function update(patch: CardStyle) {
    try { dispatch({ type: 'setCardOverrides', payload: setCardOverride(state.cardOverrides, index, content, { ...current, ...patch }) }) }
    catch (error) { toast.error(error instanceof Error ? error.message : '无法设置单卡样式') }
  }
  return <details className="my-2 max-w-full rounded border p-2 text-xs">
    <summary>本张卡片样式</summary>
    <div className="mt-2 flex flex-wrap gap-2">
      <label>主题 <select aria-label={`第 ${index + 1} 张主题`} value={current.theme ?? ''} onChange={event => update({ theme: event.target.value })}>
        <option value="">跟随全局</option>{CARD_THEMES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <label>背景 <select aria-label={`第 ${index + 1} 张背景`} value={current.background ?? ''} onChange={event => update({ background: event.target.value })}>
        <option value="">跟随全局</option>{BACKGROUND_PRESETS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <label>页眉 <input aria-label={`第 ${index + 1} 张页眉`} className="w-28 rounded border bg-transparent" maxLength={120} value={current.header ?? state.headerText} onChange={event => update({ header: event.target.value })} /></label>
      <label>页脚 <input aria-label={`第 ${index + 1} 张页脚`} className="w-28 rounded border bg-transparent" maxLength={120} value={current.footer ?? state.footerText} onChange={event => update({ footer: event.target.value })} /></label>
      <button type="button" className="underline" onClick={() => dispatch({ type: 'setCardOverrides', payload: state.cardOverrides.filter(item => item.index !== index) })}>恢复全局样式</button>
    </div>
    <p>内容或页序变化后需重新设置；自动分页时使用全局样式。</p>
  </details>
}
