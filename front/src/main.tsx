import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initAnalytics } from '@/lib/analytics'
import { recoverWorkspace, RECOVERY_KEY, setWorkspaceRestoring } from '@/state/workspaceBackup'
import { beginWorkspaceSession } from '@/state/workspaceLease'

initAnalytics()
// 从浏览器页面缓存恢复时重新申请锁，不能沿用失效的持锁状态。
window.addEventListener('pageshow', event => { if (event.persisted) window.location.reload() })

const root = createRoot(document.getElementById('root')!)
const startedOnDocs = window.location.hash === '#/docs'
// 路由切换时保持编辑器已挂载，先触发离页保存再重新申请或释放锁。
window.addEventListener('hashchange', event => {
  if ((window.location.hash === '#/docs') !== startedOnDocs) {
    event.stopImmediatePropagation()
    if (!window.dispatchEvent(new Event('md2card-before-route-reload', { cancelable: true }))) {
      history.replaceState(history.state, '', `${location.pathname}${location.search}${new URL(event.oldURL).hash}`)
      return
    }
    setWorkspaceRestoring(true)
    window.location.reload()
  }
})
function showRecovery(): void {
  root.render(<main style={{ padding: 24, fontFamily: 'sans-serif' }}>
    <h1>工作区恢复未完成</h1>
    <p>请关闭其他标签页并重新加载。若仍未恢复，请检查浏览器存储空间或权限；原数据保存在恢复日志中。</p>
    <button type="button" onClick={() => window.location.reload()}>重试恢复</button>{' '}
    <button type="button" onClick={() => {
      try {
        const raw = localStorage.getItem(RECOVERY_KEY)
        if (raw === null) throw new Error('恢复日志不可读取')
        const url = URL.createObjectURL(new Blob([raw], { type: 'application/json;charset=utf-8' }))
        const link = document.createElement('a'); link.href = url; link.download = 'md2card-recovery.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
      } catch { window.alert('无法读取恢复日志，请检查浏览器存储权限。') }
    }}>下载恢复日志</button>
  </main>)
}

void (async () => {
  if (startedOnDocs) { root.render(<StrictMode><App /></StrictMode>); return }
  const acquired = await beginWorkspaceSession(navigator.locks)
  try {
    // 只有持有跨标签锁的页面可以恢复或写入工作区。
    if (acquired) recoverWorkspace(localStorage)
    else if (localStorage.getItem(RECOVERY_KEY) !== null) { showRecovery(); return }
    root.render(<StrictMode>
      {!acquired && <div role="alert" style={{ position: 'fixed', bottom: 8, left: 8, zIndex: 9999, background: '#fff3cd', color: '#402500', padding: 10, maxWidth: 420 }}>
        当前页面无法保存：其他标签页正在使用工作区，或浏览器不支持跨标签锁。请先备份当前内容，关闭其他标签页后刷新。
      </div>}
      <App />
    </StrictMode>)
  } catch { showRecovery() }
})()
