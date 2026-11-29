/** 校验全文自适应高度设置，旧草稿默认关闭。 */
export function normalizeFullHeight(value: unknown): boolean {
  return Boolean(value && typeof value === 'object' && 'fullHeight' in value && value.fullHeight === true)
}
