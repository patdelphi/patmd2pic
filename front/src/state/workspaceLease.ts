/** 使用浏览器原生跨标签锁，确保同一工作区只有一个写入者。 */
type LockManagerLike = { request: (name: string, options: { ifAvailable: true }, callback: (lock: unknown | null) => Promise<void> | void) => Promise<unknown> }
export type WorkspaceLease = { acquired: boolean; release: () => void }
let writable = false
export function hasWorkspaceLease(): boolean { return writable }

export function acquireWorkspaceLease(manager: LockManagerLike | undefined): Promise<WorkspaceLease> {
  if (!manager) return Promise.resolve({ acquired: false, release: () => {} })
  return new Promise(resolve => {
    let settled = false
    try {
      void manager.request('md2card-workspace-write-v1', { ifAvailable: true }, lock => {
        if (!lock) { settled = true; resolve({ acquired: false, release: () => {} }); return }
        return new Promise<void>(release => {
          settled = true
          resolve({ acquired: true, release })
        })
      }).catch(() => { if (!settled) resolve({ acquired: false, release: () => {} }) })
    } catch { if (!settled) resolve({ acquired: false, release: () => {} }) }
  })
}

export async function beginWorkspaceSession(manager: LockManagerLike | undefined): Promise<boolean> {
  const lease = await acquireWorkspaceLease(manager)
  writable = lease.acquired
  return writable
}

/** 只有持锁页面可以执行涉及本地工作区的写入。 */
export function assertWorkspaceLease(): void {
  if (!writable) throw new Error('其他标签页已修改本地数据或正在使用工作区；请备份当前内容，关闭其他标签页后刷新')
}
