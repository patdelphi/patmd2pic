/** 读取本地 Markdown，并按页面当前导出选项验证长文档 A4 图片 PDF。 */
import { exportMarkdownToA4Pdf } from '@/export/exportPdf'
import { getCardTheme } from '@/themes/cardThemes'

const selectedFile = document.querySelector<HTMLElement>('#selected-file')!
const exportButton = document.querySelector<HTMLButtonElement>('#export-long')!
const result = document.querySelector<HTMLElement>('#result')!
const downloadLink = document.querySelector<HTMLAnchorElement>('#download-result')!
const pdfPreview = document.querySelector<HTMLIFrameElement>('#pdf-preview')!
const fileName = '驰骛科技产品与解决方案手册-A4图片PDF-2x-20261208.pdf'
const theme = getCardTheme('xhs-pro')
let markdown = ''
const sourceName = '驰骛科技-产品与解决方案手册_20261207_简版.md'

try {
  const response = await fetch('http://127.0.0.1:4317/manual.md')
  if (!response.ok) throw new Error(`读取本机 Markdown 失败：${response.status}`)
  markdown = (await response.text()).replace(/^\uFEFF/, '')
  const lines = markdown.split(/\r\n?|\n/).length
  selectedFile.textContent = `${sourceName}：${markdown.length.toLocaleString()} 字符，${lines.toLocaleString()} 行`
  exportButton.disabled = !markdown.trim()
  result.textContent = '文件已读取，准备按当前页面选项导出。'
} catch (error) {
  result.textContent = `读取 Markdown 失败：${error instanceof Error ? error.message : String(error)}`
}

exportButton.addEventListener('click', async () => {
  if (!markdown.trim()) return
  exportButton.disabled = true
  downloadLink.hidden = true
  pdfPreview.removeAttribute('data-ready')
  result.textContent = '正在渲染并分页，请稍候…'
  const startedAt = performance.now()
  const originalDispatchEvent = HTMLAnchorElement.prototype.dispatchEvent
  let capturedPdfUrl: string | undefined

  try {
    // 拦截 jsPDF 的自动下载，供测试页预览与保存，不触碰编辑器草稿。
    HTMLAnchorElement.prototype.dispatchEvent = function (event: Event): boolean {
      if (event.type === 'click' && this.download === fileName) {
        capturedPdfUrl = this.href
        return true
      }
      return originalDispatchEvent.call(this, event)
    }

    await exportMarkdownToA4Pdf(
      markdown,
      theme.variables as Record<string, string>,
      {
        fgColor: '#000000',
        headingColor: '#000000',
        accentColor: '#1d4ed8',
        fontScale: 1,
      },
      2,
      fileName,
      false,
      theme.cardClassName,
      undefined,
      { showPageNumbers: true, pageNumberColor: '#7e8ba6' },
    )
    await new Promise(resolve => window.setTimeout(resolve, 50))
    if (!capturedPdfUrl) throw new Error('PDF 未生成下载数据')

    const pdfBlob = await fetch(capturedPdfUrl).then(response => {
      if (!response.ok) throw new Error(`读取 PDF 失败：${response.status}`)
      return response.blob()
    })
    const bytes = new Uint8Array(await pdfBlob.arrayBuffer())
    const rawPdf = new TextDecoder('latin1').decode(bytes)
    const pageCount = (rawPdf.match(/\/Type\s*\/Page\b/g) ?? []).length
    const previewUrl = URL.createObjectURL(pdfBlob)
    const elapsedSeconds = (performance.now() - startedAt) / 1000

    downloadLink.href = previewUrl
    downloadLink.download = fileName
    downloadLink.hidden = false
    pdfPreview.src = previewUrl
    pdfPreview.dataset.ready = 'true'
    result.textContent = [
      '导出成功',
      `源文件：${sourceName}`,
      `PDF 页数：${pageCount}`,
      `文件大小：${(pdfBlob.size / 1024 / 1024).toFixed(2)} MiB`,
      `导出耗时：${elapsedSeconds.toFixed(1)} 秒`,
      '主题：经典图文；分辨率：2×；显示页码；无页眉页脚。',
    ].join('\n')
    document.body.dataset.result = 'pass'
  } catch (error) {
    result.textContent = `导出失败：${error instanceof Error ? error.message : String(error)}`
    document.body.dataset.result = 'fail'
  } finally {
    HTMLAnchorElement.prototype.dispatchEvent = originalDispatchEvent
    exportButton.disabled = false
  }
})
