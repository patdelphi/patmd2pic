// 新增主题应保留稳定 ID 和完整的卡片配色。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CARD_THEMES, getCardTheme } from '../src/themes/cardThemes.ts'

test('瑞士网格和蓝图主题可被选择并包含必要的配色', () => {
  for (const id of ['swiss-grid', 'blueprint-grid']) {
    const theme = getCardTheme(id)
    assert.equal(theme.id, id)
    for (const key of ['--card-bg', '--card-fg', '--card-muted', '--accent', '--code-bg', '--code-fg', '--link-color']) {
      assert.ok(theme.variables[key], `${id} 缺少 ${key}`)
    }
  }
  assert.equal(new Set(CARD_THEMES.map((theme) => theme.id)).size, CARD_THEMES.length)
})


test('新增主题可以选择并提供完整配色', () => {
  for (const id of ['watercolor-wash', 'vintage-typewriter', 'ink-paper', 'dream-gradient']) {
    const theme = getCardTheme(id)
    assert.equal(theme.id, id)
    assert.ok(theme.cardClassName)
    for (const key of ['--card-bg', '--card-fg', '--card-muted', '--accent', '--quote-bg', '--code-bg', '--code-fg', '--link-color']) {
      assert.ok(theme.variables[key], `${id} 缺少 ${key}`)
    }
  }
})


test('参考图中的六种风格均有独立样式入口', () => {
  for (const id of ['apple-memo', 'ink-paper', 'report-notebook', 'orange-business', 'blue-modern', 'dream-gradient']) {
    const theme = getCardTheme(id)
    assert.equal(theme.id, id)
    assert.ok(theme.cardClassName?.includes(`card-${id}`), `${id} 缺少主题样式`)
  }
})
