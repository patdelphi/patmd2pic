// 新字体要有稳定标识和回退字体，不改变现有预设。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FONT_PRESETS } from '../src/themes/fontPresets.ts'

test('提供常用中文字体并保持原有字体选项', () => {
 const ids=FONT_PRESETS.map(font=>font.id)
 for(const id of ['sans','serif','rounded','mono','apple','kaiti','fangsong','lishu','dengxian','heiti']) assert.ok(ids.includes(id),id)
 assert.equal(new Set(ids).size,ids.length)
 for(const font of FONT_PRESETS) { assert.ok(font.label && font.sample && font.fontFamily);assert.match(font.fontFamily,/serif|sans-serif|monospace|system-ui/) }
})
