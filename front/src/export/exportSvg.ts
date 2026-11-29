import { toSvg } from 'html-to-image'
import { inlineComputedColors } from './inlineComputedStyles'
import { prepareExportAssets } from './prepareExportAssets'
import { ensureFullHeightFits } from './fullHeightCapture'

export async function exportNodeToSvg(node: HTMLElement): Promise<string> {
  await prepareExportAssets(node)
  ensureFullHeightFits(node, 1)
  const restore = inlineComputedColors(node)
  try {
    const dataUrl = await toSvg(node, {
      includeQueryParams: true,
    })
    // html-to-image 返回 data URL；下载和 ZIP 需要实际 SVG 文本。
    const response = await fetch(dataUrl)
    if (!response.ok) throw new Error('SVG 数据读取失败')
    return await response.text()
  } finally {
    restore()
  }
}
