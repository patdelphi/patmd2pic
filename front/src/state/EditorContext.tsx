import type { EditorView } from '@codemirror/view'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from 'react'
import type { WatermarkConfig } from '@/features/preview/CardWatermark'
import type { LogoConfig } from '@/features/preview/CardLogo'
import type { CardOverride } from '@/features/preview/cardOverrides'
import { normalizePaginationSettings } from './paginationSettings'
import { normalizeCardMetadata } from './cardMetadata'
import { saveDraft } from './saveDraft'
import { isValidEditorPayload } from './validateEditorPayload'
import { removeLegacyDefaultLogo } from './defaultLogo'
import { normalizeFullHeight } from './fullHeightMode'
import defaultLogoSvg from '@/assets/logo-1.svg?raw'

const STORAGE_KEY = 'md2card_editor_state'
export const STORAGE_TS_KEY = 'md2card_editor_ts'
const AUTOSAVE_DELAY_MS = 1500

function loadSavedState(): { state: EditorState | null; corruptRaw: string | null } {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) return { state: null, corruptRaw: null }
    const value: unknown = JSON.parse(raw)
    if (!isValidEditorPayload(value)) {
      throw new Error('本地草稿格式无效')
    }
    const saved = value as Partial<EditorState>
    return { state: { ...initialEditorState, ...saved, logo: removeLegacyDefaultLogo({ ...initialEditorState.logo, ...saved.logo }, DEFAULT_LOGO_DATA_URL), watermark: normalizeWatermark({ ...initialEditorState.watermark, ...saved.watermark }), ...normalizePaginationSettings(saved), ...normalizeCardMetadata(saved), fullHeight: normalizeFullHeight(saved) }, corruptRaw: null }
  } catch {
    return { state: null, corruptRaw: raw }
  }
}

export const DEFAULT_LOGO_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(defaultLogoSvg)}`

// 旧版本的站点推广水印不再显示，用户自定义水印保留。
function normalizeWatermark(value: WatermarkConfig): WatermarkConfig {
  return value.text === 'power by mdcard.cn' ? { ...value, enabled: false, text: '' } : value
}

export type AppThemeMode = 'light' | 'dark'

export type EditorState = {
  markdown: string
  cardThemeId: string
  appTheme: AppThemeMode
  cardWidth: number
  cardHeight: number
  lockRatio35: boolean
  fontScale: number
  backgroundId: string
  overlayId: string
  splitMode: boolean
  autoPagination: boolean
  fullHeight: boolean
  splitHeadings: boolean
  headerText: string
  footerText: string
  hideOverflow: boolean
  previewZoom: number
  showPageNumbers: boolean
  activeCardIndex: number
  /** Pixel ratio used for PNG export. 1 = 1x screen, 2 = retina, 3 = high-res. */
  exportScale: 1 | 2 | 3
  /** Override card body text color. null means inherit from theme. */
  fgColor: string | null
  /** Override heading (h1/h2/h3) color. null means inherit from theme. */
  headingColor: string | null
  /** Override card accent (bold / link / quote / decorations). null means inherit from theme. */
  accentColor: string | null
  /** Override the page number badge color. null means inherit from theme. */
  pageNumberColor: string | null
  /** Override both --body-font and --heading-font. null means inherit from theme. */
  fontFamily: string | null
  watermark: WatermarkConfig
  logo: LogoConfig
  cardOverrides: CardOverride[]
}

const XHS_WIDTH = 440
const XHS_HEIGHT = Math.round((XHS_WIDTH * 5) / 3)
const SQUARE_SIZE = XHS_WIDTH
const STORY_HEIGHT = Math.round((XHS_WIDTH * 16) / 9)

const defaultMarkdown = `# MD2Card 使用入门

> 把 Markdown 变成精美图片或 PDF，三步搞定

**粘贴文字 → 选主题 → 导出图片**，就这么简单。

---

## 文字格式

支持常见 Markdown 语法，也可以用工具栏或快捷键快速插入：

