/** 校验外部草稿的基础类型，同时允许旧版本缺少新字段。 */
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function checkFields(value: Record<string, unknown>, names: string[], test: (item: unknown) => boolean): boolean {
  return names.every(name => !Object.hasOwn(value, name) || test(value[name]))
}

export function isValidEditorPayload(value: unknown): value is Record<string, unknown> {
  if (!record(value)) return false
  const string = (item: unknown) => typeof item === 'string'
  const number = (item: unknown) => typeof item === 'number' && Number.isFinite(item)
  const nullableString = (item: unknown) => item === null || string(item)
  if (!checkFields(value, ['markdown', 'cardThemeId', 'appTheme', 'backgroundId', 'overlayId', 'headerText', 'footerText'], string)) return false
  if (!checkFields(value, ['fgColor', 'headingColor', 'accentColor', 'pageNumberColor', 'fontFamily'], nullableString)) return false
  if (!checkFields(value, ['lockRatio35', 'splitMode', 'autoPagination', 'fullHeight', 'splitHeadings', 'splitWideTables', 'hideOverflow', 'showPageNumbers'], item => typeof item === 'boolean')) return false
  if (!checkFields(value, ['cardWidth', 'cardHeight', 'fontScale', 'previewZoom', 'exportScale'], item => number(item) && (item as number) > 0)) return false
  if (!checkFields(value, ['activeCardIndex'], number)) return false
  if (Object.hasOwn(value, 'logo')) {
    if (!record(value.logo)) return false
    if (!checkFields(value.logo, ['dataUrl'], nullableString) || !checkFields(value.logo, ['position'], string) ||
      !checkFields(value.logo, ['size', 'radius', 'opacity'], number)) return false
  }
  if (Object.hasOwn(value, 'watermark')) {
    if (!record(value.watermark)) return false
    if (!checkFields(value.watermark, ['enabled'], item => typeof item === 'boolean') ||
      !checkFields(value.watermark, ['text', 'position'], string) ||
      !checkFields(value.watermark, ['color'], nullableString) ||
      !checkFields(value.watermark, ['opacity', 'fontSize', 'rotate'], number)) return false
  }
  if (Object.hasOwn(value, 'cardOverrides')) {
    if (!Array.isArray(value.cardOverrides) || value.cardOverrides.length > 100 || value.cardOverrides.some(item =>
      !record(item) || !Number.isSafeInteger(item.index) || (item.index as number) < 0 ||
      typeof item.content !== 'string' || item.content.length > 200000 || !record(item.style) ||
      !checkFields(item.style, ['theme', 'background', 'header', 'footer'], string))) return false
  }
  return true
}
