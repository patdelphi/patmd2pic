/** 计算编辑区分栏比例，确保预览和编辑区都有可用空间。 */
export function editorSplitRatio(pointerX: number, left: number, available: number): number {
  if (!Number.isFinite(available) || available <= 0) return 0.5
  const min = Math.min(0.5, 160 / available)
  return Math.max(min, Math.min(1 - min, (pointerX - left) / available))
}
