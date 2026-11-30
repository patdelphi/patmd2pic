// 检查标题大纲与原文位置对应，代码围栏中的井号不是标题。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { documentOutline } from '../src/features/editor/documentOutline.ts'

test('提取 ATX 和 Setext 标题并保留原文偏移', () => {
  const source = '# 标题\n\n```md\n# 代码\n```\n\n次级标题\n---\n\n## 结尾'
  const headings = documentOutline(source)
  assert.deepEqual(headings.map(item => [item.title, item.level]), [['标题', 1], ['次级标题', 2], ['结尾', 2]])
  assert.deepEqual(headings.map(item => source.slice(item.from, item.from + 2)), ['# ', '次级', '##'])
})
