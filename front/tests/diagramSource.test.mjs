// 图表代码块只接受指定类型，图表配置只能是受限 JSON。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diagramFromCode, parseChartOptions } from '../src/features/preview/diagramSource.ts'

test('识别 Mermaid 和 ECharts 围栏并保留源码', () => {
  assert.deepEqual(diagramFromCode('language-mermaid', 'graph TD\nA-->B'), { kind: 'mermaid', source: 'graph TD\nA-->B' })
  assert.deepEqual(diagramFromCode('language-echarts', '{"series":[]}'), { kind: 'echarts', source: '{"series":[]}' })
  assert.equal(diagramFromCode('language-js', 'x'), null)
})

test('图表只能读取 JSON 对象且禁止远程图片资源', () => {
  assert.deepEqual(parseChartOptions('{"series":[{"type":"bar","data":[1,2]}]}'), { series: [{ type: 'bar', data: [1, 2] }] })
  assert.throws(() => parseChartOptions('alert(1)'), /JSON/)
  assert.throws(() => parseChartOptions('[]'), /对象/)
  assert.throws(() => parseChartOptions('{"series":[{"symbol":"image://https://example.com/x"}]}'), /图片/)
})

test('图表配置禁止脚本链接及原型污染键', () => {
  assert.throws(() => parseChartOptions('{"series":[{"data":[{"value":1,"link":"javascript:alert(1)"}]}]}'), /地址|脚本/)
  assert.throws(() => parseChartOptions('{"__proto__":{"polluted":true}}'), /字段/)
})
