/** 将旧版内置 Logo 清除，不影响用户上传的图片及其他设置。 */
export function removeLegacyDefaultLogo<T extends { dataUrl: string | null }>(logo: T, legacyUrl: string): T {
  return logo.dataUrl === legacyUrl ? { ...logo, dataUrl: null } : logo
}
