// 导出检查汇总每页的尺寸、图表和图片问题。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspectExportPages } from '../src/export/exportPreflight.ts'

test('逐页汇总问题，失败不阻断后续页面检查', async () => {
  const pages = [{ id: 1 }, { id: 2 }]
  const issues = await inspectExportPages(pages, {
    size: node => { if (node.id === 1) throw new Error('尺寸超限') },
    diagrams: node => node.id === 2 ? 1 : 0,
    images: async node => { if (node.id === 2) throw new Error('图片跨域') },
  })
  assert.deepEqual(issues.map(item => [item.page, item.message]), [[1, '尺寸超限'], [2, '图表渲染失败'], [2, '图片跨域']])
})
