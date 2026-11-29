/** 将 Mermaid 与受限 JSON 图表渲染为可测量和导出的 SVG。 */
import { useEffect, useState } from 'react'
import { parseChartOptions, type Diagram } from './diagramSource'

let diagramId = 0

async function renderDiagram(diagram: Diagram): Promise<string> {
  if (diagram.source.length > 100_000) throw new Error('图表内容过长')
  if (diagram.kind === 'mermaid') {
    const { default: mermaid } = await import('mermaid')
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true })
    const result = await mermaid.render(`md2card-diagram-${++diagramId}`, diagram.source)
    return result.svg
  }
  const echarts = await import('echarts')
  const options = parseChartOptions(diagram.source)
  const chart = echarts.init(null, undefined, { renderer: 'svg', ssr: true, width: 360, height: 220 })
  try {
    // 导出需要最终画面；SVG 动画的首帧可能隐藏图形。
    chart.setOption({ ...options, animation: false })
    return chart.renderToSVGString()
  } finally {
    chart.dispose()
  }
}

export function RichDiagram({ diagram }: { diagram: Diagram }) {
  const [result, setResult] = useState<{ svg: string; error: string } | null>(null)
  useEffect(() => {
    let cancelled = false
    void renderDiagram(diagram).then((svg) => {
      if (!cancelled) setResult({ svg, error: '' })
    }).catch((error: unknown) => {
      if (!cancelled) setResult({ svg: '', error: error instanceof Error ? error.message : '图表渲染失败' })
    })
    return () => { cancelled = true }
  }, [diagram])

  const state = !result ? 'pending' : result.error ? 'error' : 'ready'
  return (
    <div className="my-3 max-w-full overflow-x-auto" data-diagram-kind={diagram.kind} data-diagram-state={state}>
      {!result ? <p>图表渲染中…</p> : result.error ? (
        <div role="alert"><p>图表渲染失败：{result.error}</p><pre className="whitespace-pre-wrap">{diagram.source}</pre></div>
      ) : <div className="[&_svg]:h-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: result.svg }} />}
    </div>
  )
}
