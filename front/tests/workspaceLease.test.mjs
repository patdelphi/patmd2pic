// 同一时间只允许一个标签页持有工作区写入锁。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acquireWorkspaceLease } from '../src/state/workspaceLease.ts'

test('写入锁由浏览器仲裁，第二个标签无法持有', async () => {
  let locked = false
  const manager = { async request(_name, _options, callback) {
    if (locked) return callback(null)
    locked = true
    try { return await callback({ name: 'test' }) } finally { locked = false }
  } }
  const first = await acquireWorkspaceLease(manager), second = await acquireWorkspaceLease(manager)
  assert.equal(first.acquired, true); assert.equal(second.acquired, false)
  first.release(); await new Promise(resolve => setTimeout(resolve, 0))
  const third = await acquireWorkspaceLease(manager); assert.equal(third.acquired, true); third.release()
})
test('不支持浏览器锁时禁止写入', async () => {
  assert.equal((await acquireWorkspaceLease(undefined)).acquired, false)
  assert.equal((await acquireWorkspaceLease({ request() { throw new Error('denied') } })).acquired, false)
})
