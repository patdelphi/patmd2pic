// 本地运行模式不发送统计请求。
export function initAnalytics() {}
export function trackPageView(path: string, title?: string) { void path; void title }
export function trackEvent(name: string, props: Record<string, string | number | boolean | null | undefined> = {}) { void name; void props }
