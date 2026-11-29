/** 导出的 Markdown 使用 UTF-8 BOM 与 Windows 换行。 */
export function markdownFileText(source: string): string {
  return `\uFEFF${source.replace(/^\uFEFF/, '').replace(/\r\n?|\n/g, '\r\n')}`
}
