import { ensureFullHeightFits } from './fullHeightCapture'
/** 逐张捕获并拼接卡片，避免同时保存全部中间画布。 */
import { toCanvas } from 'html-to-image'
import { inlineComputedColors } from './inlineComputedStyles'
import { createCardStitcher } from './stitchCardCanvases'
import { prepareExportAssets } from './prepareExportAssets'
import { cardExportError } from './captureCardPages'

export async function exportCardsToLongPng(nodes: HTMLElement[], pixelRatio = 2): Promise<Blob> {
  const sizes = nodes.map((node) => ({ width: node.offsetWidth * pixelRatio, height: node.offsetHeight * pixelRatio }))
  const stitcher = createCardStitcher(sizes)
  for (const [index, node] of nodes.entries()) {
    try {
      await prepareExportAssets(node)
    ensureFullHeightFits(node, pixelRatio)
      const restore = inlineComputedColors(node)
      try {
        const page = await toCanvas(node, { pixelRatio, includeQueryParams: true })
        stitcher.add(page)
      } finally {
        restore()
      }
    } catch (cause) {
      throw cardExportError(index, cause)
    }
  }
  const canvas = stitcher.finish()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('长图生成失败，请降低分辨率或分批导出')
  return blob
}
