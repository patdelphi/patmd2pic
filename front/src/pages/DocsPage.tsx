import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AdSlot } from '@/components/ads/AdSlot'
import { BrandMark } from '@/components/BrandMark'

// ── TOC definition ────────────────────────────────────────────────────────────

const TOC = [
  { id: 'start', label: '开始使用' },
  { id: 'shortcuts', label: '快捷键' },
  { id: 'splitting', label: '卡片分页' },
  { id: 'appearance', label: '外观设置' },
  { id: 'export',    label: '导出格式' },
  { id: 'images',    label: '图片处理' },
  { id: 'saving',    label: '本地保存' },
  { id: 'markdown',  label: 'Markdown 速查' },
  { id: 'ai',        label: 'AI 生成' },
] as const

type TocId = typeof TOC[number]['id']

// ── active-section tracker ────────────────────────────────────────────────────

function useActiveSection(): TocId {
  const [active, setActive] = useState<TocId>(TOC[0].id)

  useEffect(() => {
    const update = () => {
      // Walk TOC backwards; first one whose top is above 40% of viewport wins
      const threshold = window.innerHeight * 0.4
      let found: TocId = TOC[0].id
      for (const { id } of TOC) {
        const top = document.getElementById(id)?.getBoundingClientRect().top ?? Infinity
        if (top <= threshold) found = id
      }
      setActive(found)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  return active
}

// ── smooth scroll helper ──────────────────────────────────────────────────────

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// ── primitives ────────────────────────────────────────────────────────────────

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex min-w-[1.6rem] items-center justify-center rounded-md border border-(--border) bg-(--surface-wash) px-1.5 py-[3px] font-mono text-[11px] font-semibold leading-none text-(--foreground) shadow-[0_2px_0_var(--border)]">
      {children}
    </kbd>
  )
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      {keys.map((k, i) => <Kbd key={i}>{k}</Kbd>)}
    </span>
  )
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded-md border border-(--border)/60 bg-(--border)/25 px-1.5 py-0.5 font-mono text-[0.8em] text-(--foreground)">
      {children}
    </code>
  )
}

function Tip({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-md border border-(--accent-ui)/25 bg-(--accent-ui)/7 px-4 py-3 text-sm leading-relaxed text-(--muted-foreground)">
      <span className="mt-px size-5 shrink-0 rounded bg-(--accent-ui)/15 text-center text-xs leading-5 text-(--accent-ui)">i</span>
      <div>{children}</div>
    </div>
  )
}

// ── section wrapper ───────────────────────────────────────────────────────────

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    // scroll-mt: header(~52px) + mobile-bar(~44px) + breathing room → 24 = 96px
    <section id={id} className="scroll-mt-24 space-y-5">
      <div className="flex items-center gap-3">
        <div className="h-5 w-1 rounded-full bg-(--accent-ui)" />
        <h2 className="text-[1.1rem] font-bold tracking-tight text-(--foreground)">{title}</h2>
      </div>
      {children}
    </section>
  )
}

// ── shortcut group card ───────────────────────────────────────────────────────

type ShortcutDef = { keys: string[]; label: string; note?: string }

