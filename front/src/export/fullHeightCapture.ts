import { cardContentFits } from '../features/preview/cardContentFits.ts'
/** 检查全文单图的画布尺寸和横向内容，避免导出时静默裁切。 */
import { validateCaptureSize } from './validateCaptureSize.ts'

export function validateFullHeightCapture(width: number, height: number, pixelRatio: number): void {
  validateCaptureSize(width, height, pixelRatio)
  // html-to-image 超过此值会自动缩放，不能作为完整原尺寸导出。
  if (Math.ceil(width * pixelRatio) > 16384 || Math.ceil(height * pixelRatio) > 16384) {
    throw new Error('全文图片超过画布限制，请降低导出分辨率或拆分内容')
  }
}

export function ensureFullHeightFits(node: HTMLElement, pixelRatio: number): void {
  validateFullHeightCapture(node.offsetWidth, node.offsetHeight, pixelRatio)
  if (!node.classList.contains('card-full-height') && !cardContentFits(node)) throw new Error('卡片内容超出边界，请启用自动分页或全文模式')
  for (const element of node.querySelectorAll<HTMLElement>('.markdown-card-body, .markdown-card-body pre, .markdown-card-body table, .markdown-card-body table *')) {
    if (element.clientWidth > 0 && element.scrollWidth > element.clientWidth + 1) {
      throw new Error('内容宽度超出图片，请调整内容或卡片宽度')
    }
  }
}
