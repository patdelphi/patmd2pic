/** 按顺序捕获卡片，任一页失败时中止整个导出。 */
export function cardExportError(index: number, cause: unknown): Error {
  const detail = cause instanceof Error && cause.message ? `：${cause.message}` : '，请重试'
  return new Error(`第 ${index + 1} 张卡片导出失败${detail}`, { cause })
}

export async function captureCardPages<T, R>(
  nodes: readonly T[],
  capture: (node: T, index: number) => Promise<R | null>,
): Promise<R[]> {
  const pages: R[] = []
  for (let index = 0; index < nodes.length; index++) {
    try {
      const result = await capture(nodes[index]!, index)
      if (result == null) throw new Error('渲染结果为空')
      pages.push(result)
    } catch (cause) {
      throw cardExportError(index, cause)
    }
  }
  return pages
}
