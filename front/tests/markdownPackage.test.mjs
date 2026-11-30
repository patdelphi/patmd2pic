// 导出 Markdown 图片包时保留代码中的原文并去重图片。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { createMarkdownPackage } from '../src/export/markdownPackage.ts'

test('内嵌图片写入压缩包并替换路径，代码原样保留', async () => {
  const image = 'data:image/png;base64,aGVsbG8='
  const source = `![一](${image})\n\n![二](${image})\n\n\`![代码](${image})\``
  const zip = await JSZip.loadAsync(await createMarkdownPackage(source, '文章'))
  assert.deepEqual(Object.keys(zip.files).filter(path => !zip.files[path].dir).sort(), ['images/image-001.png', '文章.md'])
  const markdown = await zip.file('文章.md').async('string')
  assert.match(markdown, /!\[一\]\(images\/image-001\.png\)/)
  assert.match(markdown, /!\[二\]\(images\/image-001\.png\)/)
  assert.ok(markdown.includes(`\`![代码](${image})\``))
  assert.equal(await zip.file('images/image-001.png').async('string'), 'hello')
})
test('不支持的内嵌图片格式明确报错', async () => {
  await assert.rejects(createMarkdownPackage('![图](data:image/unknown;base64,YQ==)', '文档'), /不支持/)
  await assert.rejects(createMarkdownPackage('![图](images/local.png)', '文档'), /相对图片/)
})
