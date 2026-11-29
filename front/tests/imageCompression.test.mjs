// 图片压缩尺寸计算应保留比例且不放大小图。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compressedSize } from '../src/features/editor/imageCompression.ts'

test('按最长边缩小，保持宽高比', () => {
  assert.deepEqual(compressedSize(4000, 2000, 1600), { width: 1600, height: 800 })
  assert.deepEqual(compressedSize(300, 600, 1600), { width: 300, height: 600 })
  assert.throws(() => compressedSize(0, 200, 1600))
})
