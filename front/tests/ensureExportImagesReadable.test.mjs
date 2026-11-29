// 导出前检查图片是否可被浏览器读取，避免静默缺图。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ensureExportImagesReadable } from '../src/export/ensureExportImagesReadable.ts'

const root = (sources) => ({ querySelectorAll: () => sources.map((src) => ({ currentSrc: src, src })) })

test('本地 data 图片无需网络，重复远程图片只检查一次', async () => {
  const calls = []
  await ensureExportImagesReadable(root(['data:image/png;base64,AA==', 'https://images.example/a.png', 'https://images.example/a.png']), 'https://app.example/', async (url) => {
    calls.push(url)
    return { ok: true, type: 'cors' }
  })
  assert.deepEqual(calls, ['https://images.example/a.png'])
})

test('跨域拒绝、错误响应或不支持的地址应中止导出', async () => {
  await assert.rejects(ensureExportImagesReadable(root(['https://remote.example/a.png']), 'https://app.example/', async () => { throw Error('CORS') }), /图片/)
  await assert.rejects(ensureExportImagesReadable(root(['/missing.png']), 'https://app.example/', async () => ({ ok: false, type: 'basic' })), /图片/)
  await assert.rejects(ensureExportImagesReadable(root(['file:///secret.png']), 'https://app.example/', async () => ({ ok: true, type: 'basic' })), /图片/)
})
