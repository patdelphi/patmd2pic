/** 本地文档及有限快照的不可变操作，不执行存储。 */
export type StoredEditor = Record<string, unknown> & { markdown: string }
export type DocumentRecord = { id: string; name: string; editor: StoredEditor; history: { timestamp: number; editor: StoredEditor }[] }
export type DocumentLibrary = { version: 1; activeId: string; documents: DocumentRecord[] }

export function initialLibrary(editor: StoredEditor, id: string): DocumentLibrary {
  return { version: 1, activeId: id, documents: [{ id, name: '当前文档', editor, history: [] }] }
}

export function duplicateDocument(library: DocumentLibrary, id: string, name: string): DocumentLibrary {
  const active = library.documents.find(item => item.id === library.activeId)
  if (!active || library.documents.some(item => item.id === id)) throw new Error('文档状态无效')
  return { ...library, documents: [...library.documents, { id, name, editor: active.editor, history: [] }] }
}

/** 删除当前文档时保留至少一份文档，并切换到相邻文档。 */
export function deleteDocument(library: DocumentLibrary) {
  const index = library.documents.findIndex(item => item.id === library.activeId)
  if (index < 0 || library.documents.length < 2) throw new Error('至少保留一份文档')
  const documents = library.documents.filter(item => item.id !== library.activeId)
  const target = documents[Math.min(index, documents.length - 1)]!
  return { library: { ...library, activeId: target.id, documents }, editor: target.editor }
}

export function switchDocument(library: DocumentLibrary, id: string, current: StoredEditor) {
  const target = library.documents.find(item => item.id === id)
  if (!target || !library.documents.some(item => item.id === library.activeId)) throw new Error('文档不存在')
  return { library: { ...library, activeId: id, documents: library.documents.map(item => item.id === library.activeId ? { ...item, editor: current } : item) }, editor: id === library.activeId ? current : target.editor }
}

export function addHistory(library: DocumentLibrary, editor: StoredEditor, timestamp: number): DocumentLibrary {
  return { ...library, documents: library.documents.map(item => item.id === library.activeId ? { ...item, history: [{ timestamp, editor }, ...item.history].slice(0, 5) } : item) }
}

/** 空闲后仅为正文变化创建快照，避免重复占用空间。 */
export function addAutomaticHistory(library: DocumentLibrary, editor: StoredEditor, timestamp: number): DocumentLibrary {
  const active = library.documents.find(item => item.id === library.activeId)
  if (!active || active.history[0]?.editor.markdown === editor.markdown || !editor.markdown.trim()) return library
  return addHistory(library, editor, timestamp)
}

export function restoreHistory(library: DocumentLibrary, index: number, current: StoredEditor, timestamp: number) {
  const active = library.documents.find(item => item.id === library.activeId)
  const snapshot = active?.history[index]
  if (!snapshot) throw new Error('历史版本不存在')
  return { library: addHistory(library, current, timestamp), editor: snapshot.editor }
}
