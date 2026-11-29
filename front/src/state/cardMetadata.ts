/** 校验卡片页眉页脚，兼容没有这些字段的旧草稿。 */
export function normalizeCardMetadata(value: unknown): { headerText: string; footerText: string } {
  const data = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return {
    headerText: typeof data.headerText === 'string' ? data.headerText.slice(0, 120) : '',
    footerText: typeof data.footerText === 'string' ? data.footerText.slice(0, 120) : '',
  }
}
