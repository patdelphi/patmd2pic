// JPEG 使用白底承接透明像素，同时保留卡片原有背景。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canvasToJpeg } from '../src/export/canvasToJpeg.ts'

test('按尺寸先铺白底，再绘制原卡片并输出 JPEG', () => {
  const calls = []
  const ctx = { fillStyle: '', fillRect: (...args) => calls.push(['fill', ctx.fillStyle, ...args]), drawImage: (...args) => calls.push(['draw', ...args]) }
  const target = { width: 0, height: 0, getContext: () => ctx, toDataURL: (type, quality) => { calls.push(['encode', type, quality]); return 'data:image/jpeg;base64,AA==' } }
  const source = { width: 200, height: 300 }
  assert.equal(canvasToJpeg(source, () => target), 'data:image/jpeg;base64,AA==')
  assert.equal(target.width, 200)
  assert.equal(target.height, 300)
  assert.deepEqual(calls, [['fill', '#ffffff', 0, 0, 200, 300], ['draw', source, 0, 0], ['encode', 'image/jpeg', 0.95]])
})

test('画布或 JPEG 编码失败时明确报错', () => {
  assert.throws(() => canvasToJpeg({ width: 0, height: 1 }, () => ({})), /尺寸/)
  assert.throws(() => canvasToJpeg({ width: 1, height: 1 }, () => ({ getContext: () => null })), /画布/)
  assert.throws(() => canvasToJpeg({ width: 1, height: 1 }, () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:,' })), /JPEG/)
})
