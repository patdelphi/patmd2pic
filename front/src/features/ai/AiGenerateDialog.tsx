import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  Loader2,
  Pencil,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { trackEvent } from '@/lib/analytics'
import { useEditor, useEditorViewBridge } from '@/state/EditorContext'
import { replaceDoc } from '@/features/editor/markdownInsert'
import { applyAiResult, buildAiInput, type AiAction } from './aiRevision'
import {
  generateContent,
  PROVIDERS,
  PROMPT_TEMPLATES,
  DEFAULT_TEMPLATE_ID,
  type Provider,
} from '@/features/ai/generateContent'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { ManagedTemplate } from '@/features/ai/types'
import { createDraftGuard } from '@/state/draftGuard'
import { toast } from 'sonner'

// ── Types ─────────────────────────────────────────────────────────────────────

type DialogView = 'main' | 'templates' | 'edit'

// ── Storage keys ──────────────────────────────────────────────────────────────

const S = {
  provider:    'md2card_provider',
  model:       (p: Provider) => `md2card_model_${p}`,
  sysPrompt:   'md2card_system_prompt',
  activeTempl: 'md2card_active_template',
  templates:   'md2card_ai_templates',
}

const ALL_PROVIDERS = (['anthropic', 'openai', 'doubao', 'qianwen'] as const)

// ── Template storage helpers ──────────────────────────────────────────────────

function getBuiltinTemplates(): ManagedTemplate[] {
  return PROMPT_TEMPLATES.map((t) => ({ ...t, builtin: true }))
}

// 用户模板属于本地数据，损坏时保留原始值并禁止覆盖。
function loadTemplates(): { items: ManagedTemplate[]; invalid: boolean } {
  try {
    const raw = localStorage.getItem(S.templates)
    if (!raw) return { items: getBuiltinTemplates(), invalid: false }
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value) || !value.length || value.some(item => !item || typeof item.id !== 'string' || typeof item.label !== 'string' || typeof item.prompt !== 'string')) throw new Error('invalid')
    return { items: value as ManagedTemplate[], invalid: false }
  } catch {
    return { items: getBuiltinTemplates(), invalid: true }
  }
}

const genId = () => Math.random().toString(36).slice(2, 9)

// First non-empty line of a prompt, used as fallback description
function promptHint(prompt: string): string {
  return (prompt.split('\n').find((l) => l.trim()) ?? '').slice(0, 60)
}

// ── Component ─────────────────────────────────────────────────────────────────

