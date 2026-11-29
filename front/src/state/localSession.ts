/** 校验本地授权会话；失效时通知界面锁定。 */
export async function requireLocalSession(): Promise<void> {
  try {
    const response = await fetch('/api/local-auth/status', { credentials: 'same-origin', cache: 'no-store' })
    if (response.ok) return
  } catch { /* 本地服务不可用时不能确认授权。 */ }
  window.dispatchEvent(new Event('md2card-session-expired'))
  throw new Error('授权已失效或本地服务不可用，请重新登录')
}
