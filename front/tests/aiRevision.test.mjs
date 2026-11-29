// AI 结果必须由用户选择替换或追加。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyAiResult, buildAiInput } from '../src/features/ai/aiRevision.ts'
test('替换及追加不修改传入文本', () => {
  assert.equal(applyAiResult('原文', '结果', 'replace'), '结果')
  assert.equal(applyAiResult('原文', '结果', 'append'), '原文\n\n结果')
  assert.equal(applyAiResult('', '结果', 'append'), '结果')
})
test('改写使用当前文档，生成使用用户主题', () => {
  assert.deepEqual(buildAiInput('generate', '主题', '正文'), { instruction: '', question: '主题' })
  assert.match(buildAiInput('polish', '', '正文').question, /正文/)
  assert.throws(() => buildAiInput('summary', '', ''))
})
