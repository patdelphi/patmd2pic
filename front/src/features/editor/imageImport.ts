/** 将用户选择或粘贴的图片编码为可保存的 Markdown。 */
export function imageFileToMarkdown(file: File, createReader: () => FileReader = () => new FileReader()): Promise<string> {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('请选择图片文件'))
  return new Promise((resolve, reject) => {
    const reader = createReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.startsWith('data:image/')) {
        reject(new Error('图片数据无效'))
        return
      }
      resolve(`![图片](${reader.result})`)
    }
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.onabort = () => reject(new Error('图片读取已取消'))
    try {
      reader.readAsDataURL(file)
    } catch (cause) {
      reject(new Error('图片读取失败', { cause }))
    }
  })
}
