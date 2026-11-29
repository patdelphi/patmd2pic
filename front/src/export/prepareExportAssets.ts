/** 准备字体和图片，并检查浏览器是否允许读取图片资源。 */
import { waitForRenderAssets } from '@/features/preview/waitForRenderAssets'
import { ensureExportImagesReadable } from './ensureExportImagesReadable'

export async function prepareExportAssets(node: HTMLElement): Promise<void> {
  await waitForRenderAssets(node, document.fonts.ready)
  await ensureExportImagesReadable(node)
}