- **粗体** \`⌘B\` *斜体* \`⌘I\` \`行内代码\` \`⌘E\`
- ~~删除线~~ \`⌘⇧X\` <u>下划线</u> \`⌘⇧U\` <mark>高亮</mark> \`⌘⇧M\`
- 插入链接 \`⌘K\`，有选区时自动包成 \`[文字](url)\`

## 多卡片分页

在内容中单独写一行 \`===\` 即可拆成多张卡片。
在左侧控制面板开启「横线拆分多卡片」后生效。

===

# 导出卡片

## 导出格式

| 格式 | 说明 |
| --- | --- |
| PNG 单图 | 逐张高清导出，随处粘贴使用 |
| 全部打包 | 批量下载 ZIP，多张一次搞定 |
| A4 PDF | 双栏排版，适合做课件或资料 |

## 样式自定义

右下角控制面板可以调整：**主题配色** / **字体大小** /
**背景与叠加层** / **Logo 与水印** / **卡片尺寸**。

---

💡 **提示**：草稿会保存在当前浏览器，请定期导出 Markdown 备份。`

export const initialEditorState: EditorState = {
  markdown: defaultMarkdown,
  cardThemeId: 'xhs-pro',
  appTheme: 'dark',
  cardWidth: XHS_WIDTH,
  cardHeight: XHS_HEIGHT,
  lockRatio35: true,
  fontScale: 1,
  backgroundId: 'none',
  overlayId: 'none',
  splitMode: true,
  autoPagination: false,
  fullHeight: false,
  splitHeadings: false,
  headerText: '',
  footerText: '',
  hideOverflow: true,
  previewZoom: 1,
  showPageNumbers: true,
  activeCardIndex: 0,
  exportScale: 2,
  fgColor: null,
  headingColor: null,
  accentColor: null,
  pageNumberColor: null,
  fontFamily: null,
  watermark: { enabled: false, text: '', position: 'bottom-left', opacity: 0.42, fontSize: 12, color: null, rotate: 0 },
  logo: {
    dataUrl: null,
    position: 'top-right',
    size: 40,
    radius: 20,
    opacity: 1,
  },
  cardOverrides: [],
}

export type EditorAction =
  | { type: 'loadCloud'; payload: Partial<EditorState> }
  | { type: 'setMarkdown'; payload: string }
  | { type: 'setCardThemeId'; payload: string }
  | { type: 'setAppTheme'; payload: AppThemeMode }
  | { type: 'setCardWidth'; payload: number }
  | { type: 'setCardHeight'; payload: number }
  | { type: 'setLockRatio35'; payload: boolean }
  | { type: 'setFontScale'; payload: number }
  | { type: 'setBackgroundId'; payload: string }
  | { type: 'setOverlayId'; payload: string }
  | { type: 'setSplitMode'; payload: boolean }
  | { type: 'setAutoPagination'; payload: boolean }
  | { type: 'setFullHeight'; payload: boolean }
  | { type: 'setSplitHeadings'; payload: boolean }
  | { type: 'setHeaderText'; payload: string }
  | { type: 'setFooterText'; payload: string }
  | { type: 'setHideOverflow'; payload: boolean }
  | { type: 'setPreviewZoom'; payload: number }
  | { type: 'setShowPageNumbers'; payload: boolean }
  | { type: 'setActiveCardIndex'; payload: number }
  | { type: 'setExportScale'; payload: 1 | 2 | 3 }
  | { type: 'setFgColor'; payload: string | null }
  | { type: 'setHeadingColor'; payload: string | null }
  | { type: 'setAccentColor'; payload: string | null }
  | { type: 'setPageNumberColor'; payload: string | null }
  | { type: 'setFontFamily'; payload: string | null }
  | { type: 'resetCardColors' }
  | { type: 'patchWatermark'; payload: Partial<WatermarkConfig> }
  | { type: 'patchLogo'; payload: Partial<LogoConfig> }
  | { type: 'setCardOverrides'; payload: CardOverride[] }
  | { type: 'applyXhsPreset' }
  | { type: 'applySquarePreset' }
  | { type: 'applyStoryPreset' }
  | { type: 'resetToDefault' }

function reducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'loadCloud':
      return { ...initialEditorState, ...state, ...action.payload, logo: removeLegacyDefaultLogo({ ...state.logo, ...action.payload.logo }, DEFAULT_LOGO_DATA_URL), watermark: normalizeWatermark({ ...state.watermark, ...action.payload.watermark }), ...normalizePaginationSettings(action.payload), ...normalizeCardMetadata(action.payload), fullHeight: normalizeFullHeight(action.payload), activeCardIndex: 0 }
    case 'setMarkdown':
      return { ...state, markdown: action.payload }
    case 'setCardThemeId':
      return { ...state, cardThemeId: action.payload }
    case 'setAppTheme':
      return { ...state, appTheme: action.payload }
    case 'setCardWidth': {
      const w = Math.max(200, Math.min(2000, action.payload))
      if (state.lockRatio35) {
        return {
          ...state,
          cardWidth: w,
          cardHeight: Math.round((w * 5) / 3),
        }
      }
      return { ...state, cardWidth: w }
    }
    case 'setCardHeight': {
      const h = Math.max(200, Math.min(4000, action.payload))
      if (state.lockRatio35) {
        const w = Math.round((h * 3) / 5)
        return { ...state, cardHeight: h, cardWidth: w }
      }
      return { ...state, cardHeight: h }
    }
    case 'setLockRatio35': {
      if (action.payload) {
        const h = Math.round((state.cardWidth * 5) / 3)
        return { ...state, lockRatio35: true, cardHeight: h }
      }
      return { ...state, lockRatio35: false }
    }
    case 'setFontScale':
      return { ...state, fontScale: action.payload }
    case 'setBackgroundId':
      return { ...state, backgroundId: action.payload }
    case 'setOverlayId':
      return { ...state, overlayId: action.payload }
    case 'setSplitMode':
      return { ...state, splitMode: action.payload, activeCardIndex: 0 }
    case 'setAutoPagination':
      return { ...state, autoPagination: action.payload, activeCardIndex: 0 }
    case 'setFullHeight':
      return { ...state, fullHeight: action.payload, activeCardIndex: 0 }
    case 'setSplitHeadings':
      return { ...state, splitHeadings: action.payload, activeCardIndex: 0 }
    case 'setHeaderText':
      return { ...state, headerText: action.payload.slice(0, 120) }
    case 'setFooterText':
      return { ...state, footerText: action.payload.slice(0, 120) }
    case 'setHideOverflow':
      return { ...state, hideOverflow: action.payload }
    case 'setPreviewZoom':
      return {
        ...state,
        previewZoom: Math.min(1, Math.max(0.5, action.payload)),
      }
    case 'setShowPageNumbers':
      return { ...state, showPageNumbers: action.payload }
    case 'setActiveCardIndex':
      return { ...state, activeCardIndex: action.payload }
    case 'setExportScale':
      return { ...state, exportScale: action.payload }
    case 'setFgColor':
      return { ...state, fgColor: action.payload }
    case 'setHeadingColor':
      return { ...state, headingColor: action.payload }
    case 'setAccentColor':
      return { ...state, accentColor: action.payload }
    case 'setPageNumberColor':
      return { ...state, pageNumberColor: action.payload }
    case 'setFontFamily':
      return { ...state, fontFamily: action.payload }
    case 'resetCardColors':
      return {
        ...state,
        fgColor: null,
        headingColor: null,
        accentColor: null,
        pageNumberColor: null,
      }
    case 'patchWatermark':
      return {
        ...state,
        watermark: { ...state.watermark, ...action.payload },
      }
    case 'patchLogo':
      return {
        ...state,
        logo: { ...state.logo, ...action.payload },
      }
    case 'setCardOverrides':
      return { ...state, cardOverrides: action.payload }
    case 'applyXhsPreset':
      return { ...state, cardWidth: XHS_WIDTH, cardHeight: XHS_HEIGHT, lockRatio35: true }
    case 'applySquarePreset':
      return { ...state, cardWidth: SQUARE_SIZE, cardHeight: SQUARE_SIZE, lockRatio35: false }
    case 'applyStoryPreset':
      return { ...state, cardWidth: XHS_WIDTH, cardHeight: STORY_HEIGHT, lockRatio35: false }
    case 'resetToDefault':
      return initialEditorState
    default:
      return state
  }
}

