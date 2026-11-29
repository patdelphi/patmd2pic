import { toPng } from 'html-to-image'
import { inlineComputedColors } from './inlineComputedStyles'
import { prepareExportAssets } from './prepareExportAssets'
import { ensureFullHeightFits } from './fullHeightCapture'

export async function exportNodeToPng(node: HTMLElement, pixelRatio = 2): Promise<string> {
  await prepareExportAssets(node)
  ensureFullHeightFits(node, pixelRatio)
  const restore = inlineComputedColors(node)
  try {
    return await toPng(node, { pixelRatio, includeQueryParams: true })
  } finally {
    restore()
  }
}