function ShortcutGroup({ title, items }: { title: string; items: ShortcutDef[] }) {
  return (
    <div className="app-panel overflow-hidden">
      <div className="app-panel-titlebar border-b border-(--border) px-4 py-2 text-[11px] font-semibold uppercase tracking-widest text-(--muted-foreground)">
        {title}
      </div>
      <div className="divide-y divide-(--border)/50">
        {items.map((item, i) => (
          <div
            key={i}
            className="grid items-center gap-4 px-4 py-2.5 transition-colors hover:bg-(--border)/15"
            style={{ gridTemplateColumns: 'minmax(0, 8rem) 1fr' }}
          >
            <Keys keys={item.keys} />
            <div className="min-w-0">
              <span className="text-sm font-medium text-(--foreground)">{item.label}</span>
              {item.note && (
                <span className="ml-2 text-xs leading-snug text-(--muted-foreground)">{item.note}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── export card ───────────────────────────────────────────────────────────────

function ExportCard({ format, badge, desc }: { format: string; badge?: string; desc: string }) {
  return (
    <div className="app-panel flex gap-4 p-4">
      <div className="flex shrink-0 flex-col items-start gap-1.5">
        <span className="rounded-md bg-(--accent-ui)/10 px-2 py-1 font-mono text-xs font-bold text-(--accent-ui)">
          {format}
        </span>
        {badge && (
          <span className="rounded-md bg-(--border)/50 px-2 py-0.5 text-[10px] text-(--muted-foreground)">
            {badge}
          </span>
        )}
      </div>
      <p className="text-sm leading-relaxed text-(--muted-foreground)">{desc}</p>
    </div>
  )
}

// ── bullet list card ──────────────────────────────────────────────────────────

function BulletCard({ items }: { items: { title: string; body: React.ReactNode }[] }) {
  return (
    <div className="app-panel overflow-hidden">
      {items.map(({ title, body }, i) => (
        <div
          key={i}
          className={cn(
            'flex gap-4 px-4 py-3',
            i < items.length - 1 && 'border-b border-(--border)/60',
          )}
        >
          <div className="mt-0.5 size-1.5 shrink-0 translate-y-[7px] rounded-full bg-(--accent-ui)" />
          <div className="text-sm leading-relaxed">
            <span className="font-semibold text-(--foreground)">{title} </span>
            <span className="text-(--muted-foreground)">{body}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── sidebar nav ───────────────────────────────────────────────────────────────

function SidebarNav({ active }: { active: TocId }) {
  return (
    // top-[4.5rem] ≈ header height (52px) + 20px breathing room
    <nav className="sticky top-[5.25rem] space-y-1 rounded-md border border-(--border) bg-(--card-shell)/65 p-2 shadow-[var(--shadow-panel)] backdrop-blur">
      <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-widest text-(--muted-foreground)">
        目录
      </p>
      {TOC.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          onClick={() => scrollTo(id)}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-sm transition-colors',
            active === id
              ? 'bg-(--accent-ui)/10 font-medium text-(--accent-ui)'
              : 'text-(--muted-foreground) hover:bg-(--border)/30 hover:text-(--foreground)',
          )}
        >
          <span
            className={cn(
              'size-1.5 shrink-0 rounded-full transition-colors',
              active === id ? 'bg-(--accent-ui)' : 'bg-(--border)',
            )}
          />
          {label}
        </button>
      ))}
    </nav>
  )
}

// ── mobile top nav bar ────────────────────────────────────────────────────────

function MobileNav({ active }: { active: TocId }) {
  const scrollRef = useRef<HTMLDivElement>(null)

  // Auto-scroll active pill into view
  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    const activeEl = container.querySelector<HTMLElement>('[data-active="true"]')
    if (activeEl) {
      const { left, right } = activeEl.getBoundingClientRect()
      const { left: cl, right: cr } = container.getBoundingClientRect()
      if (left < cl) container.scrollBy({ left: left - cl - 16, behavior: 'smooth' })
      else if (right > cr) container.scrollBy({ left: right - cr + 16, behavior: 'smooth' })
    }
  }, [active])

  return (
    <div
      // top-[3.25rem] ≈ sticky header height
      className="sticky top-[3.5rem] z-10 border-b border-(--border) bg-(--background)/90 backdrop-blur supports-[backdrop-filter]:bg-(--background)/80 md:hidden"
    >
      <div
        ref={scrollRef}
        className="flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TOC.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            data-active={active === id}
            onClick={() => scrollTo(id)}
            className={cn(
              'shrink-0 rounded-full px-3 py-1 text-xs transition-colors',
              active === id
                ? 'bg-(--accent-ui)/15 font-medium text-(--accent-ui)'
                : 'text-(--muted-foreground) hover:bg-(--border)/30 hover:text-(--foreground)',
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

// ── page ──────────────────────────────────────────────────────────────────────

export function DocsPage() {
  // 文档页只读取主题，不持有编辑器状态或写入锁。
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return JSON.parse(localStorage.getItem('md2card_editor_state') ?? '{}').appTheme === 'light' ? 'light' : 'dark' } catch { return 'dark' }
  })
  const active = useActiveSection()

  return (
    <div
      className={cn(
        'min-h-dvh bg-(--background) text-(--foreground)',
        theme === 'dark' && 'dark',
      )}
    >
      {/* ── sticky header ── */}
      <header className="app-chrome-header sticky top-0 z-20">
        <div className="flex w-full items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <a
            href="#/app"
            className="flex h-8 items-center gap-1.5 rounded-md border border-(--border) bg-(--card-shell)/70 px-2.5 text-sm text-(--muted-foreground) transition-colors hover:border-(--accent-ui)/30 hover:bg-(--surface-wash) hover:text-(--foreground)"
          >
            <ArrowLeft className="size-3.5" />
            返回编辑器
          </a>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <BrandMark />
            <span className="truncate text-sm font-semibold text-(--foreground)">MD2Card 文档</span>
          </div>
          <button
            type="button"
            title={theme === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
            onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')}
            className="inline-flex size-8 items-center justify-center rounded-md border border-(--border) bg-(--card-shell)/70 text-(--muted-foreground) transition-colors hover:border-(--accent-ui)/30 hover:bg-(--surface-wash) hover:text-(--foreground)"
          >
            {theme === 'dark' ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
          </button>
        </div>
      </header>

      {/* ── mobile nav bar (hidden on md+) ── */}
      <MobileNav active={active} />

      {/* ── two-column layout ── */}
      <div className="bg-[radial-gradient(circle_at_18%_8%,rgba(255,92,40,0.06),transparent_34%),radial-gradient(circle_at_82%_92%,rgba(232,179,58,0.05),transparent_42%)]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="md:flex md:gap-10">

          {/* ── desktop sidebar (hidden below md) ── */}
          <aside className="hidden md:block md:w-48 md:shrink-0 lg:w-52">
            <SidebarNav active={active} />
          </aside>

          {/* ── main content ── */}
          <main className="min-w-0 flex-1 space-y-14 py-10 md:py-14">

            {/* hero */}
            <div className="app-panel relative overflow-hidden p-6 md:p-8">
              <div className="mb-4 inline-flex items-center gap-2 rounded-md border border-(--accent-ui)/20 bg-(--accent-ui)/10 px-3 py-1.5 text-xs font-medium text-(--accent-ui)">
                Docs · MD2Card 工作流手册
              </div>
              <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-(--foreground) md:text-5xl">
                使用文档
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-(--muted-foreground)">
                MD2Card 将 Markdown 转换为图片和 PDF。编辑、预览和导出在浏览器中完成，支持本地运行和授权访问。
              </p>
              <div className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
                {['Markdown 写作', '样式与导出', 'AI 生成'].map((item) => (
                  <div key={item} className="rounded-md border border-(--border) bg-(--surface-wash) px-3 py-2 font-medium">
                    {item}
                  </div>
                ))}
              </div>
            </div>

            <Section id="start" title="开始使用">
              <BulletCard items={[
                { title: '登录', body: '输入部署时配置的 20 位授权码。首次打开且没有本地草稿时，编辑器会显示示例文档。' },
                { title: '编辑', body: '工具栏可打开本地 Markdown 或加载示例；编辑器底部可切换自动换行、展开标题大纲。桌面端可拖动编辑区与预览区之间的分隔条。' },
                { title: '预览与导出', body: '选择主题和版式，检查预览后下载。预览区支持滚动；内容过长时可使用全文自适应高度或自动分页。' },
              ]} />
            </Section>

            {/* ── 快捷键 ── */}
            <Section id="shortcuts" title="快捷键">
              <p className="text-sm text-(--muted-foreground)">
                快捷键在编辑器获得焦点时生效。
                <Kbd>Mod</Kbd>
                <span className="ml-1.5">
                  = macOS 上的 <Kbd>⌘ Cmd</Kbd>，Windows / Linux 上的 <Kbd>Ctrl</Kbd>。
                </span>
              </p>

              <ShortcutGroup
                title="文字格式"
                items={[
                  { keys: ['⌘', 'B'],       label: '粗体',    note: '包裹 **…**，再按取消' },
                  { keys: ['⌘', 'I'],       label: '斜体',    note: '包裹 *…*，再按取消' },
                  { keys: ['⌘', 'E'],       label: '行内代码', note: '包裹 `…`' },
                  { keys: ['⌘', '⇧', 'X'], label: '删除线',  note: '包裹 ~~…~~' },
                  { keys: ['⌘', '⇧', 'U'], label: '下划线',  note: '包裹 <u>…</u>' },
                  { keys: ['⌘', '⇧', 'M'], label: '高亮',    note: '包裹 ==…==' },
                ]}
              />

              <ShortcutGroup
                title="插入"
                items={[
                  {
                    keys: ['⌘', 'K'],
                    label: '插入链接',
                    note: '有选区时保留选中文字，并选中 URL 占位符。',
                  },
                ]}
              />

              <ShortcutGroup
                title="通用编辑（CodeMirror 内置）"
                items={[
                  { keys: ['⌘', 'Z'],       label: '撤销' },
                  { keys: ['⌘', '⇧', 'Z'], label: '重做' },
                  { keys: ['⌘', 'A'],       label: '全选' },
                  { keys: ['⌘', '/'],       label: '切换行注释' },
                  { keys: ['Tab'],          label: '增加缩进（代码块内）' },
                  { keys: ['⇧', 'Tab'],    label: '减少缩进' },
                ]}
              />

              <Tip>
                格式快捷键均支持「切换」——对已被包裹的文字再按一次，自动去掉标记。
                未选中时按快捷键，会在光标处插入空标记并将光标置于中间，方便直接输入。
              </Tip>
            </Section>

            {/* ── 卡片分页 ── */}
            <Section id="splitting" title="卡片分页">
              <p className="text-sm leading-relaxed text-(--muted-foreground)">
                在 <Code>===</Code> 的上下各留一个空行，即可将文章拆成多张卡片。
                需要在控制面板「布局与排版」中开启
                <strong className="font-semibold text-(--foreground)">「横线拆分多卡片」</strong>。
              </p>
              <p className="text-sm leading-relaxed text-(--muted-foreground)">
                也可开启「按卡片高度自动分页」，表格会按行拆分并在续页重复表头；单行过长时会尝试拆分普通文本。部分长粗体、高亮粗体和普通链接可跨页，复杂格式无法安全拆分时会提示。选择「全文自适应高度（单张图片）」可显示为一张自动增高的图片；画布超限时请降低分辨率或拆分内容。
              </p>
              <div className="app-panel overflow-hidden">
                <div className="app-panel-titlebar border-b border-(--border) px-4 py-2 text-[11px] font-semibold uppercase tracking-widest text-(--muted-foreground)">
                  示例
                </div>
                <pre className="overflow-x-auto bg-(--card-shell) p-4 font-mono text-sm leading-6 text-(--foreground)">
                  <span className="text-(--muted-foreground)"># 第一张卡片标题{'\n'}</span>
                  <span>这里是第一张的正文内容……{'\n'}</span>
                  <span className="font-bold text-(--accent-ui)">{'\n'}==={'\n'}</span>
                  <span className="text-(--muted-foreground)">{'\n'}# 第二张卡片标题{'\n'}</span>
                  <span>这里是第二张的正文内容……</span>
                </pre>
              </div>
            </Section>

            <Section id="appearance" title="外观设置">
              <BulletCard items={[
                { title: '主题与字体', body: '选择主题、字体、字号、文字与强调色；部分字体依赖当前设备已安装的字体。' },
                { title: '背景与光影', body: '可选择背景和光影效果，也可以不使用光影；效果会显示在预览和导出中。' },
                { title: '尺寸与装饰', body: '支持预设和自定义尺寸、页眉页脚、页码、Logo 和自定义水印；可保存样式预设。' },
                { title: '逐卡样式', body: '手动分页时可为单张卡片设置主题、背景和页眉页脚；自动分页及全文模式使用全局样式。' },
              ]} />
            </Section>

            {/* ── 导出格式 ── */}
            <Section id="export" title="导出格式">
              <div className="grid gap-3 sm:grid-cols-2">
                <ExportCard
                  format="PNG"
                  badge="推荐格式"
                  desc="单张直接下载，多张自动打包为 ZIP。支持 1×（普通）/ 2×（推荐）/ 3×（高清）三档分辨率。"
                />
                <ExportCard
                  format="JPG / 长 PNG"
                  badge="图片"
                  desc="JPG 多张打包下载，透明部分使用白底；长 PNG 将多张卡片按顺序拼接，过大时需要降低分辨率或拆分。"
                />
                <ExportCard
                  format="卡片 PDF"
                  badge="每页一张"
                  desc="每张卡片占一整页，页面尺寸与卡片相同，适合发送预览或作幻灯片。"
                />
                <ExportCard
                  format="A4 PDF"
                  badge="文档排版"
                  desc="按文档宽度渲染正文并切分为 A4 页面，长表格可在行间分页；与卡片分页独立。"
                />
                <ExportCard
                  format="SVG"
                  badge="矢量格式"
                  desc="单张直接下载，多张打包为 ZIP；内嵌的位图仍有原始分辨率，显示效果受查看器支持情况影响。"
                />
                <ExportCard
                  format=".md"
                  badge="纯文本"
                  desc="导出原始 Markdown 文件，可在其他编辑器继续编辑或作备份。"
                />
                <ExportCard
                  format="Markdown 图片包"
                  badge="ZIP"
                  desc="将普通 Markdown 图片语法中的内嵌 PNG、JPEG、WebP、GIF 保存为文件；网络图片保留链接，复杂图片语法需手动处理。"
                />
              </div>
              <p className="text-sm leading-relaxed text-(--muted-foreground)">导出区的「检查导出问题」按选中卡片检查尺寸、图表和图片，点击结果跳到对应卡片。修改内容后需重新检查；A4 PDF 应单独检查导出结果。</p>
            </Section>

            {/* ── 图片处理 ── */}
            <Section id="images" title="图片处理">
              <BulletCard items={[
                {
                  title: '本地图片',
                  body: <>通过工具栏选择图片或直接粘贴截图，图片会以数据地址嵌入文档。导入文档的普通相对图片路径可通过选择图片目录匹配；复杂路径需手动检查。选择图片时可开启压缩。</>,
                },
                {
                  title: '外链图片与跨域',
                  body: <>使用远程图片时，图片服务器须允许浏览器跨域读取；读取失败时导出会提示更换图片。</>,
                },
                {
                  title: '插入语法',
                  body: <><Code>![图片描述](图片链接)</Code>。点击工具栏图片图标可快速插入模板，或使用 <Kbd>⌘</Kbd><Kbd>K</Kbd> 插入链接后手动改为图片格式。</>,
                },
              ]} />
            </Section>

            {/* ── 本地保存 ── */}
            <Section id="saving" title="本地保存">
              <BulletCard items={[
                {
                  title: '自动保存',
                  body: '正文和设置保存在当前浏览器；切换设备或清除浏览器数据后无法自动恢复。请定期导出 Markdown 或备份项目。',
                },
                { title: '多文档与历史', body: '「文档与备份」可新建、复制、重命名、删除和切换文档。正文空闲五分钟后自动保存历史，也可手动保存；每份文档保留最近五个版本，恢复前可对照正文。' },
                { title: '项目与工作区备份', body: '「备份项目」仅包含当前文档；「备份全部文档」还包含文档库、历史、样式预设、常用文案和 AI 模板。恢复前会校验并要求确认，配置中的授权码和 API Key 不会主动导出。' },
                { title: '多标签与恢复', body: '同一时间只有一个标签页可保存；其他标签页可导出当前单项目。关闭持锁页面后刷新接管；浏览器需支持 Web Locks。恢复时需要额外空间保存日志，失败时按提示重试或下载日志。' },
                { title: '会话恢复', body: '授权失效后可在新标签页重新登录，再返回原页面重试授权，原页面中的编辑内容会保留。' },
                {
                  title: '重置',
                  body: '顶栏「重置」会将当前草稿和设置恢复为初始示例状态；请事先备份需要保留的内容。',
                },
              ]} />
            </Section>

            {/* ── Markdown 速查 ── */}
            <Section id="markdown" title="Markdown 速查">
              <div className="app-panel overflow-hidden">
                <div className="app-panel-titlebar grid grid-cols-2 border-b border-(--border) text-[11px] font-semibold uppercase tracking-widest text-(--muted-foreground)">
                  <div className="px-4 py-2">语法</div>
                  <div className="border-l border-(--border) px-4 py-2">效果</div>
                </div>
                {[
                  { syntax: '# 文字',    result: '一级标题' },
                  { syntax: '## 文字',   result: '二级标题（带下划线）' },
                  { syntax: '### 文字',  result: '三级标题（带竖条装饰）' },
                  { syntax: '**文字**',  result: '粗体' },
                  { syntax: '*文字*',    result: '斜体' },
                  { syntax: '~~文字~~',  result: '删除线' },
                  { syntax: '==文字==', result: '高亮；也支持 <mark> 和 <u> 标签' },
                  { syntax: '`代码`',    result: '行内代码' },
                  { syntax: '$x^2$',    result: '行内公式；独立的 $$ 行包围块公式' },
                  { syntax: '```mermaid', result: 'Mermaid 流程图代码围栏' },
                  { syntax: '```echarts', result: 'ECharts JSON 配置代码围栏' },
                  { syntax: '> 文字',    result: '引用块' },
                  { syntax: '- 文字',    result: '无序列表' },
                  { syntax: '1. 文字',   result: '有序列表' },
                  { syntax: '- [x] 任务', result: '任务清单；支持 GFM 表格与脚注' },
                  { syntax: '---',       result: '水平分隔线' },
                  { syntax: '===',       result: '卡片分页线（需开启拆分）' },
                ].map(({ syntax, result }, i) => (
                  <div
                    key={i}
                    className={cn(
                      'grid grid-cols-2 text-sm transition-colors hover:bg-(--border)/15',
                      i % 2 === 0 ? 'bg-(--card-shell)' : 'bg-transparent',
                    )}
                  >
                    <div className="px-4 py-2.5 font-mono text-xs text-(--foreground)">{syntax}</div>
                    <div className="border-l border-(--border) px-4 py-2.5 text-(--muted-foreground)">{result}</div>
                  </div>
                ))}
              </div>
              <Tip>扩展公式使用 <Code>$...$</Code> 或独立行的 <Code>$$</Code>；金额中的美元符号与公式可能产生歧义，可写成 <Code>\$</Code>。ECharts 代码块使用 JSON 配置；不支持执行 JavaScript 函数。</Tip>
            </Section>

            {/* ── AI 生成 ── */}
            <Section id="ai" title="AI 生成">
              <p className="text-sm leading-relaxed text-(--muted-foreground)">
                点击编辑器工具栏的 <strong className="text-(--foreground)">AI 生成</strong> 按钮，
                输入主题或问题，可生成内容并预览，再选择替换正文或追加。
                AI 需要服务端配置对应服务商密钥。
              </p>

              <div className="app-panel px-4 py-3 text-sm leading-relaxed text-(--muted-foreground)">
                本地运行时，将 <Code>front/sample.env</Code> 复制为 <Code>front/.env</Code> 并填写密钥；Cloudflare 部署时使用 Worker Secret。密钥不要以 <Code>VITE_</Code> 开头或提交到 Git。使用 AI 时，输入的正文和提示词会发送给所选服务商。
              </div>
            </Section>

            <AdSlot
              placement="docs-footer"
              variant="compact"
              title="需要一套稳定的内容卡片流程？"
              description="从文案到导出都在 MD2Card 里完成，适合把资料、笔记和运营内容做成统一视觉。"
            />

          </main>
        </div>
      </div>
      </div>

      <footer className="border-t border-(--border) bg-(--card-shell)/60 py-8 text-center text-xs text-(--muted-foreground)">
        MD2Card — Markdown 转图片 / PDF
      </footer>
    </div>
  )
}
