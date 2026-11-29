/** 将等宽卡片按顺序拼成长图，并限制画布大小。 */
export function createCardStitcher(
  pages: readonly { width: number; height: number }[],
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): { add: (page: HTMLCanvasElement) => void; finish: () => HTMLCanvasElement } {
  if (!pages.length) throw new Error('没有可导出的卡片')
  const width = pages[0]!.width
  let height = 0
  for (const page of pages) {
    if (!Number.isSafeInteger(page.width) || !Number.isSafeInteger(page.height) || page.width !== width || page.height <= 0 || width <= 0) {
      throw new Error('卡片尺寸无效或不一致')
    }
    height += page.height
  }
  // 限制单边和总像素，避免浏览器因超大画布崩溃。
  if (!Number.isSafeInteger(height) || width > 32767 || height > 32767 || width * height > 64_000_000) {
    throw new Error('长图超过画布限制，请降低分辨率或分批导出')
  }
  const canvas = createCanvas()
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context || canvas.width !== width || canvas.height !== height) throw new Error('无法创建长图画布')
  let y = 0
  let index = 0
  return {
    add(page: HTMLCanvasElement) {
      const expected = pages[index]
      if (!expected || page.width !== expected.width || page.height !== expected.height) throw new Error('卡片尺寸与预期不一致')
      context.drawImage(page, 0, y)
      y += page.height
      index++
    },
    finish() {
      if (index !== pages.length) throw new Error('长图缺少卡片')
      return canvas
    },
  }
}

export function stitchCardCanvases(
  pages: readonly HTMLCanvasElement[],
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): HTMLCanvasElement {
  const stitcher = createCardStitcher(pages, createCanvas)
  for (const page of pages) stitcher.add(page)
  return stitcher.finish()
}
