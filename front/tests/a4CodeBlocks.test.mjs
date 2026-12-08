// 检查 A4 导出中的代码块会换行并移除内部滚动条。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prepareA4CodeBlocks } from '../src/export/prepareA4CodeBlocks.ts'

function createElement(children = []) {
  const values = new Map()
  return {
    values,
    style: { setProperty: (name, value, priority) => values.set(name, { value, priority }) },
    querySelectorAll: () => children,
  }
}

test('A4 代码块和内部代码元素使用可换行且无滚动的样式', () => {
  const code = createElement()
  const pre = createElement([code])
  const root = { querySelectorAll: selector => selector === 'pre' ? [pre] : [] }

  prepareA4CodeBlocks(root)

  for (const element of [pre, code]) {
    assert.equal(element.values.get('white-space')?.value, 'pre-wrap')
    assert.equal(element.values.get('overflow-wrap')?.value, 'anywhere')
    assert.equal(element.values.get('overflow-x')?.value, 'visible')
    assert.equal(element.values.get('overflow-y')?.value, 'visible')
    assert.equal(element.values.get('white-space')?.priority, 'important')
  }
})
