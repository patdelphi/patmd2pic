// A4 末页应延续原文档底色，不能将渐变字符串当作画布纯色。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawA4Page } from '../src/export/drawA4Page.ts'

test('A4 末页用原图片最后一行铺满剩余区域', () => {
  const calls = []
  const context = { fillStyle: '', fillRect: (...args) => calls.push(['fill', ...args]), drawImage: (...args) => calls.push(['draw', ...args]) }
  const image = { naturalWidth: 794, naturalHeight: 1300 }
  drawA4Page(context, image, 1, 794, 1123)
  assert.equal(context.fillStyle, '#ffffff')
  assert.deepEqual(calls[1], ['draw', image, 0, 1299, 794, 1, 0, 0, 794, 1123])
  assert.deepEqual(calls[2], ['draw', image, 0, -1123, 794, 1300])
})
