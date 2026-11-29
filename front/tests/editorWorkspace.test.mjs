// 验证本地文件读取与编辑区分栏比例的边界。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readLocalMarkdown } from '../src/features/editor/localMarkdownFile.ts'
import { editorSplitRatio } from '../src/features/editor/editorSplitRatio.ts'

test('读取 UTF-8 Markdown 并移除文件头 BOM', async () => {
 assert.equal(await readLocalMarkdown({text:async()=> '\uFEFF# 标题\n正文'},'原文',()=> '原文'),'# 标题\n正文')
})
test('读取期间正文变化时保留新修改', async () => {
 await assert.rejects(readLocalMarkdown({text:async()=> '文件'},'原文',()=> '新修改'),/文档已修改/)
})
test('拖动分隔条时限制比例，窄窗口也保留两侧空间', () => {
 assert.equal(editorSplitRatio(200,0,400),0.5)
 assert.equal(editorSplitRatio(0,0,400),0.4)
 assert.equal(editorSplitRatio(400,0,400),0.6)
 assert.equal(editorSplitRatio(100,0,200),0.5)
 assert.equal(editorSplitRatio(0,0,0),0.5)
})
