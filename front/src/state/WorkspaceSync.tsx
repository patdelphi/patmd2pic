import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAuth, getAuthHeader } from '@/state/AuthContext'
import { useEditor, STORAGE_TS_KEY } from '@/state/EditorContext'
import type { EditorState } from '@/state/EditorContext'
import type { ManagedTemplate } from '@/features/ai/types'
import { readCloudWorkspace, parseWorkspacePayload, type CloudWorkspace } from './readCloudWorkspace'
import { decideCloudMerge } from './cloudMergeDecision'
import { acknowledgePending } from './acknowledgePending'
import { createSerialWriteQueue } from './serialWriteQueue'
import { resolveTemplateConflict } from './resolveTemplateConflict'

const API_BASE = import.meta.env.VITE_API_BASE ?? ''
const PUSH_DELAY_MS = 5000

class WorkspaceVersionConflict extends Error {
  workspace: CloudWorkspace
  constructor(workspace: CloudWorkspace) {
    super('云端草稿已被其他设备修改')
    this.workspace = workspace
  }
}

export type SyncStatus = 'idle' | 'loading' | 'syncing' | 'synced' | 'error' | 'conflict'

type WorkspaceSyncContextValue = {
  syncStatus: SyncStatus
  syncError: string | null
  /** null = not yet loaded from cloud; array = cloud copy (may be empty) */
  cloudTemplates: ManagedTemplate[] | null
  pushTemplates: (templates: ManagedTemplate[]) => void
  resolveConflict: (choice: 'local' | 'cloud') => void
  canUseCloud: boolean
  retrySync: () => void
}

const WorkspaceSyncContext = createContext<WorkspaceSyncContextValue | null>(null)

