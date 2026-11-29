// 校验会话；拒绝请求后返回空值，阻止路由继续处理。
export function getBearer(request) {
  const header = request.headers.authorization ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header)
  return match?.[1] ?? null
}

export async function authenticateRequest(request, reply, readDb, now, ttl) {
  const token = getBearer(request)
  if (token) {
    const db = await readDb()
    const session = db.sessions.find((item) =>
      item.token === token && now - new Date(item.createdAt).getTime() < ttl,
    )
    const user = session ? db.users.find((item) => item.id === session.userId) : null
    if (user) return { db, user, token }
  }
  reply.code(401).send({ error: 'unauthorized', message: '请先登录' })
  return null
}
