/** 按卡片收集导出问题，避免某一项失败后遗漏其他页面。 */
export async function inspectExportPages<T>(pages: T[], checks: { size: (page: T) => void; diagrams: (page: T) => number; images: (page: T) => Promise<void> }): Promise<{ page: number; message: string }[]> {
  const issues: { page: number; message: string }[] = []
  for (const [index, page] of pages.entries()) {
    const report = (error: unknown) => issues.push({ page: index + 1, message: error instanceof Error ? error.message : '检查失败' })
    try { checks.size(page) } catch (error) { report(error) }
    try { if (checks.diagrams(page)) report(new Error('图表渲染失败')) } catch (error) { report(error) }
    try { await checks.images(page) } catch (error) { report(error) }
  }
  return issues
}
