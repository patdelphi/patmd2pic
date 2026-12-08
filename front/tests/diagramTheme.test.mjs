// 检查 Mermaid 图表主题变量沿用前端选择的颜色和字体。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMermaidThemeVariables } from '../src/features/preview/diagramTheme.ts'

test('浅色卡片主题为 Mermaid 节点提供深色文字和主题填充色', () => {
  const variables = createMermaidThemeVariables({
    background: '#ffffff',
    foreground: '#000000',
    accent: '#1d4ed8',
    accentSoft: 'rgba(29, 78, 216, 0.08)',
    fontFamily: 'Microsoft YaHei, sans-serif',
  })

  assert.equal(variables.primaryTextColor, '#000000')
  assert.equal(variables.secondaryTextColor, '#000000')
  assert.equal(variables.tertiaryTextColor, '#000000')
  assert.equal(variables.nodeTextColor, '#000000')
  assert.equal(variables.textColor, '#000000')
  assert.equal(variables.primaryColor, 'rgba(29, 78, 216, 0.08)')
  assert.equal(variables.edgeLabelBackground, '#ffffff')
  assert.equal(variables.fontFamily, 'Microsoft YaHei, sans-serif')
})

test('深色卡片主题保留浅色文字与强调色', () => {
  const variables = createMermaidThemeVariables({
    background: '#0b0f19',
    foreground: '#e2e8f0',
    accent: '#22d3ee',
    accentSoft: 'rgba(34, 211, 238, 0.12)',
    fontFamily: 'Arial, sans-serif',
  })

  assert.equal(variables.nodeTextColor, '#e2e8f0')
  assert.equal(variables.primaryTextColor, '#e2e8f0')
  assert.equal(variables.primaryBorderColor, '#22d3ee')
  assert.equal(variables.clusterBkg, 'rgba(34, 211, 238, 0.12)')
})
