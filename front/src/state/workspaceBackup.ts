/** 本地工作区备份：限定可导出的键，恢复前校验并尽力回滚失败写入。 */
import { isValidEditorPayload } from './validateEditorPayload.ts'
import { assertWorkspaceLease } from './workspaceLease.ts'

export const WORKSPACE_KEYS = ['md2card_editor_state', 'md2card_document_library_v1', 'md2card_style_presets_v1', 'md2card_snippets', 'md2card_ai_templates'] as const
export const RECOVERY_KEY = 'md2card_workspace_recovery_v1'
type WorkspaceKey = typeof WORKSPACE_KEYS[number]
type WorkspaceData = Record<WorkspaceKey, string | null>
type WorkspaceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
let restoring = false
export function setWorkspaceRestoring(value: boolean): void { restoring = value }
export function isWorkspaceRestoring(): boolean { return restoring }
const validEditor = (item: unknown): item is Record<string, unknown> => isValidEditorPayload(item) && typeof item.markdown === 'string'
const obj = (item: unknown): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item)
const editorFields = ['markdown', 'cardThemeId', 'appTheme', 'cardWidth', 'cardHeight', 'lockRatio35', 'fontScale', 'backgroundId', 'overlayId', 'splitMode', 'autoPagination', 'fullHeight', 'splitHeadings', 'splitWideTables', 'headerText', 'footerText', 'hideOverflow', 'previewZoom', 'showPageNumbers', 'activeCardIndex', 'exportScale', 'fgColor', 'headingColor', 'accentColor', 'pageNumberColor', 'fontFamily', 'watermark', 'logo', 'cardOverrides']
const pick = (value: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]]))
function safeEditor(value: Record<string, unknown>) {
  const result = pick(value, editorFields)
  if (obj(result.logo)) result.logo = pick(result.logo, ['dataUrl', 'position', 'size', 'radius', 'opacity'])
  if (obj(result.watermark)) result.watermark = pick(result.watermark, ['enabled', 'text', 'position', 'opacity', 'fontSize', 'color', 'rotate'])
  if (Array.isArray(result.cardOverrides)) result.cardOverrides = result.cardOverrides.map(row => obj(row) ? { ...pick(row, ['index', 'content']), style: obj(row.style) ? pick(row.style, ['theme', 'background', 'header', 'footer']) : row.style } : row)
  return result
}

function validate(data: unknown): asserts data is WorkspaceData {
  if (!obj(data) || Object.keys(data).length !== WORKSPACE_KEYS.length || WORKSPACE_KEYS.some(key => !Object.hasOwn(data, key) || (data[key] !== null && typeof data[key] !== 'string'))) throw new Error('工作区数据不完整')
  let editor: unknown, library: unknown, presets: unknown, snippets: unknown, templates: unknown
  try {
    editor = JSON.parse(data.md2card_editor_state as string)
    library = data.md2card_document_library_v1 === null ? null : JSON.parse(data.md2card_document_library_v1 as string)
    presets = data.md2card_style_presets_v1 === null ? null : JSON.parse(data.md2card_style_presets_v1 as string)
    snippets = data.md2card_snippets === null ? null : JSON.parse(data.md2card_snippets as string)
    templates = data.md2card_ai_templates === null ? null : JSON.parse(data.md2card_ai_templates as string)
  } catch { throw new Error('工作区数据不是有效 JSON') }
  if (!validEditor(editor)) throw new Error('工作区草稿无效')
  if (library !== null && (!obj(library) || library.version !== 1 || typeof library.activeId !== 'string' || !Array.isArray(library.documents) || !library.documents.some((doc: unknown) => obj(doc) && doc.id === library.activeId) || library.documents.some((doc: unknown) => !obj(doc) || typeof doc.id !== 'string' || typeof doc.name !== 'string' || !validEditor(doc.editor) || !Array.isArray(doc.history) || doc.history.some((entry: unknown) => !obj(entry) || !Number.isFinite(entry.timestamp) || !validEditor(entry.editor))))) throw new Error('工作区文档库无效')
  if (presets !== null && (!Array.isArray(presets) || presets.some(item => !obj(item) || typeof item.id !== 'string' || typeof item.name !== 'string' || !isValidEditorPayload(item.style)))) throw new Error('工作区样式预设无效')
  if (snippets !== null && (!Array.isArray(snippets) || snippets.some(item => !obj(item) || typeof item.id !== 'string' || typeof item.label !== 'string' || typeof item.content !== 'string'))) throw new Error('工作区常用文案无效')
  if (templates !== null && (!Array.isArray(templates) || !templates.length || templates.some(item => !obj(item) || typeof item.id !== 'string' || typeof item.label !== 'string' || typeof item.prompt !== 'string'))) throw new Error('工作区 AI 模板无效')
}

