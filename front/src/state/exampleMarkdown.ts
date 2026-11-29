/** 示例文件同时用于首次打开和工具栏加载。 */
import source from '@/content/example.md?raw'

export const exampleMarkdown = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
