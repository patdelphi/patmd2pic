/** 在本地浏览器检查 A4 图片版和文字版 PDF 的图表与代码块排版。 */
import { prepareA4TextDocument } from '@/export/exportA4TextPdf'
import { exportMarkdownToA4Pdf } from '@/export/exportPdf'
import { getCardTheme } from '@/themes/cardThemes'

const markdown = [
  '# A4 可读性测试',
  '',
  '```mermaid',
  'flowchart LR',
  'A[浅底深字] --> B[主题文字]',
  '```',
  '',
  '```text',
  'W'.repeat(1600),
  '```',
].join('\n')

const result = document.querySelector<HTMLElement>('#result')!
const preview = document.querySelector<HTMLElement>('#preview')!
const pdfPreview = document.querySelector<HTMLIFrameElement>('#pdf-preview')!
const exportButton = document.querySelector<HTMLButtonElement>('#export-image')!
const themes = ['xhs-pro', 'dark-tech', 'mint-fresh']
let imageTheme = getCardTheme('xhs-pro')

try {
  const checks = []
  for (const themeId of themes) {
    const theme = getCardTheme(themeId)
    const prepared = await prepareA4TextDocument(markdown, theme.variables, {}, theme.cardClassName)
    const doc = prepared.iframe.contentDocument!
    const view = prepared.iframe.contentWindow!
    const body = doc.querySelector<HTMLElement>('.markdown-card-body')!
    const label = doc.querySelector<HTMLElement>('[data-diagram-kind="mermaid"] .nodeLabel')
    const pre = doc.querySelector<HTMLElement>('.a4-text-content pre')
    const code = pre?.querySelector<HTMLElement>('code')
    checks.push({
      theme: themeId,
      state: doc.querySelector('[data-diagram-state]')?.getAttribute('data-diagram-state'),
      labelText: label?.textContent,
      labelColor: label ? view.getComputedStyle(label).color : null,
      expectedColor: view.getComputedStyle(body).color,
      preOverflow: pre ? view.getComputedStyle(pre).overflowX : null,
      codeOverflow: code ? view.getComputedStyle(code).overflowX : null,
      preScroll: pre ? pre.scrollWidth - pre.clientWidth : null,
      codeScroll: code ? code.scrollWidth - code.clientWidth : null,
    })
    if (themeId === 'xhs-pro') {
      imageTheme = theme
      Object.assign(prepared.iframe.style, { position: 'static', left: 'auto', top: 'auto' })
      preview.append(prepared.iframe)
    } else {
      prepared.dispose()
    }
  }
  const passed = checks.every(check =>
    check.state === 'ready' &&
    check.labelText?.includes('浅底深字') &&
    check.labelColor === check.expectedColor &&
    check.preOverflow === 'visible' &&
    check.codeOverflow === 'visible' &&
    check.preScroll !== null && check.preScroll <= 1 &&
    check.codeScroll !== null && check.codeScroll <= 1,
  )
  document.body.dataset.result = passed ? 'pass' : 'fail'
  result.textContent = `${passed ? '通过' : '失败'}\n${JSON.stringify(checks, null, 2)}`
} catch (error) {
  document.body.dataset.result = 'error'
  result.textContent = error instanceof Error ? error.stack || error.message : String(error)
}

exportButton.addEventListener('click', async () => {
  exportButton.disabled = true
  const originalDispatchEvent = HTMLAnchorElement.prototype.dispatchEvent
  let capturedPdfUrl: string | undefined
  try {
    // 捕获 jsPDF 创建的 Blob 地址供浏览器内查看，避免测试触发实际下载。
    HTMLAnchorElement.prototype.dispatchEvent = function (event: Event): boolean {
      if (event.type === 'click' && this.download === 'a4-readability-smoke.pdf') {
        capturedPdfUrl = this.href
        return true
      }
      return originalDispatchEvent.call(this, event)
    }
    await exportMarkdownToA4Pdf(markdown, imageTheme.variables, {}, 2, 'a4-readability-smoke.pdf', false, imageTheme.cardClassName)
    await new Promise(resolve => window.setTimeout(resolve, 50))
    if (!capturedPdfUrl) throw new Error('没有生成 PDF 下载地址')
    pdfPreview.src = capturedPdfUrl
    pdfPreview.dataset.ready = 'true'
    result.textContent += '\n\n图片版一页 PDF 导出完成。'
    document.body.dataset.imageExport = 'pass'
  } catch (error) {
    result.textContent += `\n\n图片版导出失败：${error instanceof Error ? error.message : String(error)}`
    document.body.dataset.imageExport = 'fail'
  } finally {
    HTMLAnchorElement.prototype.dispatchEvent = originalDispatchEvent
    exportButton.disabled = false
  }
})