export function AiGenerateDialog() {
  const { state, dispatch } = useEditor()
  const { view: editorView } = useEditorViewBridge()

  const [open, setOpen] = useState(false)
  const [dialogView, setDialogView] = useState<DialogView>('main')

  // Template state
  const [templates, setTemplates] = useState<ManagedTemplate[]>(getBuiltinTemplates)
  const templatesGuard = useRef<ReturnType<typeof createDraftGuard> | null>(null)
  const [templatesInvalid, setTemplatesInvalid] = useState(false)
  const [selectedTemplateId, setSelectedTemplateId] = useState(DEFAULT_TEMPLATE_ID)
  const [editTarget, setEditTarget] = useState<ManagedTemplate | null>(null)
  const [editName, setEditName] = useState('')
  const [editPromptText, setEditPromptText] = useState('')

  // AI settings
  const [provider, setProvider] = useState<Provider>('anthropic')
  const [apiModels, setApiModels] = useState<Record<Provider, string>>({
    anthropic: '', openai: '', doubao: '', qianwen: '',
  })
  const [settingsOpen, setSettingsOpen] = useState(false)

  // The actual system prompt sent to the API
  const [systemPrompt, setSystemPrompt] = useState('')

  // Generation
  const [question, setQuestion] = useState('')
  const [action, setAction] = useState<AiAction>('generate')
  const [preview, setPreview] = useState('')
  const generation = useRef(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const questionRef = useRef<HTMLTextAreaElement>(null)
  const editNameRef = useRef<HTMLInputElement>(null)

  // Global shortcut ⌘⇧A / Ctrl⇧A to open the dialog
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // Load persisted settings when dialog opens
  useEffect(() => {
    if (!open) {
      generation.current++
      setPreview('')
      setLoading(false)
      return
    }

    const { items: loaded, invalid } = loadTemplates()
    try { templatesGuard.current = createDraftGuard(localStorage, S.templates) } catch { templatesGuard.current = null }
    setTemplates(loaded)
    setTemplatesInvalid(invalid)
    setDialogView('main')

    const lastId = localStorage.getItem(S.activeTempl) ?? DEFAULT_TEMPLATE_ID
    const active = loaded.find((t) => t.id === lastId) ?? loaded[0]!
    setSelectedTemplateId(active.id)
    setSystemPrompt(localStorage.getItem(S.sysPrompt) ?? active.prompt)

    const savedProvider = localStorage.getItem(S.provider)
    setProvider(ALL_PROVIDERS.find(id => id === savedProvider) ?? 'anthropic')
    setApiModels({
      anthropic: localStorage.getItem(S.model('anthropic')) ?? '',
      openai:    localStorage.getItem(S.model('openai'))    ?? '',
      doubao:    localStorage.getItem(S.model('doubao'))    ?? '',
      qianwen:   localStorage.getItem(S.model('qianwen'))   ?? '',
    })
    setError('')

    const focusTimer = setTimeout(() => questionRef.current?.focus(), 80)
    return () => {
      clearTimeout(focusTimer)
    }
  }, [open])

  // Derived values
  const providerCfg   = PROVIDERS.find((p) => p.id === provider)!
  const currentModel  = apiModels[provider] || providerCfg.models[1]?.value || providerCfg.models[0]!.value
  const activeTempl   = templates.find((t) => t.id === selectedTemplateId)

  function selectTemplate(t: ManagedTemplate) {
    setSelectedTemplateId(t.id)
    setSystemPrompt(t.prompt)
    localStorage.setItem(S.activeTempl, t.id)
    localStorage.setItem(S.sysPrompt, t.prompt)
  }

  // ── Template CRUD ─────────────────────────────────────────────────────────

  function openNewTemplate() {
    setEditTarget({ id: genId(), label: '', prompt: '' })
    setEditName('')
    setEditPromptText('')
    setDialogView('edit')
    setTimeout(() => editNameRef.current?.focus(), 50)
  }

  function openEditTemplate(t: ManagedTemplate) {
    setEditTarget(t)
    setEditName(t.label)
    setEditPromptText(t.prompt)
    setDialogView('edit')
    setTimeout(() => editNameRef.current?.focus(), 50)
  }

  function saveEditTemplate() {
    if (templatesInvalid) { setError('本地 AI 模板数据无法读取，已保留原数据，请先备份并修复'); setDialogView('main'); return }
    if (!editTarget) return
    const isNew = !templates.find((t) => t.id === editTarget.id)
    const saved: ManagedTemplate = {
      ...editTarget,
      label: editName.trim() || '未命名',
      prompt: editPromptText,
    }
    const updated = isNew
      ? [...templates, saved]
      : templates.map((t) => (t.id === saved.id ? saved : t))

    try {
      if (!templatesGuard.current) throw new Error('本地存储不可用')
      templatesGuard.current.write(JSON.stringify(updated))
    } catch (error) { toast.error(error instanceof Error ? error.message : 'AI 模板保存失败'); return }
    setTemplates(updated)

    // Keep active template prompt in sync if it was edited
    if (!isNew && saved.id === selectedTemplateId) {
      setSystemPrompt(saved.prompt)
      localStorage.setItem(S.sysPrompt, saved.prompt)
    }
    setDialogView('templates')
  }

  function deleteTemplate(id: string) {
    if (templatesInvalid) { setError('本地 AI 模板数据无法读取，已保留原数据，请先备份并修复'); setDialogView('main'); return }
    const updated = templates.filter((t) => t.id !== id)
    try {
      if (!templatesGuard.current) throw new Error('本地存储不可用')
      templatesGuard.current.write(JSON.stringify(updated))
    } catch (error) { toast.error(error instanceof Error ? error.message : 'AI 模板保存失败'); return }
    setTemplates(updated)
    if (id === selectedTemplateId && updated.length > 0) {
      selectTemplate(updated[0]!)
    }
  }

  // ── Generate ──────────────────────────────────────────────────────────────

  const handleGenerate = async () => {
    if (action === 'generate' && !question.trim()) {
      setError('请输入想生成的主题或内容')
      return
    }
    if (!systemPrompt.trim()) {
      setError('请选择一个模板，或在"AI 设置"中填写提示词')
      return
    }
    setError('')
    setLoading(true)
    const revision = ++generation.current
    try {
      localStorage.setItem(S.provider, provider)
      localStorage.setItem(S.sysPrompt, systemPrompt)
      localStorage.setItem(S.model(provider), currentModel)
      trackEvent('ai_generate', { provider })
      const input = buildAiInput(action, question, editorView?.state.doc.toString() ?? state.markdown)
      const result = await generateContent({
        provider,
        systemPrompt: input.instruction ? `${systemPrompt}\n\n${input.instruction}` : systemPrompt,
        question: input.question,
        model: currentModel,
      })
      if (revision !== generation.current) return
      if (!result.trim()) throw new Error('AI 未返回内容')
      setPreview(result)
    } catch (e) {
      if (revision !== generation.current) return
      const msg = e instanceof Error ? e.message : '生成失败，请重试'
      const isCors = msg.toLowerCase().includes('failed to fetch') || msg.toLowerCase().includes('cors')
      setError(
        isCors
          ? `请求被跨域拦截。${providerCfg.label} 可能不支持浏览器直接调用。`
          : msg,
      )
    } finally {
      if (revision === generation.current) setLoading(false)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) { generation.current++; setPreview('') }; setOpen(next) }}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="AI 生成 ⌘⇧A"
          className="h-8 gap-1.5 px-2 text-xs text-(--accent-ui) border-(--accent-ui)/40 hover:bg-(--accent-ui)/10"
        >
          <Sparkles className="size-3.5" />
          AI 生成
        </Button>
      </DialogTrigger>

      <DialogContent className="flex max-h-[90vh] max-w-lg flex-col overflow-y-auto">
        {/* ── Header (changes by view) ── */}
        <DialogHeader className="shrink-0">
          {dialogView === 'main' && (
            <>
              <DialogTitle className="flex items-center gap-2">
                <Wand2 className="size-4 text-(--accent-ui)" />
                AI 生成卡片内容
              </DialogTitle>
              <DialogDescription>
                选择模板，输入主题，一键生成图文卡片内容。
              </DialogDescription>
            </>
          )}
          {dialogView === 'templates' && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDialogView('main')}
                className="flex items-center gap-1 text-sm text-(--muted-foreground) hover:text-(--foreground)"
              >
                <ArrowLeft className="size-4" />
                返回
              </button>
              <DialogTitle className="text-base">管理模板</DialogTitle>
            </div>
          )}
          {dialogView === 'edit' && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDialogView('templates')}
                className="flex items-center gap-1 text-sm text-(--muted-foreground) hover:text-(--foreground)"
              >
                <ArrowLeft className="size-4" />
                返回
              </button>
              <DialogTitle className="text-base">
                {templates.find((t) => t.id === editTarget?.id) ? '编辑模板' : '新增模板'}
              </DialogTitle>
            </div>
          )}
        </DialogHeader>

        {/* ════════════════════════════════════════════════════════════════════
            MAIN VIEW
            ════════════════════════════════════════════════════════════════════ */}
        {dialogView === 'main' && (
          <div className="mt-4 space-y-5">

            {templatesInvalid && <p role="alert" className="text-xs text-amber-600">本地 AI 模板数据无法读取，已保留原数据；暂时使用内置模板。</p>}
            {/* Template selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>模板</Label>
                <button
                  type="button"
                  onClick={() => setDialogView('templates')}
                  className="flex items-center gap-1 text-xs text-(--muted-foreground) hover:text-(--foreground)"
                >
                  <Pencil className="size-3" />
                  管理
                </button>
              </div>
              {/* Chips */}
              <div className="flex flex-wrap gap-1.5">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTemplate(t)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      selectedTemplateId === t.id
                        ? 'border-(--accent-ui) bg-(--accent-ui)/10 text-(--accent-ui)'
                        : 'border-(--border) text-(--muted-foreground) hover:border-(--accent-ui)/50 hover:text-(--foreground)',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {/* Description of selected template */}
              {activeTempl && (
                <p className="text-[11px] text-(--muted-foreground)">
                  {promptHint(activeTempl.prompt)}
                </p>
              )}
            </div>

            {/* Topic input */}
            <div className="space-y-1.5">
              <div className="flex items-baseline gap-2">
                <Label htmlFor="ai-question">主题</Label>
                <span className="text-[11px] text-(--muted-foreground)">
                  AI 将按照上方模板格式，围绕这里输入的主题生成内容
                </span>
              </div>
              <textarea
                ref={questionRef}
                id="ai-question"
                rows={4}
                placeholder="例：用简单语言解释 Event Loop 的工作原理"
                className="flex w-full resize-none rounded-md border border-(--border) bg-transparent px-3 py-2 text-sm text-(--foreground) placeholder:text-(--muted-foreground) focus:outline-none focus:ring-1 focus:ring-(--accent-ui)"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void handleGenerate()
                }}
              />
              <p className="text-[11px] text-(--muted-foreground)">可以是英文或中文，⌘Enter 快速生成。</p>
            </div>

            {/* AI Settings (collapsible) */}
            <div className="rounded-lg border border-(--border)/70">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2.5 text-left"
              >
                <span className="flex items-center gap-2 text-sm font-medium text-(--foreground)">
                  <Settings2 className="size-3.5 text-(--muted-foreground)" />
                  AI 设置
                </span>
                <span className="flex items-center gap-1.5 text-[11px] text-(--muted-foreground)">
                  {`${providerCfg.label} · ${providerCfg.models.find((m) => m.value === currentModel)?.label ?? currentModel}`}
                  <ChevronDown className={cn('size-3.5 shrink-0 transition-transform duration-200', settingsOpen && 'rotate-180')} />
                </span>
              </button>

              <div
                className="grid transition-[grid-template-rows] duration-200 ease-in-out"
                style={{ gridTemplateRows: settingsOpen ? '1fr' : '0fr' }}
              >
                <div className="overflow-hidden">
                  <div className="space-y-4 border-t border-(--border)/70 px-3 pb-3 pt-3">

                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-1 rounded-lg border border-(--border) p-1">
                        {ALL_PROVIDERS.map((pid) => {
                          const pc = PROVIDERS.find((p) => p.id === pid)!
                          return <button key={pid} type="button" onClick={() => setProvider(pid)}
                            className={cn('rounded-md px-2 py-1.5 text-xs font-medium', provider === pid ? 'bg-(--accent-solid) text-white' : 'text-(--muted-foreground)')}>{pc.label}</button>
                        })}
                      </div>
                      <p className="text-[11px] text-(--muted-foreground)">密钥从本机 front/.env 读取，修改后请重启本地服务；生成内容会发送至所选服务商。</p>
                      <div className="space-y-1.5">
                        <Label className="text-xs">模型</Label>
                        <Select value={currentModel} onValueChange={(v) => setApiModels((m) => ({ ...m, [provider]: v }))}>
                          <SelectTrigger className="h-8 w-full text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>{providerCfg.models.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Raw prompt (advanced) */}
                    <div className="space-y-1.5 border-t border-(--border)/60 pt-3">
                      <Label className="text-xs text-(--muted-foreground)">
                        底层提示词
                        <span className="ml-1 font-normal">（高级：直接控制 AI 输出格式）</span>
                      </Label>
                      <textarea rows={5}
                        placeholder="切换模板会覆盖这里的内容…"
                        className="flex w-full resize-y rounded-md border border-(--border) bg-transparent px-3 py-2 text-xs leading-relaxed text-(--foreground) placeholder:text-(--muted-foreground) focus:outline-none focus:ring-1 focus:ring-(--accent-ui)"
                        value={systemPrompt}
                        onChange={(e) => {
                          setSystemPrompt(e.target.value)
                          // Deselect chip when prompt diverges from any template
                          const matched = templates.find((t) => t.prompt.trim() === e.target.value.trim())
                          setSelectedTemplateId(matched?.id ?? '')
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs">处理方式
              <select className="rounded border bg-transparent p-1" value={action} onChange={event => setAction(event.target.value as AiAction)}>
                <option value="generate">按主题生成</option><option value="polish">润色当前正文</option><option value="summary">摘要当前正文</option><option value="rewrite">改写当前正文</option>
              </select>
            </label>
            {action !== 'generate' && <p className="text-xs text-(--muted-foreground)">当前正文会发送给所选 AI 服务商。</p>}
            {preview && <div className="space-y-2 rounded border p-2">
              <p className="text-xs">生成结果预览</p>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{preview}</pre>
              <div className="flex gap-2">
                {(['replace', 'append'] as const).map(choice => <Button key={choice} type="button" size="sm" onClick={() => {
                  const current = editorView?.state.doc.toString() ?? state.markdown
                  const result = applyAiResult(current, preview, choice)
                  if (editorView) replaceDoc(editorView, result)
                  else dispatch({ type: 'setMarkdown', payload: result })
                  generation.current++; setPreview(''); setOpen(false)
                }}>{choice === 'replace' ? '替换正文' : '追加到文末'}</Button>)}
                <Button type="button" size="sm" variant="outline" onClick={() => setPreview('')}>放弃结果</Button>
              </div>
            </div>}
            {error && (
              <p className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-400">{error}</p>
            )}

            <Button type="button" className="w-full gap-2" disabled={loading} onClick={handleGenerate}>
              {loading
                ? <><Loader2 className="size-4 animate-spin" />生成中，请稍候…</>
                : <><Wand2 className="size-4" />生成并预览</>}
            </Button>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════
            TEMPLATES MANAGEMENT VIEW
            ════════════════════════════════════════════════════════════════════ */}
        {dialogView === 'templates' && (
          <div className="mt-4 space-y-2">
            {templates.length === 0 && (
              <p className="py-8 text-center text-sm text-(--muted-foreground)">还没有模板，点击下方新增</p>
            )}

            <div className="space-y-1.5">
              {templates.map((t) => (
                <div key={t.id}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-3 py-2.5 transition-colors',
                    t.id === selectedTemplateId
                      ? 'border-(--accent-ui)/40 bg-(--accent-ui)/5'
                      : 'border-(--border)/70',
                  )}
                >
                  {/* Click anywhere on the row to select */}
                  <button type="button" className="min-w-0 flex-1 text-left"
                    onClick={() => { selectTemplate(t); setDialogView('main') }}>
                    <p className={cn('truncate text-sm font-medium',
                      t.id === selectedTemplateId ? 'text-(--accent-ui)' : 'text-(--foreground)')}>
                      {t.label}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-(--muted-foreground)">
                      {promptHint(t.prompt)}
                    </p>
                  </button>
                  <button type="button"
                    onClick={() => openEditTemplate(t)}
                    className="shrink-0 rounded-md p-1.5 text-(--muted-foreground) hover:bg-(--background) hover:text-(--foreground)">
                    <Pencil className="size-3.5" />
                  </button>
                  {!t.builtin && (
                    <button type="button"
                      onClick={() => deleteTemplate(t.id)}
                      className="shrink-0 rounded-md p-1.5 text-(--muted-foreground) hover:bg-red-500/10 hover:text-red-400">
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button type="button" onClick={openNewTemplate}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-(--border) py-2.5 text-sm text-(--muted-foreground) transition-colors hover:border-(--accent-ui)/50 hover:text-(--accent-ui)">
              <Plus className="size-4" />
              新增模板
            </button>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════
            EDIT TEMPLATE VIEW
            ════════════════════════════════════════════════════════════════════ */}
        {dialogView === 'edit' && (
          <div className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="templ-name">模板名称</Label>
              <input ref={editNameRef} id="templ-name" type="text"
                placeholder="例：技术博客、产品介绍…"
                className="flex h-9 w-full rounded-md border border-(--border) bg-transparent px-3 text-sm text-(--foreground) placeholder:text-(--muted-foreground) focus:outline-none focus:ring-1 focus:ring-(--accent-ui)"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="templ-prompt">提示词内容</Label>
              <textarea id="templ-prompt" rows={10}
                placeholder="告诉 AI 如何格式化输出，比如卡片结构、分隔符、语言风格等…"
                className="flex w-full resize-y rounded-md border border-(--border) bg-transparent px-3 py-2 text-sm leading-relaxed text-(--foreground) placeholder:text-(--muted-foreground) focus:outline-none focus:ring-1 focus:ring-(--accent-ui)"
                value={editPromptText}
                onChange={(e) => setEditPromptText(e.target.value)}
              />
              <p className="text-[11px] text-(--muted-foreground)">
                用自然语言描述输出格式、结构、语言风格等要求。
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1"
                onClick={() => setDialogView('templates')}>
                取消
              </Button>
              <Button type="button" className="flex-1"
                disabled={!editPromptText.trim()}
                onClick={saveEditTemplate}>
                保存
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
