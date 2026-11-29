/** 绘制 A4 页面，使用文档末行的背景填充最后一页的空白。 */
export function drawA4Page(ctx: CanvasRenderingContext2D, img: HTMLImageElement, index: number, width: number, pageHeight: number): void {
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, pageHeight)
  // 渐变和图案不能赋给 fillStyle；沿用原图最后一行可保持背景颜色。
  ctx.drawImage(img, 0, img.naturalHeight - 1, img.naturalWidth, 1, 0, 0, width, pageHeight)
  ctx.drawImage(img, 0, -index * pageHeight, width, img.naturalHeight)
}
