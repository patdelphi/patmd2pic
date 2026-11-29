/** 根据用户选择保留或放弃待同步模板。 */
export function resolveTemplateConflict<T>(choice: 'local' | 'cloud', pending: T | null, cloud: T) {
  return choice === 'cloud'
    ? { pending: null, displayed: cloud }
    : { pending, displayed: pending ?? cloud }
}
