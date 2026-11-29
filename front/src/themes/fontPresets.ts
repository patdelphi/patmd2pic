export type FontPreset = {
  id: string
  label: string
  /** Sample character shown in the swatch */
  sample: string
  /** CSS font-family value applied to both --body-font and --heading-font */
  fontFamily: string
}

/** null id means "inherit from theme" */
export const FONT_PRESETS: FontPreset[] = [
  {
    id: 'sans',
    label: '黑体',
    sample: '黑',
    fontFamily:
      '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif',
  },
  {
    id: 'serif',
    label: '宋体',
    sample: '宋',
    fontFamily:
      '"Georgia", "Songti SC", "Noto Serif SC", "SimSun", serif',
  },
  {
    id: 'rounded',
    label: '圆体',
    sample: '圆',
    fontFamily:
      '"YouYuan", "幼圆", "STYuanti", "Hiragino Maru Gothic ProN", "PingFang SC", system-ui, sans-serif',
  },
  {
    id: 'kaiti', label: '楷体', sample: '楷',
    fontFamily: '"KaiTi", "楷体", "Kaiti SC", "STKaiti", serif',
  },
  {
    id: 'fangsong', label: '仿宋', sample: '仿',
    fontFamily: '"FangSong", "仿宋", "STFangsong", "Songti SC", serif',
  },
  {
    id: 'lishu', label: '隶书', sample: '隶',
    fontFamily: '"LiSu", "隶书", "STLiti", "Songti SC", serif',
  },
  {
    id: 'dengxian', label: '等线', sample: '等',
    fontFamily: '"DengXian", "等线", "PingFang SC", sans-serif',
  },
  {
    id: 'heiti', label: '经典黑体', sample: '黑',
    fontFamily: '"SimHei", "黑体", "Heiti SC", "Microsoft YaHei", sans-serif',
  },
  {
    id: 'mono',
    label: '等宽',
    sample: 'M',
    fontFamily:
      '"JetBrains Mono", "Fira Code", "SF Mono", "Cascadia Code", monospace',
  },
  {
    id: 'apple',
    label: '苹果',
    sample: 'Aa',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", sans-serif',
  },
]
