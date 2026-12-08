# MD2Card · 墨工坊

在浏览器中编辑 Markdown，调整卡片样式并导出图片或 PDF。本项目以 md2card 为基础，参考 MarkCard Studio 的部分主题与分页思路。

![编辑器截图](docs/screenshots/editor.png)

## 功能

- 本机授权码登录；未登录无法加载编辑器或访问本地 AI 接口。
- Markdown 实时预览，支持表格、代码、列表、`==高亮==` 和常用排版；可打开本地 Markdown、切换编辑器自动换行、展开标题大纲并拖动编辑区宽度。
- 手动分页：开启「横线拆分多卡片」后，使用上下各有空行的 `===` 分隔卡片；标题下划线和代码围栏中的 `===` 保留原意。也可开启自动分页和按二级标题分页，或选择全文自适应高度导出单张长图。
- 支持 KaTeX 公式、Mermaid 流程图和 JSON 格式的 ECharts 图表。图表解析失败时显示错误和原始内容。
- 调整主题、卡片尺寸、字体、颜色、背景、页眉页脚、Logo、水印和页码。新增瑞士网格、蓝图工坊主题。
- 导出 PNG、JPG、SVG、卡片 PDF、A4 图片 PDF、A4 可编辑文字 PDF、PNG ZIP、长 PNG、Markdown 或 Markdown 图片包；可在导出前检查卡片尺寸、图表及图片读取问题。
- A4 图片 PDF 点击后直接下载；可编辑文字版会打开浏览器打印对话框，请选择「另存为 PDF」，并开启「背景图形」以保留主题背景。
- 本地多文档支持新建、复制、重命名、删除和切换；手动或空闲五分钟自动保存历史，恢复前可对照正文。支持当前项目与完整工作区备份、恢复日志和多标签写入保护。
- 支持选择或粘贴本地图片、压缩静态图片、选择目录匹配普通相对图片链接，也可使用网络图片。
- 支持手动分页下的单卡样式、封面与结束页、样式预设、指定页导出及 AI 结果预览。

操作示例与格式说明见 [使用说明](docs/use-guide.md)，近期变更见 [近期更新](docs/recent-updates.md)，未完成事项见 [功能增强计划](docs/feature-enhancement-plan.md)。

## 本地运行

需要 Node.js 20 或以上及 npm。当前自动化测试使用 Node.js 24；浏览器测试使用 Microsoft Edge。

```bash
cd front
npm ci
npm run dev
```

启动前将 `front/sample.env` 复制为 `front/.env`，设置 `APP_AUTH_CODE` 为 20 位随机字母、数字、`-` 或 `_`。可用 `node -e "console.log(require('node:crypto').randomBytes(15).toString('base64url'))"` 生成；已有 `.env` 时请编辑原文件，不要覆盖。不要把授权码提交到 Git。

打开 Vite 输出的本地地址，通常为 `http://127.0.0.1:5173/`，输入 `.env` 中的授权码。会话有效期为 12 小时，退出登录或服务重启后需重新登录。应用无需启动账号后端；原账号、云同步和分享功能已停用。已有后端文件和数据不会被自动删除。

使用 AI 时，在 `front/.env` 中填写对应服务商的 API Key 并重启 `npm run dev`。已有 `front/.env` 时请自行编辑，不要覆盖。密钥只由本机服务读取，`.env` 已被 Git 忽略；不要使用 `VITE_` 前缀。某些工作区中的 `front/.env.production` 可能已被版本控制，请勿在该文件填写密钥。`npm run preview` 也支持本机 AI 代理，单独托管静态构建文件时不包含该代理。

## 数据与使用限制

- 授权码用于本机 Vite 服务的访问控制，并不加密浏览器中的草稿；单独托管静态构建文件不会提供该服务端验证。
- 草稿和 AI 模板保存在浏览器 localStorage。项目备份只包含当前文档及其样式；“备份全部文档”包含多文档、历史、样式预设、常用文案和 AI 模板，不会主动读取配置中的授权码或 API Key。清除站点数据可能删除本地草稿；草稿损坏时可下载包含原始内容的备份，再确认是否重置。
- 同一时间仅一个标签页可保存；其他标签页可导出当前单项目，关闭持锁页后刷新接管。浏览器须支持 Web Locks；不支持时为避免覆盖会禁止保存。文档页不占用编辑锁。
- 图片以数据地址写入 Markdown，较大的图片可能超过浏览器本地存储限制。本地相对图片需要选择图片目录匹配或重新选择文件。网络图片导出依赖图片服务器允许跨域读取。
- 全文自适应高度生成单张图片；浏览器画布有大小限制，超限时需要降低导出分辨率或拆分内容。
- 单卡样式仅适用于手动分页，正文或页序变化后需要重新设置。自动分页遇到无法拆分的超大内容会提示并阻止截断导出；手动分页时应自行检查内容是否溢出。长 PNG 受浏览器画布尺寸与内存限制。
- AI 密钥保存在本机 `front/.env`，AI 请求经本机服务转发到所选服务商；润色、摘要、改写会发送当前正文。此前版本存入浏览器的旧密钥不会自动删除，请自行检查和清理，清理站点数据前请备份草稿。
- 不要将本地服务暴露到公网；`dev:local`、`proxy` 和 `mcp` 引用的旧脚本未提供，请使用上述启动命令。

## 检查与测试

```bash
# 前端（在 front 目录）
npm run build:nopreview
npm run lint

# 前端独立测试（在项目根目录，Node.js 24）
node --test --test-concurrency=1 "front/tests/*.test.mjs"
```

浏览器测试的准备方式见 [部署前检查](docs/deployment.md)。近期检查通过构建、单元测试及相关浏览器回归；lint 没有错误，仍有 2 条 Fast Refresh 警告。历史状态见 [开发基线](docs/baseline.md)。

`npm run build` 会生成并覆盖受版本管理的 `front/public/og-image.png`，并使用浏览器预渲染；需要完整构建时建议使用隔离副本。`npm run build:nopreview` 不执行这两个步骤。

本地模式的历史验证记录见 [任务清单](docs/todo.md)。真实远程图片和其他浏览器仍需进一步验收。

## 项目结构

```text
front/      React、TypeScript、Vite 网页应用
backend/    历史账号及工作区服务，本地模式不使用
deploy/     现有部署配置
docs/       规划、使用、数据安全及验证记录
```

当前 Cloudflare 部署配置和限制见 [Cloudflare 部署说明](docs/cloudflare-deployment.md)；项目尚未完成全面安全审计。

## 许可与来源

项目采用 [AGPL-3.0](LICENSE)。参考 MarkCard Studio 的主题来源及许可记录见 [主题来源](docs/theme-attribution.md)；对外发布前应核对适用的许可义务。

[English README（原版本，尚未同步）](README.en.md)
