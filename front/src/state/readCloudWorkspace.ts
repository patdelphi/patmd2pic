/** 校验云端草稿读取结果，避免读取失败后覆盖现有数据。 */
import { isValidEditorPayload } from './validateEditorPayload.ts'
export type CloudWorkspace = {
  updatedAt: string
  editorState: Record<string, unknown> | null
  aiTemplates: unknown[] | null
}

export function parseWorkspacePayload(payload: unknown): CloudWorkspace {
  if (!payload || typeof payload !== 'object' || !('workspace' in payload)) throw new Error('云端草稿数据无效')
  const workspace = (payload as { workspace: unknown }).workspace
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) throw new Error('云端草稿数据无效')
  const data = workspace as Record<string, unknown>
  if (typeof data.updatedAt !== 'string' || !Number.isFinite(Date.parse(data.updatedAt))) throw new Error('云端草稿数据无效')
  if (!Object.hasOwn(data, 'editorState')) throw new Error('云端草稿数据无效')
  if (data.editorState != null && !isValidEditorPayload(data.editorState)) throw new Error('云端草稿数据无效')
  if (data.aiTemplates != null && !Array.isArray(data.aiTemplates)) throw new Error('云端草稿数据无效')
  return {
    updatedAt: data.updatedAt,
    editorState: (data.editorState ?? null) as Record<string, unknown> | null,
    aiTemplates: (data.aiTemplates ?? null) as unknown[] | null,
  }
}

export async function readCloudWorkspace(response: Response): Promise<CloudWorkspace> {
  if (response.status === 413) throw new Error('草稿过大，请缩小图片后重试')
  if (!response.ok) throw new Error(`云端草稿读取失败（${response.status}）`)
  return parseWorkspacePayload(await response.json())
}
