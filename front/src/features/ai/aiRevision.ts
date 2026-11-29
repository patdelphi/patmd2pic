/** 组装 AI 处理请求，并按用户选择应用预览结果。 */
export type AiAction = 'generate' | 'polish' | 'summary' | 'rewrite'
export function buildAiInput(action: AiAction, question: string, markdown: string) {
  if (action === 'generate') return { instruction: '', question: question.trim() }
  if (!markdown.trim()) throw new Error('当前文档为空')
  const labels = { polish: '润色以下 Markdown，保留原意和格式', summary: '总结以下 Markdown，保留核心信息', rewrite: '改写以下 Markdown，保留原意' }
  return { instruction: labels[action], question: `${question.trim() ? `${question.trim()}\n\n` : ''}${markdown}` }
}
export function applyAiResult(current: string, result: string, mode: 'replace' | 'append'): string {
  return mode === 'replace' || !current ? result : `${current.replace(/\s+$/, '')}\n\n${result}`
}
