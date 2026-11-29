// A4 长文捕获前检查物理画布限制，避免输出空白文件。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateCaptureSize } from '../src/export/validateCaptureSize.ts'

test('正常尺寸可捕获，超高、超面积和无效尺寸明确报错', () => {
  assert.doesNotThrow(() => validateCaptureSize(794, 1123, 2))
  assert.throws(() => validateCaptureSize(794, 17000, 2), /限制/)
  assert.throws(() => validateCaptureSize(4000, 5000, 2), /限制/)
  assert.throws(() => validateCaptureSize(0, 100, 1), /尺寸/)
  assert.throws(() => validateCaptureSize(100, 100, NaN), /尺寸/)
})
