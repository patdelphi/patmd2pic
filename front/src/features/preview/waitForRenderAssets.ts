/** 等待字体和内容图片就绪，支持在分页更新时取消等待。 */
export async function waitForRenderAssets(
  root: Pick<ParentNode, 'querySelectorAll'>,
  fonts: PromiseLike<unknown>,
  signal?: AbortSignal,
  timeoutMs = 15000,
): Promise<void> {
  signal?.throwIfAborted()
  let observer: MutationObserver | undefined
  const diagrams = new Promise<void>((resolve) => {
    const done = () => {
      if (!root.querySelectorAll('[data-diagram-state="pending"]').length) resolve()
    }
    if (!root.querySelectorAll('[data-diagram-state="pending"]').length) return resolve()
    observer = new MutationObserver(done)
    observer.observe(root as unknown as Node, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-diagram-state'] })
    done()
  })
  const work = (async () => {
    await Promise.all([diagrams, fonts])
    await Promise.all([
      ...Array.from(root.querySelectorAll('img')).map(async (image) => {
        try {
          await image.decode()
        } catch (cause) {
          throw new Error('图片加载或解码失败，无法可靠地渲染内容', { cause })
        }
      }),
    ])
  })()
  let abort: (() => void) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const waiting: Promise<unknown>[] = [
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('等待字体或图片加载超时')), timeoutMs)
      }),
    ]
    if (signal) {
      waiting.push(new Promise<never>((_, reject) => {
        abort = () => reject(signal.reason)
        signal.addEventListener('abort', abort, { once: true })
        if (signal.aborted) abort()
      }))
    }
    await Promise.race(waiting)
  } finally {
    observer?.disconnect()
    if (timer !== undefined) clearTimeout(timer)
    if (abort) signal?.removeEventListener('abort', abort)
  }
}
