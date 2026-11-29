/** 使用最后读取的草稿值保护多标签页，拒绝覆盖其他页面的新内容。 */
type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function createDraftGuard(storage: DraftStorage, key: string) {
  let expected = storage.getItem(key)
  function check() {
    if (storage.getItem(key) !== expected) throw new Error('其他标签页已修改本地数据，请先备份当前内容并刷新')
  }
  return {
    write(value: string) { check(); storage.setItem(key, value); expected = value },
    remove() { check(); storage.removeItem(key); expected = null },
  }
}

let currentGuard: ReturnType<typeof createDraftGuard> | undefined
export function initializeDraftGuard(storage: DraftStorage, key: string): void { currentGuard = createDraftGuard(storage, key) }
export function writeGuardedDraft(storage: DraftStorage, key: string, value: string): void {
  if (!currentGuard) initializeDraftGuard(storage, key)
  currentGuard!.write(value)
}
export function removeGuardedDraft(storage: DraftStorage, key: string): void {
  if (!currentGuard) initializeDraftGuard(storage, key)
  currentGuard!.remove()
}
