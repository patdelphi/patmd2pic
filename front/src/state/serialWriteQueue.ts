/** 串行提交同一客户端的云端写入，并在退出或切换账号时取消旧任务。 */
export function createSerialWriteQueue() {
  let tail: Promise<void> = Promise.resolve()
  let generation = 0
  let active: AbortController | null = null

  return {
    enqueue<T>(write: (signal: AbortSignal) => Promise<T>): Promise<T> {
      const version = generation
      const next = tail.then(async () => {
        if (version !== generation) throw new DOMException('写入已取消', 'AbortError')
        const controller = new AbortController()
        active = controller
        try {
          return await write(controller.signal)
        } finally {
          if (active === controller) active = null
        }
      })
      tail = next.then(() => undefined, () => undefined)
      return next
    },
    invalidate(): void {
      generation++
      active?.abort()
    },
  }
}
