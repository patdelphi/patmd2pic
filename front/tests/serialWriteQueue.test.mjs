// 同一客户端的写入必须按顺序执行，失败不能阻塞后续任务。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSerialWriteQueue } from '../src/state/serialWriteQueue.ts'

test('慢请求未完成时后续请求不能先写入', async () => {
  const queue = createSerialWriteQueue()
  let release
  const wait = new Promise((resolve) => { release = resolve })
  const events = []
  const first = queue.enqueue(async () => { events.push('first-start'); await wait; events.push('first-end') })
  const second = queue.enqueue(async () => { events.push('second') })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(events, ['first-start'])
  release()
  await Promise.all([first, second])
  assert.deepEqual(events, ['first-start', 'first-end', 'second'])
})

test('失败后队列继续执行；失效的排队任务不再写入', async () => {
  const queue = createSerialWriteQueue()
  await assert.rejects(queue.enqueue(async () => { throw Error('failed') }), /failed/)
  let release
  const wait = new Promise((resolve) => { release = resolve })
  const first = queue.enqueue(async () => { await wait })
  let called = false
  const second = queue.enqueue(async () => { called = true })
  const rejected = assert.rejects(second, { name: 'AbortError' })
  await new Promise((resolve) => setTimeout(resolve, 0))
  queue.invalidate()
  release()
  await first
  await rejected
  assert.equal(called, false)
  assert.equal(await queue.enqueue(async () => 'ok'), 'ok')
})
