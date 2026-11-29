/** 识别受支持的图表代码块并限制图表输入。 */
export type Diagram = { kind: 'mermaid' | 'echarts'; source: string }

export function diagramFromCode(className: string, source: string): Diagram | null {
  const match = /(?:^|\s)language-(mermaid|echarts)(?:\s|$)/i.exec(className)
  if (!match) return null
  return { kind: match[1]!.toLowerCase() as Diagram['kind'], source }
}

export function parseChartOptions(source: string): Record<string, unknown> {
  if (source.length > 100_000) throw new Error('图表配置过长')
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch (cause) {
    throw new Error('图表配置必须是有效的 JSON', { cause })
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('图表配置必须是 JSON 对象')
  const pending: unknown[] = [value]
  while (pending.length) {
    const item = pending.pop()
    if (typeof item === 'string' && /(?:image:\/\/|(?:https?:)?\/\/|data:|javascript:|vbscript:)/i.test(item)) {
      throw new Error('图表配置不能引用外部图片或地址')
    }
    if (item && typeof item === 'object') {
      for (const [key, value] of Object.entries(item)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('图表配置包含不允许的字段')
        pending.push(value)
      }
    }
  }
  return value as Record<string, unknown>
}
