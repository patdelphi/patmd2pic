# Cloudflare 部署准备

目标域名：`md2pic.patdelphi.xyz`。部署配置位于 `front/wrangler.toml`，Worker 位于 `front/worker/index.ts`。

- 静态资源和 AI 接口均由 Worker 授权后处理；未登录不能访问应用资源。
- 授权码作为 Cloudflare Secret 保存；会话保存在 Durable Object，12 小时过期，退出立即撤销。
- 登录和 AI 调用启用 Cloudflare 地区级近似限流；限流不是全局精确计数。
- Markdown 文档和图片仍由浏览器本地处理；用户主动调用 AI 时，输入会发送给选择的 AI 服务商。
- 发布需要创建 Worker、Durable Object 命名空间并绑定自定义域名；发布前应核对 Cloudflare 中是否存在同名 Worker、域名路由或 DNS 冲突。
- 若启用 AI，所需服务商密钥须单独设置为 Cloudflare Secret，不应写入前端或版本库。
- 本地验证使用临时授权码和模拟 AI，不调用真实模型。

## 部署状态（2026-11-29）

已发布到 `https://md2pic.patdelphi.xyz`。使用现有 `.env` 授权码设置 Cloudflare Secret；线上验证未登录资源、登录、页面及脚本、退出均通过。标准浏览器请求头可以访问；默认 Python 请求被 Cloudflare 1010 拦截。当前未配置 AI 服务商密钥。
