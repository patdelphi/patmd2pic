/** 根据当前卡片主题生成 Mermaid 的高对比度配色。 */
export type MermaidDiagramTheme = {
  background: string
  foreground: string
  accent: string
  accentSoft: string
  fontFamily: string
}

export function createMermaidThemeVariables(theme: MermaidDiagramTheme): Record<string, string> {
  return {
    background: theme.background,
    fontFamily: theme.fontFamily,
    primaryColor: theme.accentSoft,
    primaryBorderColor: theme.accent,
    primaryTextColor: theme.foreground,
    secondaryColor: theme.accentSoft,
    secondaryBorderColor: theme.accent,
    secondaryTextColor: theme.foreground,
    tertiaryColor: theme.accentSoft,
    tertiaryBorderColor: theme.accent,
    tertiaryTextColor: theme.foreground,
    lineColor: theme.accent,
    nodeTextColor: theme.foreground,
    textColor: theme.foreground,
    titleColor: theme.foreground,
    edgeLabelBackground: theme.background,
    clusterBkg: theme.accentSoft,
    clusterBorder: theme.accent,
    noteBkgColor: theme.accentSoft,
    noteTextColor: theme.foreground,
  }
}
