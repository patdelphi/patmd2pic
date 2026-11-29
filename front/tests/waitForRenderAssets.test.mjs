// 渲染资源就绪检查的行为测试。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { waitForRenderAssets } from '../src/features/preview/waitForRenderAssets.ts'

test('等待字体和图片解码', async () => {
  let resolveFont
  let resolveImage
  const font = new Promise((resolve) => { resolveFont = resolve })
  const image = new Promise((resolve) => { resolveImage = resolve })
  let finished = false
  const ready = waitForRenderAssets({ querySelectorAll: (selector) => selector === 'img' ? [{ decode: () => image }] : [] }, font)
    .then(() => { finished = true })
  resolveFont()
  await Promise.resolve()
  assert.equal(finished, false)
  resolveImage()
  await ready
  assert.equal(finished, true)
})

test('图片解码失败时返回可识别的错误', async () => {
  await assert.rejects(waitForRenderAssets({ querySelectorAll: (selector) => selector === 'img' ? [{ decode: async () => { throw Error('broken') } }] : [] }, Promise.resolve()), /图片/)
})

test('等待期间取消会立即结束', async () => {
  const controller = new AbortController()
  const pending = waitForRenderAssets({ querySelectorAll: () => [] }, new Promise(() => {}), controller.signal)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})

test('图片或字体一直未就绪时及时报错', async () => {
  await assert.rejects(waitForRenderAssets({ querySelectorAll: () => [] }, new Promise(() => {}), undefined, 10), /超时/)
  await assert.rejects(waitForRenderAssets({ querySelectorAll: (selector) => selector === 'img' ? [{ decode: () => new Promise(() => {}) }] : [] }, Promise.resolve(), undefined, 10), /超时/)
})

test('等待异步图表完成再进行资源测量', async () => {
  let pending = true
  let trigger
  const original = globalThis.MutationObserver
  globalThis.MutationObserver = class {
    constructor(callback) { trigger = callback }
    observe() {}
    disconnect() {}
  }
  try {
    const root = { querySelectorAll(selector) {
      return selector === '[data-diagram-state="pending"]' && pending ? [{}] : []
    } }
    let finished = false
    const ready = waitForRenderAssets(root, Promise.resolve()).then(() => { finished = true })
    await Promise.resolve()
    assert.equal(finished, false)
    pending = false
    trigger()
    await ready
    assert.equal(finished, true)
  } finally {
    globalThis.MutationObserver = original
  }
})

test('字体失败时即使图表未完成也及时返回错误', async () => {
  const original = globalThis.MutationObserver
  globalThis.MutationObserver = class { observe() {} disconnect() {} }
  try {
    const root = { querySelectorAll: selector => selector === '[data-diagram-state="pending"]' ? [{}] : [] }
    await assert.rejects(waitForRenderAssets(root, Promise.reject(new Error('字体失败')), undefined, 20), /字体失败/)
  } finally { globalThis.MutationObserver = original }
})
