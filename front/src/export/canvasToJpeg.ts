/** 将卡片画布叠在白底上，保留原背景并消除 JPEG 的透明区域。 */
export function canvasToJpeg(
  source: HTMLCanvasElement,
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): string {
  if (source.width <= 0 || source.height <= 0) throw new Error('卡片尺寸无效')
  const canvas = createCanvas()
  canvas.width = source.width
  canvas.height = source.height
  const context = canvas.getContext('2d')
  if (!context || canvas.width !== source.width || canvas.height !== source.height) throw new Error('无法创建 JPEG 画布')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(source, 0, 0)
  const data = canvas.toDataURL('image/jpeg', 0.95)
  if (!data.startsWith('data:image/jpeg;base64,')) throw new Error('JPEG 编码失败')
  return data
}
