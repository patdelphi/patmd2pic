// 清除旧版内置 Logo，保留用户自行上传的图片。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { removeLegacyDefaultLogo } from '../src/state/defaultLogo.ts'

test('只移除旧版默认图片，保留其他 Logo 与设置', () => {
  assert.deepEqual(removeLegacyDefaultLogo({ dataUrl: 'old-default', size: 30 }, 'old-default'), { dataUrl: null, size: 30 })
  assert.deepEqual(removeLegacyDefaultLogo({ dataUrl: 'my-logo', size: 30 }, 'old-default'), { dataUrl: 'my-logo', size: 30 })
  assert.deepEqual(removeLegacyDefaultLogo({ dataUrl: null, size: 30 }, 'old-default'), { dataUrl: null, size: 30 })
})
