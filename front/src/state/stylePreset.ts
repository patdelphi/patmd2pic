/** 从编辑状态提取可复用的外观设置，不保存用户正文。 */
const STYLE_KEYS = ['cardThemeId', 'cardWidth', 'cardHeight', 'lockRatio35', 'fontScale', 'backgroundId', 'overlayId', 'fgColor', 'headingColor', 'accentColor', 'pageNumberColor', 'fontFamily', 'watermark', 'logo', 'headerText', 'footerText', 'showPageNumbers'] as const
export function createStylePreset(state: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(STYLE_KEYS.filter(key => Object.hasOwn(state, key)).map(key => [key, state[key]]))
}
