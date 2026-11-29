/** 校验本地、分享及云端数据中的分页设置，兼容旧版本草稿。 */
export function normalizePaginationSettings(value: unknown): { autoPagination: boolean; splitHeadings: boolean } {
  const saved = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return {
    autoPagination: typeof saved.autoPagination === 'boolean' ? saved.autoPagination : false,
    splitHeadings: typeof saved.splitHeadings === 'boolean' ? saved.splitHeadings : false,
  }
}
