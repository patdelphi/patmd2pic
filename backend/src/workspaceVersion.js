// 生成受版本保护的工作区更新，旧客户端无版本头时保持兼容。
export function prepareWorkspaceUpdate(current, body, expectedVersion, now = Date.now()) {
  if (expectedVersion !== undefined && expectedVersion !== current.updatedAt) {
    return { conflict: true, workspace: current }
  }
  const previousTime = Date.parse(current.updatedAt)
  const nextTime = Number.isFinite(previousTime) ? Math.max(now, previousTime + 1) : now
  return {
    conflict: false,
    workspace: { ...current, ...body, userId: current.userId, updatedAt: new Date(nextTime).toISOString() },
  }
}
