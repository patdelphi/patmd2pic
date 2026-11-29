/** 单卡样式与原页内容绑定，分页变化时不将旧设置应用到其他卡片。 */
export type CardStyle = { theme?: string; background?: string; header?: string; footer?: string }
export type CardOverride = { index: number; content: string; style: CardStyle }
export function findCardOverride(rows: CardOverride[], index: number, content: string): CardStyle | null {
  return rows.find(row => row.index === index && row.content === content)?.style ?? null
}
export function setCardOverride(rows: CardOverride[], index: number, content: string, style: CardStyle): CardOverride[] {
  if (content.length > 200000) throw new Error('该页内容过大，无法保存单卡样式')
  const next = [...rows.filter(row => row.index !== index), { index, content, style }]
  if (next.length > 100) throw new Error('单卡样式最多保存 100 张')
  return next
}
