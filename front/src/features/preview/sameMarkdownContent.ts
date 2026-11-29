/** CodeMirror 使用 LF；比较预览内容时兼容 Windows 及旧式换行。 */
export function sameMarkdownContent(left: string, right: string): boolean {
  return left.replace(/\r\n?/g, '\n') === right.replace(/\r\n?/g, '\n')
}