export function encodeWorkspace(storage: WorkspaceStorage, editor: unknown): string {
  if (!validEditor(editor)) throw new Error('当前草稿无效')
  const data = Object.fromEntries(WORKSPACE_KEYS.map(key => [key, storage.getItem(key)])) as WorkspaceData
  const safeCurrent = safeEditor(editor)
  data.md2card_editor_state = JSON.stringify(safeCurrent)
  if (data.md2card_document_library_v1 !== null) {
    let library: unknown
    try { library = JSON.parse(data.md2card_document_library_v1) } catch { throw new Error('文档库损坏，无法生成完整备份') }
    if (!obj(library) || !Array.isArray(library.documents)) throw new Error('文档库损坏，无法生成完整备份')
    const activeId = library.activeId
    library.documents = library.documents.map((doc: unknown) => {
      if (!obj(doc)) return doc
      const saved = doc.id === activeId ? safeCurrent : obj(doc.editor) ? safeEditor(doc.editor) : doc.editor
      const history = Array.isArray(doc.history) ? doc.history.map(entry => obj(entry) ? { timestamp: entry.timestamp, editor: obj(entry.editor) ? safeEditor(entry.editor) : entry.editor } : entry) : doc.history
      return { ...pick(doc, ['id', 'name']), editor: saved, history }
    })
    library = { ...pick(library, ['version', 'activeId']), documents: library.documents }
    data.md2card_document_library_v1 = JSON.stringify(library)
  }
  if (data.md2card_style_presets_v1 !== null) {
    const presets: unknown = JSON.parse(data.md2card_style_presets_v1)
    if (Array.isArray(presets)) data.md2card_style_presets_v1 = JSON.stringify(presets.map(item => obj(item) ? { ...pick(item, ['id', 'name']), style: obj(item.style) ? safeEditor(item.style) : item.style } : item))
  }
  for (const [key, fields] of [['md2card_snippets', ['id', 'label', 'preview', 'content']], ['md2card_ai_templates', ['id', 'label', 'prompt', 'builtin']]] as const) {
    if (data[key] !== null) {
      const items: unknown = JSON.parse(data[key])
      if (Array.isArray(items)) data[key] = JSON.stringify(items.map(item => obj(item) ? pick(item, [...fields]) : item))
    }
  }
  validate(data)
  return `\uFEFF${JSON.stringify({ format: 'md2card-workspace', version: 1, data }, null, 2).replace(/\n/g, '\r\n')}`
}

export function decodeWorkspace(raw: string): WorkspaceData {
  let backup: unknown
  try { backup = JSON.parse(raw.replace(/^\uFEFF/, '')) } catch { throw new Error('工作区文件不是有效 JSON') }
  if (!obj(backup) || backup.format !== 'md2card-workspace' || backup.version !== 1) throw new Error('工作区格式或版本不受支持')
  validate(backup.data)
  return backup.data
}

export function restoreWorkspace(storage: WorkspaceStorage, data: WorkspaceData, currentEditor?: unknown): void {
  if (typeof window !== 'undefined' && storage === window.localStorage) assertWorkspaceLease()
  validate(data)
  if (storage.getItem(RECOVERY_KEY) !== null) throw new Error('存在未完成的恢复日志，请先重新加载并恢复')
  const before = Object.fromEntries(WORKSPACE_KEYS.map(key => [key, storage.getItem(key)])) as WorkspaceData
  if (currentEditor !== undefined) {
    if (!validEditor(currentEditor)) throw new Error('当前草稿无效，无法创建恢复日志')
    before.md2card_editor_state = JSON.stringify(currentEditor)
  }
  // 日志必须在首次修改前写入，容量不足时原工作区完全不变。
  storage.setItem(RECOVERY_KEY, JSON.stringify({ startedAt: Date.now(), before }))
  try {
    for (const key of WORKSPACE_KEYS) {
      if (data[key] === storage.getItem(key)) continue
      if (data[key] === null) storage.removeItem(key); else storage.setItem(key, data[key])
    }
    storage.removeItem(RECOVERY_KEY)
  } catch (error) {
    try { recoverWorkspace(storage) }
    catch { throw new Error('恢复失败，原始数据已保存在恢复日志；请刷新页面重试恢复') }
    throw error
  }
}

/** 恢复中断时仅还原发生变化的键，失败保留日志供下次重试。 */
export function recoverWorkspace(storage: WorkspaceStorage): boolean {
  if (typeof window !== 'undefined' && storage === window.localStorage) assertWorkspaceLease()
  const raw = storage.getItem(RECOVERY_KEY)
  if (raw === null) return false
  let journal: unknown
  try { journal = JSON.parse(raw) } catch { throw new Error('恢复日志损坏') }
  if (!obj(journal) || typeof journal.startedAt !== 'number' || !Number.isFinite(journal.startedAt)) throw new Error('恢复日志无效')
  const before: unknown = journal.before
  if (!obj(before) || Object.keys(before).length !== WORKSPACE_KEYS.length || WORKSPACE_KEYS.some(key => !Object.hasOwn(before, key) || (before[key] !== null && typeof before[key] !== 'string'))) throw new Error('恢复日志无效')
  for (const key of WORKSPACE_KEYS) {
    const value = before[key] as string | null
    if (storage.getItem(key) === value) continue
    if (value === null) storage.removeItem(key); else storage.setItem(key, value)
  }
  storage.removeItem(RECOVERY_KEY)
  return true
}
