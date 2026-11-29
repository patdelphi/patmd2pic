/** 异步读取图片时校验文档和选择区没有变化。 */
export type ImageTarget = { doc: string; from: number; to: number }
export function isImageTargetUnchanged(before: ImageTarget, after: ImageTarget): boolean {
  return before.doc === after.doc && before.from === after.from && before.to === after.to
}
