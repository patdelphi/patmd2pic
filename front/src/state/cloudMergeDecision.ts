/** 决定云端读取后是否可以自动合并，保护读取期间的新编辑。 */
export function decideCloudMerge(input: {
  requestRevision: number
  currentRevision: number
  localTimestamp: number
  cloudTimestamp: number
  hasCloudState: boolean
}): 'conflict' | 'cloud' | 'local' {
  if (input.requestRevision !== input.currentRevision) return 'conflict'
  if (input.hasCloudState && input.requestRevision > 0) return 'conflict'
  if (input.hasCloudState && input.cloudTimestamp > input.localTimestamp) return 'cloud'
  return 'local'
}
