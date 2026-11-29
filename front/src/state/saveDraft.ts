/** 保存草稿时保留真实的本地修改时间，避免打开页面改变同步比较结果。 */
import { writeGuardedDraft } from './draftGuard.ts'
export function saveDraft(storage: Pick<Storage, 'setItem'>, stateKey: string, timestampKey: string, state: unknown, editedAt: number): void {
  if ('getItem' in storage && 'removeItem' in storage) writeGuardedDraft(storage as Storage, stateKey, JSON.stringify(state))
  else storage.setItem(stateKey, JSON.stringify(state))
  if (editedAt > 0) storage.setItem(timestampKey, String(editedAt))
}
