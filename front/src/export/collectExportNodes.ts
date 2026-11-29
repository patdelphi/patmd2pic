/** 校验预览卡片引用，避免缺页或导出旧分页。 */
export function collectExportNodes<T>(refs: readonly (T | null | undefined)[], expected: number): T[] {
  if (!Number.isSafeInteger(expected) || expected <= 0) throw new Error('没有可导出的卡片')
  if (refs.length < expected) throw new Error('卡片分页尚未就绪，请稍后重试')
  const pages = Array.from({ length: expected }, (_, index) => refs[index])
  if (pages.some((page) => page == null) || refs.slice(expected).some((page) => page != null)) {
    throw new Error('卡片分页尚未就绪，请稍后重试')
  }
  return pages as T[]
}
