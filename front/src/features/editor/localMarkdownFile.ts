/** 读取本地 Markdown，避免异步读取覆盖期间的新编辑。 */
export async function readLocalMarkdown(file: Pick<File, 'text'>, original: string, current: () => string): Promise<string> {
  const text = await file.text()
  if (current() !== original) throw new Error('文件读取期间文档已修改，请重新打开文件')
  return text.replace(/^\uFEFF/, '')
}
