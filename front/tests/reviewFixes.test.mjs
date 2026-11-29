// 检查导出分页边界、尺寸限制和异步插图目标。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findPageCuts } from '../src/export/a4PageCuts.ts'
import { validateCaptureSize } from '../src/export/validateCaptureSize.ts'
import { isImageTargetUnchanged } from '../src/features/editor/imageTarget.ts'

test('分页避开内容块并拒绝无法放入页面的内容', () => {
  assert.deepEqual(findPageCuts(2200, 1000, [{ top: 950, bottom: 1080 }]), [0, 950, 1950, 2200])
  assert.throws(() => findPageCuts(2200, 1000, [{ top: 500, bottom: 1600 }]), /超过/)
})
test('捕获尺寸不得超过图像库上限', () => {
  assert.throws(() => validateCaptureSize(794, 9000, 2), /超过/)
})
test('图片读取期间文档或光标变化时拒绝插入', () => {
  const target = { doc: '甲', from: 1, to: 1 }
  assert.equal(isImageTargetUnchanged(target, { doc: '甲', from: 1, to: 1 }), true)
  assert.equal(isImageTargetUnchanged(target, { doc: '乙', from: 1, to: 1 }), false)
  assert.equal(isImageTargetUnchanged(target, { doc: '甲', from: 0, to: 0 }), false)
})

// 逻辑内容一致时，Windows 换行不应被误判为待更新。
test('Windows 换行与编辑器规范化后的换行内容等价', async () => {
 const {sameMarkdownContent}=await import('../src/features/preview/sameMarkdownContent.ts')
 assert.equal(sameMarkdownContent('甲\r\n乙\r丙','甲\n乙\n丙'),true)
 assert.equal(sameMarkdownContent('甲\n乙','甲\n丙'),false)
})
