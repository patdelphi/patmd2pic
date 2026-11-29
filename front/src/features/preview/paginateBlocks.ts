/** 根据卡片实际测量结果排列内容块，并保留超大块。 */
export type MeasuredPage<T> = { blocks: T[]; oversize: boolean }

export async function paginateBlocks<T>(
  blocks: readonly T[],
  fits: (blocks: T[]) => Promise<boolean>,
  signal?: AbortSignal,
  split?: (block: T) => Promise<[T, T] | null>,
  breakBefore?: (block: T) => boolean,
): Promise<MeasuredPage<T>[]> {
  signal?.throwIfAborted()
  const pages: MeasuredPage<T>[] = []
  let current: T[] = []
  const pending = blocks.map((block) => ({ block, depth: 0 }))

  while (pending.length) {
    const { block, depth } = pending.shift()!
    signal?.throwIfAborted()
    // 续页表格必须从新卡片开始，避免重复表头被解析为数据行。
    if (current.length && breakBefore?.(block)) { pages.push({ blocks: current, oversize: false }); current = [] }
    const candidate = [...current, block]
    const fitsCandidate = await fits(candidate)
    signal?.throwIfAborted()
    if (fitsCandidate) {
      current = candidate
      continue
    }
    if (current.length) pages.push({ blocks: current, oversize: false })
    current = []
    const fitsAlone = candidate.length === 1 ? false : await fits([block])
    signal?.throwIfAborted()
    if (fitsAlone) {
      current = [block]
    } else {
      // 限制拆分层数，避免异常拆分器造成无限循环。
      const parts = split && depth < 32 ? await split(block) : null
      signal?.throwIfAborted()
      if (parts && parts.length === 2 && parts.every((part) => !Object.is(part, block))) {
        pending.unshift(...parts.map((part) => ({ block: part, depth: depth + 1 })))
      } else {
        pages.push({ blocks: [block], oversize: true })
      }
    }
  }
  if (current.length) pages.push({ blocks: current, oversize: false })
  return pages
}
