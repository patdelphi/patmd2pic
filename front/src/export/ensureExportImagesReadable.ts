/** 导出前确认图片地址可由浏览器读取，跨域失败时中止而非静默缺图。 */
export async function ensureExportImagesReadable(
  root: Pick<ParentNode, 'querySelectorAll'>,
  baseUrl: string = document.baseURI,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const addresses = new Set<string>()
  for (const image of root.querySelectorAll('img')) {
    const source = image.currentSrc || image.src
    if (!source) throw new Error('图片地址为空，无法导出')
    let url: URL
    try {
      url = new URL(source, baseUrl)
    } catch (cause) {
      throw new Error('图片地址无效，无法导出', { cause })
    }
    if (url.protocol === 'data:' || url.protocol === 'blob:') continue
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('图片地址不受支持，无法导出')
    addresses.add(url.href)
  }
  for (const url of addresses) {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort()
          reject(new Error('读取超时'))
        }, 15000)
      })
      const response = await Promise.race([
        fetcher(url, { mode: 'cors', credentials: 'same-origin', signal: controller.signal }),
        timeout,
      ])
      if (!response.ok || response.type === 'opaque') throw new Error('图片服务器拒绝读取')
    } catch (cause) {
      throw new Error('图片无法读取或受跨域限制，请更换图片后重试', { cause })
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }
}
