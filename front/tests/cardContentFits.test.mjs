// 卡片测量必须拒绝未布局节点并检测横向与纵向溢出。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cardContentFits } from '../src/features/preview/cardContentFits.ts'

const card = (box, children = []) => ({ querySelector: () => box && ({ parentElement: box, closest: () => null, querySelectorAll: () => children }) })

test('只有内容在可用宽高范围内才通过', () => {
  assert.equal(cardContentFits(card({ clientWidth: 200, scrollWidth: 200, clientHeight: 300, scrollHeight: 300 })), true)
  assert.equal(cardContentFits(card({ clientWidth: 200, scrollWidth: 205, clientHeight: 300, scrollHeight: 300 })), false)
  assert.equal(cardContentFits(card({ clientWidth: 200, scrollWidth: 200, clientHeight: 300, scrollHeight: 305 })), false)
})

test('没有布局结果时明确报错', () => {
  assert.throws(() => cardContentFits(card(null)), /测量/)
  assert.throws(() => cardContentFits(card({ clientWidth: 0, clientHeight: 0 })), /测量/)
})

test('内部滚动或裁切的代码和表格不能视为完整', () => {
  const area = { clientWidth: 200, scrollWidth: 200, clientHeight: 300, scrollHeight: 300 }
  const inner = { clientWidth: 180, scrollWidth: 260, clientHeight: 40, scrollHeight: 40 }
  assert.equal(cardContentFits(card(area, [inner]), () => ({ overflowX: 'auto', overflowY: 'visible' })), false)
  assert.equal(cardContentFits(card(area, [inner]), () => ({ overflowX: 'visible', overflowY: 'visible' })), true)
})
