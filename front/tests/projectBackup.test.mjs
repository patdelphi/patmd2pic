// 项目备份应保留完整编辑状态，并拒绝格式错误的输入。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeProject, decodeProject } from '../src/state/projectBackup.ts'

test('项目备份保留正文、内嵌图片和外观', () => {
  const state = { markdown: '![图](data:image/png;base64,AA==)', cardThemeId: 'blueprint-grid', logo: { dataUrl: 'data:image/png;base64,AQ==' }, watermark: { text: '签名' } }
  assert.deepEqual(decodeProject(encodeProject(state)), state)
})

test('拒绝损坏、错误版本及无正文的项目', () => {
  for (const input of ['{', '{}', '{"format":"md2card-project","version":2,"editor":{}}', '{"format":"md2card-project","version":1,"editor":{"markdown":5}}', '{"format":"md2card-project","version":1,"editor":{}}']) {
    assert.throws(() => decodeProject(input))
  }
})