export function WorkspaceSyncProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { state, dispatch, getLocalEdit, corruptDraft } = useEditor()
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [retryEpoch, setRetryEpoch] = useState(0)
  const [readyUserId, setReadyUserId] = useState<string | null>(null)
  const [cloudTemplates, setCloudTemplates] = useState<ManagedTemplate[] | null>(null)
  const [conflict, setConflict] = useState<{ userId: string; editorState: Partial<EditorState> | null; templates: ManagedTemplate[]; version: string } | null>(null)
  const pushTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const writeQueue = useMemo(() => createSerialWriteQueue(), [])
  const writeRevisionRef = useRef(0)
  const remoteVersionRef = useRef<string | null>(null)
  const activeUserRef = useRef<string | null>(null)
  // Pending template update to include in the next debounced push
  const pendingTemplatesRef = useRef<ManagedTemplate[] | null>(null)

  useEffect(() => {
    activeUserRef.current = user?.id ?? null
    return () => {
      activeUserRef.current = null
      remoteVersionRef.current = null
      clearTimeout(pushTimerRef.current)
      // 清理时必须使最新的写入版本失效。
      // eslint-disable-next-line react-hooks/exhaustive-deps
      writeRevisionRef.current++
      pendingTemplatesRef.current = null
      writeQueue.invalidate()
    }
  }, [user?.id, writeQueue])

  const writeWorkspace = useCallback(async (body: Record<string, unknown>, signal: AbortSignal) => {
    const version = remoteVersionRef.current
    if (!version) throw new Error('缺少云端草稿版本，请重试同步')
    const response = await fetch(`${API_BASE}/api/workspace`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeader(), 'X-Workspace-Version': version },
      body: JSON.stringify(body),
      signal,
    })
    if (response.status === 409) throw new WorkspaceVersionConflict(parseWorkspacePayload(await response.json()))
    const workspace = await readCloudWorkspace(response)
    remoteVersionRef.current = workspace.updatedAt
    return workspace
  }, [])

  const handleWriteError = useCallback((error: unknown, userId: string, revision: number) => {
    if (activeUserRef.current !== userId) return
    if (error instanceof WorkspaceVersionConflict) {
      writeRevisionRef.current++
      writeQueue.invalidate()
      setConflict({ userId, editorState: error.workspace.editorState as Partial<EditorState> | null,
        templates: (error.workspace.aiTemplates ?? []) as ManagedTemplate[], version: error.workspace.updatedAt })
      setReadyUserId(null)
      setSyncStatus('conflict')
    } else if (revision === writeRevisionRef.current) {
      setSyncError(error instanceof Error ? error.message : '同步失败，请重试')
      setSyncStatus('error')
    }
  }, [writeQueue])

  // Load cloud workspace when user logs in
  useEffect(() => {
    if (corruptDraft !== null) return
    if (!user) {
      // 用户退出时立即清理旧账户状态，避免显示其他账户内容。
      setReadyUserId(null)
      setCloudTemplates(null)
      setConflict(null)
      setSyncStatus('idle')
      return
    }
    if (readyUserId === user.id) return
    if (conflict?.userId === user.id) return

    setSyncStatus('loading')
    let cancelled = false
    const requestRevision = getLocalEdit().revision

    fetch(`${API_BASE}/api/workspace`, { headers: getAuthHeader() })
      .then(readCloudWorkspace)
      .then((workspace) => {
        if (cancelled) return
        remoteVersionRef.current = workspace.updatedAt
        const cloudState = workspace?.editorState as Partial<EditorState> | null | undefined
        const cloudTs = workspace?.updatedAt ? new Date(workspace.updatedAt).getTime() : 0
        const savedTs = Number.parseInt(localStorage.getItem(STORAGE_TS_KEY) ?? '0', 10)
        const edit = getLocalEdit()
        const localTs = Math.max(Number.isFinite(savedTs) ? savedTs : 0, edit.timestamp)
        const decision = decideCloudMerge({ requestRevision, currentRevision: edit.revision, localTimestamp: localTs, cloudTimestamp: cloudTs, hasCloudState: Boolean(cloudState) })
        if (decision === 'conflict') {
          setConflict({ userId: user.id, editorState: cloudState ?? null, templates: (workspace?.aiTemplates ?? []) as ManagedTemplate[], version: workspace.updatedAt })
          setReadyUserId(null)
          setSyncStatus('conflict')
          return
        }

        if (cloudState && decision === 'cloud') {
          dispatch({ type: 'loadCloud', payload: cloudState })
        }
        if (workspace?.aiTemplates?.length) {
          setCloudTemplates(workspace.aiTemplates as ManagedTemplate[])
        } else {
          setCloudTemplates([])
        }
        setSyncStatus('synced')
        setReadyUserId(user.id)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setCloudTemplates(null)
        setSyncError(error instanceof Error ? error.message : '同步失败，请重试')
        setSyncStatus('error')
        // 未读取云端副本时保持只读，避免将本地草稿推送覆盖云端。
        setReadyUserId(null)
      })

    return () => { cancelled = true }
  }, [user, dispatch, readyUserId, getLocalEdit, retryEpoch, conflict, corruptDraft])

  // Debounced push to cloud after initial load completes
  useEffect(() => {
    if (corruptDraft !== null || !user || readyUserId !== user.id) return

    clearTimeout(pushTimerRef.current)
    // 发起防抖写入前同步显示正在同步。
    setSyncStatus('syncing')
    const revision = ++writeRevisionRef.current

    const templates = pendingTemplatesRef.current

    pushTimerRef.current = setTimeout(() => {
      const body: Record<string, unknown> = { editorState: state }
      if (templates !== null) {
        body.aiTemplates = templates
      }
      void writeQueue.enqueue((signal) => writeWorkspace(body, signal))
        .then(() => {
          pendingTemplatesRef.current = acknowledgePending(pendingTemplatesRef.current, templates, true)
          if (revision === writeRevisionRef.current) setSyncStatus('synced')
        })
        .catch((error: unknown) => handleWriteError(error, user.id, revision))
    }, PUSH_DELAY_MS)

    return () => clearTimeout(pushTimerRef.current)
  }, [state, user, readyUserId, retryEpoch, writeQueue, writeWorkspace, handleWriteError, corruptDraft])

  useEffect(() => () => clearTimeout(pushTimerRef.current), [])

  const pushTemplates = useCallback((templates: ManagedTemplate[]) => {
    if (!user || readyUserId !== user.id) return
    // Store for the next debounced flush; also update local cloud copy
    pendingTemplatesRef.current = templates
    setCloudTemplates(templates)
    // Trigger the push effect by setting status (the state dep won't fire here)
    // We rely on the next state change to flush, OR call directly after a brief delay
    clearTimeout(pushTimerRef.current)
    setSyncStatus('syncing')
    const revision = ++writeRevisionRef.current
    pushTimerRef.current = setTimeout(() => {
      void writeQueue.enqueue((signal) => writeWorkspace({ editorState: state, aiTemplates: templates }, signal))
        .then(() => {
          pendingTemplatesRef.current = acknowledgePending(pendingTemplatesRef.current, templates, true)
          if (revision === writeRevisionRef.current) setSyncStatus('synced')
        })
        .catch((error: unknown) => handleWriteError(error, user.id, revision))
    }, PUSH_DELAY_MS)
  }, [user, readyUserId, writeQueue, state, writeWorkspace, handleWriteError])

  const resolveConflict = useCallback((choice: 'local' | 'cloud') => {
    if (!user || !conflict || conflict.userId !== user.id) return
    remoteVersionRef.current = conflict.version
    if (choice === 'cloud') {
      if (!conflict.editorState) return
      dispatch({ type: 'loadCloud', payload: conflict.editorState })
    }
    const templates = resolveTemplateConflict(choice, pendingTemplatesRef.current, conflict.templates)
    pendingTemplatesRef.current = templates.pending
    setCloudTemplates(templates.displayed)
    setConflict(null)
    setSyncStatus('syncing')
    setReadyUserId(user.id)
  }, [user, conflict, dispatch])

  const retrySync = useCallback(() => {
    if (user && syncStatus === 'error') setRetryEpoch((epoch) => epoch + 1)
  }, [user, syncStatus])

  const value = useMemo(
    () => ({ syncStatus, syncError, cloudTemplates, pushTemplates, resolveConflict, canUseCloud: Boolean(conflict?.editorState), retrySync }),
    [syncStatus, syncError, cloudTemplates, pushTemplates, resolveConflict, conflict, retrySync],
  )

  return (
    <WorkspaceSyncContext.Provider value={value}>
      {children}
    </WorkspaceSyncContext.Provider>
  )
}

export function useWorkspaceSync() {
  const ctx = useContext(WorkspaceSyncContext)
  if (!ctx) throw new Error('useWorkspaceSync must be used within WorkspaceSyncProvider')
  return ctx
}
