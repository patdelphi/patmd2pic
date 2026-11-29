// 超过图片库的画布尺寸上限时应报错，不能静默缩小或截断。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateFullHeightCapture } from '../src/export/fullHeightCapture.ts'
test('全文单图在安全范围内允许导出，超限给出明确提示', () => {
  assert.doesNotThrow(() => validateFullHeightCapture(440, 6000, 2))
  assert.throws(() => validateFullHeightCapture(440, 9000, 2), /降低导出分辨率/)
  assert.throws(() => validateFullHeightCapture(5000, 15000, 1), /画布限制/)
})