type EditorContextValue = {
  state: EditorState
  dispatch: Dispatch<EditorAction>
  /** Timestamp of last successful auto-save. null before first save. */
  savedAt: Date | null
  corruptDraft: string | null
  /** Wipe localStorage and reset to factory defaults. */
  resetToDefault: () => void
  markLocalEdit: () => void
  getLocalEdit: () => { revision: number; timestamp: number }
}

const EditorContext = createContext<EditorContextValue | null>(null)

export function EditorProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => {
    const saved = loadSavedState()
    return { state: saved.state ?? initialEditorState, edit: { revision: 0, timestamp: 0 }, corruptRaw: saved.corruptRaw }
  })
  const [state, rawDispatch] = useReducer(reducer, initial.state)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [corruptDraft, setCorruptDraft] = useState(initial.corruptRaw)
  const localEditRef = useRef(initial.edit)
  const markLocalEdit = useCallback(() => {
    localEditRef.current = { revision: localEditRef.current.revision + 1, timestamp: Date.now() }
  }, [])
  const getLocalEdit = useCallback(() => localEditRef.current, [])
  const dispatch = useCallback<Dispatch<EditorAction>>((action) => {
    if (action.type !== 'loadCloud' && action.type !== 'setActiveCardIndex') markLocalEdit()
    rawDispatch(action)
  }, [markLocalEdit])
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    if (corruptDraft !== null) return
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      try {
        saveDraft(localStorage, STORAGE_KEY, STORAGE_TS_KEY, state, localEditRef.current.timestamp)
        setSavedAt(new Date())
      } catch (e) {
        if (e instanceof DOMException && e.name === 'QuotaExceededError') {
          import('sonner').then(({ toast }) =>
            toast.warning('本地存储空间不足，草稿未能保存。可尝试移除自定义 Logo 后重试。'),
          )
        }
      }
    }, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timerRef.current)
  }, [state, corruptDraft])

  const resetToDefault = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY)
    setCorruptDraft(null)
    dispatch({ type: 'resetToDefault' })
  }, [dispatch])

  const value = useMemo(
    () => ({ state, dispatch, savedAt, corruptDraft, resetToDefault, markLocalEdit, getLocalEdit }),
    [resetToDefault, state, savedAt, corruptDraft, dispatch, markLocalEdit, getLocalEdit],
  )
  return (
    <EditorContext.Provider value={value}>{children}</EditorContext.Provider>
  )
}

export function useEditor() {
  const ctx = useContext(EditorContext)
  if (!ctx) throw new Error('useEditor must be used within EditorProvider')
  return ctx
}

type EditorViewBridgeValue = {
  view: EditorView | null
  setView: (v: EditorView | null) => void
}

const EditorViewContext = createContext<EditorViewBridgeValue | null>(null)

export function EditorViewBridge({ children }: { children: ReactNode }) {
  const [view, setView] = useState<EditorView | null>(null)
  const value = useMemo(() => ({ view, setView }), [view])
  return (
    <EditorViewContext.Provider value={value}>
      {children}
    </EditorViewContext.Provider>
  )
}

export function useEditorViewBridge() {
  const ctx = useContext(EditorViewContext)
  if (!ctx)
    throw new Error('useEditorViewBridge must be used within EditorViewBridge')
  return ctx
}
