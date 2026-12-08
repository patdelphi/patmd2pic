// 验证 A4 正文边界、跨页表头和超长表格行的分页规则。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paginateA4Document } from '../src/export/a4DocumentLayout.ts'

test('每页内容区固定，表格续页为表头预留空间', () => {
  const table = { top: 400, bottom: 2600, headerHeight: 60 }
  const rows = [{ top: 600, bottom: 900 }, { top: 900, bottom: 1200 }, { top: 1200, bottom: 1500 }, { top: 1500, bottom: 1800 }, { top: 1800, bottom: 2100 }, { top: 2100, bottom: 2400 }]
  const pages = paginateA4Document(2740, 1000, rows, [table])
  assert.deepEqual(pages.map(p => [p.top, p.bottom, p.header === table]), [[0, 900, false], [900, 1800, true], [1800, 2740, true]])
  for (const p of pages) assert.ok(p.bottom - p.top + (p.header?.headerHeight ?? 0) <= 1000)
})

test('表格超高行保留逐行分割能力，不丢失正文', () => {
  const table = { top: 0, bottom: 2600, headerHeight: 50 }
  const lines = [{ top: 950, bottom: 980 }, { top: 1900, bottom: 1930 }]
  const pages = paginateA4Document(2600, 1000, lines, [table])
  assert.equal(pages[0].top, 0)
  assert.equal(pages.at(-1).bottom, 2600)
  for (let i = 1; i < pages.length; i++) assert.equal(pages[i].top, pages[i - 1].bottom)
  assert.ok(pages.slice(1).every(p => p.header === table))
})

// 内容刚好从表头末端开始时，下一页同样需要重复表头。
test('分页恰好落在表头末端时续页重复表头', () => {
  const table={top:100,bottom:260,headerHeight:20}
  const pages=paginateA4Document(260,100,[],[table])
  assert.equal(pages[1].top,100)
  assert.equal(pages[1].header,table)
})

test('略高于正文页容量的内容块跨页排版而不拒绝导出', () => {
  const pages = paginateA4Document(1800, 1000, [{ top: 0, bottom: 1100 }], [])
  assert.deepEqual(pages.map(({ top, bottom }) => [top, bottom]), [[0, 1000], [1000, 1800]])
})
