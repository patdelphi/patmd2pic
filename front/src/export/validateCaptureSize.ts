/** 捕获前限制物理画布尺寸，避免浏览器生成空白图像。 */
export function validateCaptureSize(width: number, height: number, pixelRatio: number): void {
  if (![width, height, pixelRatio].every(Number.isFinite) || width <= 0 || height <= 0 || pixelRatio <= 0) {
    throw new Error('导出尺寸无效')
  }
  const physicalWidth = Math.ceil(width * pixelRatio)
  const physicalHeight = Math.ceil(height * pixelRatio)
  if (physicalWidth > 16384 || physicalHeight > 16384 || physicalWidth * physicalHeight > 64_000_000) {
    throw new Error('文档超过画布限制，请降低导出分辨率或拆分导出')
  }
}
