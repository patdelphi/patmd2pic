/** 分享内容作为主动打开的本地草稿参与云端冲突判断。 */
export function initialDraft<T>(shared: T | null, saved: T | null, fallback: T, now: number) {
  return {
    state: shared ?? saved ?? fallback,
    edit: shared === null ? { revision: 0, timestamp: 0 } : { revision: 1, timestamp: now },
  }
}
