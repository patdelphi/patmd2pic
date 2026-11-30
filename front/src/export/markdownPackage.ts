/** 将普通 Markdown 中的内嵌图片打包为可移动的文件。 */
import JSZip from 'jszip'
import { findImageSpans, findLocalImageSpans } from '../features/editor/relativeImages.ts'
import { markdownFileText } from './markdownFileText.ts'

export async function createMarkdownPackage(source: string, name: string): Promise<Uint8Array> {
  const zip = new JSZip()
  if (findLocalImageSpans(source).length) throw new Error('发现未导入的相对图片，请先选择图片目录导入后再打包')
  const images = findImageSpans(source, href => /^data:image\//i.test(href))
  const paths = new Map<string, string>()
  const extensions: Record<string, string> = { png: 'png', jpeg: 'jpg', webp: 'webp', gif: 'gif' }
  let markdown = source
  for (const image of images) {
    if (paths.has(image.path)) continue
    const match = image.path.match(/^data:image\/(png|jpeg|webp|gif);base64,([a-z\d+/]+={0,2})$/i)
    if (!match) throw new Error('内嵌图片格式不支持打包，请先转换为 PNG、JPEG、WebP 或 GIF')
    const path = `images/image-${String(paths.size + 1).padStart(3, '0')}.${extensions[match[1]!.toLowerCase()]}`
    paths.set(image.path, path)
    zip.file(path, match[2]!, { base64: true })
  }
  for (const image of [...images].reverse()) {
    const prefix = image.raw.match(/^!\[(?:\\.|[^\]\\])*\]\(\s*<?/)
    const location = prefix?.[0].length ?? -1
    if (location < 0 || image.raw.slice(location, location + image.path.length) !== image.path) throw new Error('复杂或引用式内嵌图片暂不支持打包，请改为普通图片链接')
    const replacement = image.raw.slice(0, location) + paths.get(image.path)! + image.raw.slice(location + image.path.length)
    markdown = markdown.slice(0, image.start) + replacement + markdown.slice(image.end)
  }
  const safeName = name.replace(/[\\/:*?"<>|]/g, '').slice(0, 40) || 'card'
  zip.file(`${safeName}.md`, markdownFileText(markdown))
  return zip.generateAsync({ type: 'uint8array' })
}
