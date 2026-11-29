// 长图拼接尺寸、顺序及浏览器限制的回归测试。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stitchCardCanvases, createCardStitcher } from '../src/export/stitchCardCanvases.ts'

test('按顺序拼接全部卡片，输出尺寸等于各页高度之和', () => {
  const draws = []
  const result = { width: 0, height: 0, getContext: () => ({ drawImage: (...args) => draws.push(args) }) }
  const pages = [{ width: 300, height: 400 }, { width: 300, height: 500 }]
  const output = stitchCardCanvases(pages, () => result)
  assert.equal(output.width, 300)
  assert.equal(output.height, 900)
  assert.deepEqual(draws, [[pages[0], 0, 0], [pages[1], 0, 400]])
})

test('空内容、尺寸不匹配或超出画布限制时明确失败', () => {
  assert.throws(() => stitchCardCanvases([], () => ({})), /卡片/)
  assert.throws(() => stitchCardCanvases([{ width: 100, height: 100 }, { width: 101, height: 100 }], () => ({})), /尺寸/)
  assert.throws(() => stitchCardCanvases([{ width: 1000, height: 40000 }], () => ({})), /限制/)
  assert.throws(() => stitchCardCanvases([{ width: 100, height: 100 }], () => ({ getContext: () => null })), /画布/)
})

test('逐页拼接时缺页或尺寸变化不能生成长图', () => {
  const output = { width: 0, height: 0, getContext: () => ({ drawImage: () => {} }) }
  const stitcher = createCardStitcher([{ width: 10, height: 20 }, { width: 10, height: 20 }], () => output)
  stitcher.add({ width: 10, height: 20 })
  assert.throws(() => stitcher.finish(), /缺少/)
  assert.throws(() => stitcher.add({ width: 11, height: 20 }), /尺寸/)
  stitcher.add({ width: 10, height: 20 })
  assert.equal(stitcher.finish(), output)
})
