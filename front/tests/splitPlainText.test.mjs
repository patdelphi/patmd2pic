// 纯文本段落拆分时保证字符和图形簇完整。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitPlainText } from '../src/features/preview/splitPlainText.ts'

test('连续拆分不丢字且不拆开 emoji 或组合字符', () => {
  const source = '甲👩‍👩‍👧‍👦e\u0301乙中文'
  const parts = splitPlainText(source)
  assert.ok(parts)
  assert.equal(parts.join(''), source)
  const segments = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(source)].map((s) => s.segment)
  assert.ok(segments.slice(1).some((_, i) => segments.slice(0, i + 1).join('') === parts[0]))
})

test('不足两个图形簇不能拆分', () => {
  assert.equal(splitPlainText(''), null)
  assert.equal(splitPlainText('👩‍👩‍👧‍👦'), null)
})
