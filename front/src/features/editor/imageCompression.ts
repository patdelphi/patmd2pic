/** 按最长边压缩静态照片，保留透明背景并避免输出更大的文件。 */
export function compressedSize(width: number, height: number, max: number) {
  if (![width, height, max].every(value => Number.isFinite(value) && value > 0)) throw new Error('图片尺寸无效')
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export async function compressImage(file: File): Promise<File> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('仅支持压缩静态 JPEG、PNG 和 WebP 图片')
  const image = await createImageBitmap(file)
  try {
    const size = compressedSize(image.width, image.height, 1600)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法创建图片画布')
    context.drawImage(image, 0, 0, size.width, size.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.82))
    if (!blob || blob.type !== 'image/webp') throw new Error('浏览器不支持 WebP 压缩')
    return blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' }) : file
  } finally { image.close() }
}
