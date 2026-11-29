/** 将可编辑的封面或结束页插入 Markdown，不修改原正文。 */
function page(title: string, subtitle: string): string {
  const heading = title.trim().replace(/[\r\n]+/g, ' ')
  if (!heading) throw new Error('请输入标题')
  return `# ${heading}${subtitle.trim() ? `\n\n${subtitle.trim()}` : ''}`
}
export function addCoverPage(content: string, title: string, subtitle: string): string {
  const cover = page(title, subtitle)
  return content ? `${cover}\n\n===\n\n${content}` : cover
}
export function addEndPage(content: string, title: string, subtitle: string): string {
  const end = page(title, subtitle)
  return content ? `${content}\n\n===\n\n${end}` : end
}
