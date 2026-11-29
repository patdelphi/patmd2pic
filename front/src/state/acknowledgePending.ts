/** 仅确认本次成功发送的版本，保留失败或期间产生的新修改。 */
export function acknowledgePending<T>(pending: T | null, sent: T | null, success: boolean): T | null {
  return success && pending === sent ? null : pending
}
