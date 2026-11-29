import {
  Bold,
  Code2,
  FolderOpen,
  Heading1,
  Highlighter,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Strikethrough,
  Table2,
  Underline,
  Upload,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useEditor, useEditorViewBridge } from '@/state/EditorContext'
import {
  insertAtCursor,
  insertLinesAround,
  insertMarkdownLink,
  replaceDoc,
  wrapSelection,
} from '@/features/editor/markdownInsert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { SnippetMenu } from '@/features/editor/SnippetMenu'
import { AiGenerateDialog } from '@/features/ai/AiGenerateDialog'
import { imageFileToMarkdown } from '@/features/editor/imageImport'
import { isImageTargetUnchanged } from '@/features/editor/imageTarget'
import { compressImage } from '@/features/editor/imageCompression'
import { findLocalImageSpans, matchDirectoryImage } from '@/features/editor/relativeImages'
import { addCoverPage, addEndPage } from '@/features/editor/coverPages'
import { splitMarkdown } from '@/features/preview/splitMarkdown'
import { exampleMarkdown } from '@/state/exampleMarkdown'
import { readLocalMarkdown } from '@/features/editor/localMarkdownFile'

const btn = 'h-8 w-8 shrink-0 p-0'

export function MarkdownToolbar() {
  const { view } = useEditorViewBridge()
  const { state, dispatch } = useEditor()
  const imageInputRef = useRef<HTMLInputElement>(null)
  const markdownInputRef = useRef<HTMLInputElement>(null)
  const directoryInputRef = useRef<HTMLInputElement>(null)
  const [compress, setCompress] = useState(false)

  const run = (fn: () => void) => {
    if (!view) return
    fn()
  }

  return (
    <div
      className={cn(
        'app-panel-titlebar flex flex-wrap items-center gap-0.5 border-b border-[var(--border)] px-2 py-1.5',
      )}
    >
      <input ref={markdownInputRef} type="file" accept=".md,.markdown,text/markdown,text/plain" className="hidden" aria-label="选择 Markdown 文件" onChange={(event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file || !view) return
        const original = view.state.doc.toString()
        void readLocalMarkdown(file, original, () => view.state.doc.toString()).then((text) => {
          if (original.trim() && original !== exampleMarkdown && !window.confirm('打开文件将替换当前正文，继续吗？')) return
          replaceDoc(view, text)
          toast.success('Markdown 文件已打开')
        }).catch((error: unknown) => toast.error(error instanceof Error ? error.message : '文件读取失败'))
      }} />
      <Button type="button" variant="ghost" className="h-8 shrink-0 gap-1 px-2 text-xs" title="打开 Markdown 文件" aria-label="打开 Markdown 文件" disabled={!view} onClick={() => markdownInputRef.current?.click()}>
        <FolderOpen className="size-4" />打开
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="标题 #"
        aria-label="标题 #"
        onClick={() =>
          run(() => insertLinesAround(view!, '# ', '标题'))
        }
      >
        <Heading1 className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="粗体 ⌘B"
        aria-label="粗体 ⌘B"
        onClick={() => run(() => wrapSelection(view!, '**', '**'))}
      >
        <Bold className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="斜体 ⌘I"
        aria-label="斜体 ⌘I"
        onClick={() => run(() => wrapSelection(view!, '*', '*'))}
      >
        <Italic className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="删除线 ⌘⇧X"
        aria-label="删除线 ⌘⇧X"
        onClick={() => run(() => wrapSelection(view!, '~~', '~~'))}
      >
        <Strikethrough className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="下划线 ⌘⇧U"
        aria-label="下划线 ⌘⇧U"
        onClick={() => run(() => wrapSelection(view!, '<u>', '</u>'))}
      >
        <Underline className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="高亮 ⌘⇧M"
        aria-label="高亮 ⌘⇧M"
        onClick={() => run(() => wrapSelection(view!, '<mark>', '</mark>'))}
      >
        <Highlighter className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="链接 ⌘K"
        aria-label="链接 ⌘K"
        onClick={() =>
          run(() => insertMarkdownLink(view!))
        }
      >
        <Link2 className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="图片"
        aria-label="图片"
        onClick={() =>
          run(() => insertAtCursor(view!, '![描述](https://)'))
        }
      >
        <ImageIcon className="size-4" />
      </Button>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file || !view) return
          if (file.size > 500 * 1024) toast.warning('图片较大，可能影响本地草稿保存')
          const doc = view.state.doc
          const selection = view.state.selection.main
          const target = { doc: doc.toString(), from: selection.from, to: selection.to }
          void (compress ? compressImage(file) : Promise.resolve(file)).then(imageFileToMarkdown).then((markdown) => {
            const current = view.state.selection.main
            if (view.state.doc !== doc || !isImageTargetUnchanged(target, { doc: view.state.doc.toString(), from: current.from, to: current.to })) throw new Error('图片处理期间文档或光标已变化，请重新插入')
            insertAtCursor(view, markdown)
          }).catch((error: unknown) => {
            toast.error(error instanceof Error ? error.message : '图片读取失败')
          })
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="插入本地图片"
        aria-label="插入本地图片"
        disabled={!view}
        onClick={() => imageInputRef.current?.click()}
      >
        <Upload className="size-4" />
      </Button>
      <label className="flex items-center gap-1 text-xs" title="将静态图片缩小并转换为 WebP；动画可能丢失">
        <input type="checkbox" checked={compress} onChange={event => setCompress(event.target.checked)} />压缩图片
      </label>
      <input ref={node => { directoryInputRef.current = node; node?.setAttribute('webkitdirectory', '') }} type="file" multiple className="hidden" onChange={event => {
        const files = Array.from(event.target.files ?? [])
        event.target.value = ''
        if (!view || !files.length) return
        const source = view.state.doc.toString()
        const spans = findLocalImageSpans(source)
        void (async () => {
          const changes: { from: number; to: number; insert: string }[] = []
          let missed = 0
          for (const span of spans) {
            const file = matchDirectoryImage(span.path, files)
            const position = span.raw.indexOf('](')
            const pathStart = position < 0 ? -1 : span.raw.indexOf(span.path, position + 2)
            if (!file || pathStart < 0 || !file.type.startsWith('image/')) { missed++; continue }
            const markdown = await imageFileToMarkdown(file)
            const data = markdown.slice(markdown.indexOf('](') + 2, -1)
            changes.push({ from: span.start, to: span.end, insert: span.raw.slice(0, pathStart) + data + span.raw.slice(pathStart + span.path.length) })
          }
          if (view.state.doc.toString() !== source) throw new Error('处理期间文档已修改，请重新选择目录')
          if (changes.length) view.dispatch({ changes })
          if (missed) toast.warning(`${missed} 张图片未匹配，已保留原链接`)
          else if (changes.length) toast.success(`已导入 ${changes.length} 张图片`)
          else toast.warning('未找到可处理的相对图片链接')
        })().catch((error: unknown) => toast.error(error instanceof Error ? error.message : '图片目录读取失败'))
      }} />
      <button type="button" className="rounded border px-2 py-1 text-xs" title="匹配普通内联相对图片路径；引用式或复杂嵌套路径请手动检查" onClick={() => directoryInputRef.current?.click()}>选择图片目录</button>
      {(['cover', 'end'] as const).map(kind => <button key={kind} type="button" className="rounded border px-2 py-1 text-xs" onClick={() => {
        if (!view) return
        if (!state.splitMode && !window.confirm('添加独立页面需要启用手动分页；现有分页符也会生效。继续吗？')) return
        const title = window.prompt(kind === 'cover' ? '输入封面标题' : '输入结束页标题')
        if (title === null) return
        const subtitle = window.prompt('输入副标题（可留空）')
        if (subtitle === null) return
        try {
          const original = view.state.doc.toString()
          const updated = kind === 'cover' ? addCoverPage(original, title, subtitle) : addEndPage(original, title, subtitle)
          if (original.trim() && splitMarkdown(updated).length <= splitMarkdown(original).length) throw new Error('当前文档有未闭合的代码围栏，无法添加独立页面')
          view.dispatch({ changes: { from: 0, to: original.length, insert: updated } })
          if (!state.splitMode) dispatch({ type: 'setSplitMode', payload: true })
        } catch (error) { toast.error(error instanceof Error ? error.message : '添加页面失败') }
      }}>{kind === 'cover' ? '添加封面' : '添加结束页'}</button>)}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="代码块 ⌘E"
        aria-label="代码块 ⌘E"
        onClick={() =>
          run(() =>
            insertAtCursor(
              view!,
              '```\n代码\n```\n',
            ),
          )
        }
      >
        <Code2 className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="引用块"
        aria-label="引用块"
        onClick={() =>
          run(() => insertLinesAround(view!, '> ', ''))
        }
      >
        <Quote className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="无序列表"
        aria-label="无序列表"
        onClick={() =>
          run(() => insertLinesAround(view!, '- ', '列表项'))
        }
      >
        <List className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="有序列表"
        aria-label="有序列表"
        onClick={() =>
          run(() => insertLinesAround(view!, '1. ', '列表项'))
        }
      >
        <ListOrdered className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="表格"
        aria-label="表格"
        onClick={() =>
          run(() =>
            insertAtCursor(
              view!,
              '| 列 A | 列 B |\n| --- | --- |\n| 1 | 2 |\n',
            ),
          )
        }
      >
        <Table2 className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={btn}
        title="分割线 / 分页线"
        aria-label="分割线 / 分页线"
        onClick={() => run(() => insertAtCursor(view!, '\n===\n'))}
      >
        <Minus className="size-4" />
      </Button>
      <div className="ml-auto flex items-center gap-1.5 pl-2">
        <button type="button" aria-label="加载示例" className="rounded border px-2 py-1 text-xs" onClick={() => {
          if (!view) return
          const current = view.state.doc.toString()
          if (current.trim() && current !== exampleMarkdown && !window.confirm('加载示例将替换当前正文，继续吗？')) return
          replaceDoc(view, exampleMarkdown)
          dispatch({ type: 'setFullHeight', payload: true })
        }}>示例</button>
        <AiGenerateDialog />
        <SnippetMenu />
      </div>
    </div>
  )
}
