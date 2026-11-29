/** 根据卡片实际测量结果排列内容块，并保留超大块。 */
export type MeasuredPage<T> = { blocks: T[]; oversize: boolean }

export async function paginateBlocks<T>(
  blocks: readonly T[],
  fits: (blocks: T[]) => Promise<boolean>,
  signal?: AbortSignal,
  split?: (block: T) => Promise<[T, T] | null>,
  breakBefore?: (block: T) => boolean,
  mergeContinuation?: (previous: T, next: T) => T | null,
): Promise<MeasuredPage<T>[]> {
  signal?.throwIfAborted()
  const pages: MeasuredPage<T>[] = []
  let current: T[] = []
  const pending = blocks.map((block) => ({ block, depth: 0 }))
  const append = (page: T[], block: T): T[] | null => {
    if (!page.length || !breakBefore?.(block)) return [...page, block]
    const merged = mergeContinuation?.(page[page.length - 1]!, block)
    return merged ? [...page.slice(0, -1), merged] : null
  }

  while (pending.length) {
    const { block, depth } = pending.shift()!
    signal?.throwIfAborted()
    let candidate = append(current, block)
    if (!candidate) {
      pages.push({ blocks: current, oversize: false })
      current = []
      candidate = [block]
    }
    const fitsCandidate = await fits(candidate)
    signal?.throwIfAborted()
    if (fitsCandidate) {
      current = candidate
      continue
    }
    if (current.length) {
      // 只在确有片段能放入余量时拆分；否则保留完整块留待下一页。
      let head = block
      let splitDepth = depth
      const tails: { block: T; depth: number }[] = []
      let filled = false
      while (split && splitDepth < 32) {
        const parts = await split(head)
        signal?.throwIfAborted()
        if (!parts || parts.length !== 2 || parts.some(part => Object.is(part, head))) break
        splitDepth++
        head = parts[0]!
        tails.unshift({ block: parts[1]!, depth: splitDepth })
        const combined = append(current, head)
        if (!combined) break
        const fitsHead = await fits(combined)
        signal?.throwIfAborted()
        if (fitsHead) {
          current = combined
          pending.unshift(...tails)
          filled = true
          break
        }
      }
      if (filled) continue
      pages.push({ blocks: current, oversize: false })
      current = []
      pending.unshift({ block, depth })
    } else {
      // 单块本身超高时递归拆分，无法拆分则保留并提示。
      const parts = split && depth < 32 ? await split(block) : null
      signal?.throwIfAborted()
      if (parts && parts.length === 2 && parts.every(part => !Object.is(part, block))) {
        pending.unshift(...parts.map(part => ({ block: part, depth: depth + 1 })))
      } else pages.push({ blocks: [block], oversize: true })
    }
  }
  if (current.length) pages.push({ blocks: current, oversize: false })
  return pages
}
