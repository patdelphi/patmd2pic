/** 编解码单个本地项目，导入前验证格式及编辑器字段。 */
import { isValidEditorPayload } from './validateEditorPayload.ts'

export function encodeProject(editor: unknown): string {
  if (!isValidEditorPayload(editor) || typeof editor.markdown !== 'string') throw new Error('项目内容无效')
  return `\uFEFF${JSON.stringify({ format: 'md2card-project', version: 1, editor }, null, 2).replace(/\n/g, '\r\n')}`
}

export function decodeProject(raw: string): Record<string, unknown> {
  let data: unknown
  try { data = JSON.parse(raw.replace(/^\uFEFF/, '')) } catch { throw new Error('项目文件不是有效的 JSON') }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('项目文件格式无效')
  const project = data as Record<string, unknown>
  if (project.format !== 'md2card-project' || project.version !== 1) throw new Error('项目格式或版本不受支持')
  if (!isValidEditorPayload(project.editor) || typeof project.editor.markdown !== 'string') throw new Error('项目内容无效')
  return project.editor
}
