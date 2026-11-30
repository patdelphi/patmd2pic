/** 使用最后读取的草稿值保护多标签页，拒绝覆盖其他页面的新内容。 */
type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
import { RECOVERY_KEY } from './workspaceBackup.ts'
import { assertWorkspaceLease } from './workspaceLease.ts'

export function createDraftGuard(storage: DraftStorage, key: string) {
  let expected = storage.getItem(key)
  function check() {
    if (typeof window !== 'undefined' && storage === window.localStorage) assertWorkspaceLease()
    if (storage.getItem(RECOVERY_KEY) !== null) throw new Error('工作区正在恢复或需要重试恢复，请刷新页面')
    if (storage.getItem(key) !== expected) throw new Error('其他标签页已修改本地数据，请先备份当前内容并刷新')
  }
  return {
    check,
    write(value: string) { check(); storage.setItem(key, value); expected = value },
    remove() { check(); storage.removeItem(key); expected = null },
  }
}

export function assertCurrentDraft(): void { currentGuard?.check() }

let currentGuard: ReturnType<typeof createDraftGuard> | undefined
let libraryGuard: ReturnType<typeof createDraftGuard> | undefined
export function initializeDraftGuard(storage: DraftStorage, key: string): void { currentGuard = createDraftGuard(storage, key) }
export function initializeLibraryGuard(storage: DraftStorage, key: string) { libraryGuard = createDraftGuard(storage, key); return libraryGuard }
export function assertCurrentLibrary(): void { libraryGuard?.check() }
export function writeGuardedDraft(storage: DraftStorage, key: string, value: string): void {
  if (!currentGuard) initializeDraftGuard(storage, key)
  currentGuard!.write(value)
}
export function removeGuardedDraft(storage: DraftStorage, key: string): void {
  if (!currentGuard) initializeDraftGuard(storage, key)
  currentGuard!.remove()
}
