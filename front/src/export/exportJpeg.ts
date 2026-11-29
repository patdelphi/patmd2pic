/** 将单张卡片导出为白色背景的 JPEG。 */
import { toCanvas } from 'html-to-image'
import { inlineComputedColors } from './inlineComputedStyles'
import { canvasToJpeg } from './canvasToJpeg'
import { prepareExportAssets } from './prepareExportAssets'
import { ensureFullHeightFits } from './fullHeightCapture'

export async function exportNodeToJpeg(node: HTMLElement, pixelRatio = 2): Promise<string> {
  await prepareExportAssets(node)
  ensureFullHeightFits(node, pixelRatio)
  const restore = inlineComputedColors(node)
  try {
    const canvas = await toCanvas(node, { pixelRatio, includeQueryParams: true })
    return canvasToJpeg(canvas)
  } finally {
    restore()
  }
}
