// 使用隔离临时数据运行真实 HTTP 接口测试，不接触现有工作区数据库。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, cp, symlink, mkdir, copyFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'

const enabled = process.env.MD2CARD_HTTP_TEST === '1'
const backend = fileURLToPath(new URL('..', import.meta.url))

test('认证和工作区乐观锁真实 HTTP 行为', { skip: enabled ? false : '未启用隔离 HTTP 测试', timeout: 45000 }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'md2card-http-'))
  await cp(join(backend, 'src'), join(folder, 'src'), { recursive: true })
  await cp(join(backend, 'package.json'), join(folder, 'package.json'))
  await symlink(resolve(backend, 'node_modules'), join(folder, 'node_modules'), 'junction')
  const reservation = createServer()
  await new Promise((resolvePort, reject) => reservation.once('error', reject).listen(0, '127.0.0.1', resolvePort))
  const port = reservation.address().port
  await new Promise(resolveClose => reservation.close(resolveClose))
  let child = spawn(process.execPath, [join(folder, 'src', 'server.js')], {
    cwd: folder, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: 'ignore',
  })
  const base = `http://127.0.0.1:${port}`
  try {
    let ready = false
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(`测试服务退出：${child.exitCode}`)
      try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break } } catch {}
      await new Promise(resolveDelay => setTimeout(resolveDelay, 100))
    }
    assert.ok(ready, '测试服务未就绪')
    for (const endpoint of ['/api/me', '/api/workspace']) {
      const unauthorized = await fetch(`${base}${endpoint}`)
      assert.equal(unauthorized.status, 401)
      assert.equal((await unauthorized.json()).error, 'unauthorized')
    }
    const signup = await fetch(`${base}/api/auth/signup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '测试用户', email: 'test@example.invalid', password: 'test-password' }),
    })
    assert.equal(signup.status, 201)
    const { token } = await signup.json()
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    const initial = await (await fetch(`${base}/api/workspace`, { headers })).json()
    const version = initial.workspace.updatedAt
    const write = markdown => fetch(`${base}/api/workspace`, {
      method: 'PUT', headers: { ...headers, 'X-Workspace-Version': version },
      body: JSON.stringify({ editorState: { markdown } }),
    })
    const firstContent = '设备一 ![图](data:image/png;base64,YWJj)'
    const first = await write(firstContent)
    assert.equal(first.status, 200)
    const stale = await write('设备二')
    assert.equal(stale.status, 409)
    assert.equal((await stale.json()).workspace.editorState.markdown, firstContent)
    assert.equal((await (await fetch(`${base}/api/workspace`, { headers })).json()).workspace.editorState.markdown, firstContent)
    const nextVersion = (await first.json()).workspace.updatedAt
    const concurrent = await Promise.all(['并发甲', '并发乙'].map(markdown => fetch(`${base}/api/workspace`, {
      method: 'PUT', headers: { ...headers, 'X-Workspace-Version': nextVersion },
      body: JSON.stringify({ editorState: { markdown } }),
    })))
    assert.deepEqual(concurrent.map(response => response.status).sort(), [200, 409])
    const oversized = await fetch(`${base}/api/workspace`, {
      method: 'PUT', headers,
      body: JSON.stringify({ editorState: { markdown: 'x'.repeat(1_100_000) } }),
    })
    assert.equal(oversized.status, 413)
    assert.equal((await oversized.json()).error, 'payload_too_large')
    const beforeBackup = (await (await fetch(`${base}/api/workspace`, { headers })).json()).workspace
    const backup = join(folder, 'db.backup.json')
    await copyFile(join(folder, 'data', 'db.json'), backup, constants.COPYFILE_EXCL)
    const restoredFolder = await mkdtemp(join(tmpdir(), 'md2card-restored-'))
    await cp(join(folder, 'src'), join(restoredFolder, 'src'), { recursive: true })
    await cp(join(folder, 'package.json'), join(restoredFolder, 'package.json'))
    await symlink(resolve(backend, 'node_modules'), join(restoredFolder, 'node_modules'), 'junction')
    await mkdir(join(restoredFolder, 'data'))
    await copyFile(backup, join(restoredFolder, 'data', 'db.json'), constants.COPYFILE_EXCL)
    const stopped = new Promise(resolveExit => child.once('exit', resolveExit))
    child.kill()
    await stopped
    child = spawn(process.execPath, [join(restoredFolder, 'src', 'server.js')], {
      cwd: restoredFolder, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: 'ignore',
    })
    let restoredReady = false
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error(`恢复测试服务退出：${child.exitCode}`)
      try { if ((await fetch(`${base}/api/health`)).ok) { restoredReady = true; break } } catch {}
      await new Promise(resolveDelay => setTimeout(resolveDelay, 100))
    }
    assert.ok(restoredReady, '恢复测试服务未就绪')
    const afterRestore = (await (await fetch(`${base}/api/workspace`, { headers })).json()).workspace
    assert.deepEqual(afterRestore, beforeBackup)
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolveExit => child.once('exit', resolveExit))
      child.kill()
      await exited
    }
  }
})
