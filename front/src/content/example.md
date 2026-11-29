# 一级标题 (H1)
## 二级标题 (H2)
### 三级标题 (H3)
#### 四级标题 (H4)

---

## 1. 文本格式与高亮

这是普通段落文本。你可以让文字变成 **粗体**、*斜体*、***粗斜体***，或者添加 ~~删除线~~ 和 <u>下划线</u>。
需要强调键盘按键时可以使用 <kbd>Ctrl</kbd> + <kbd>C</kbd>，需要高亮背景色可以使用 ==重点标记==（也支持 <mark>HTML 高亮</mark>），或者在行内插入 `行内代码 (Inline Code)`。

> **引用块 (Blockquote)**：
> 这是一段引用内容，适合用来放置名言、摘要或提示信息。
> > 支持多层嵌套引用。

---

## 2. 列表与任务清单

### 无序与有序列表
* 无序列表项 1
* 无序列表项 2
  * 嵌套子项 A
  * 嵌套子项 B
1. 有序列表第一步
2. 有序列表第二步
3. 有序列表第三步

### 任务清单 (To-Do List)
- [x] 完成需求分析与原型设计
- [x] 编写核心功能代码
- [ ] 进行单元测试与上线部署

---

## 3. 链接、图片与脚注

* **超链接**：访问 [GitHub 官网](https://github.com "悬停提示文字")
* **图片展示**：
  ![示例图片描述](data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22600%22%20height%3D%22150%22%3E%3Crect%20width%3D%22600%22%20height%3D%22150%22%20fill%3D%22%23e8f0ff%22%2F%3E%3Ctext%20x%3D%22300%22%20y%3D%2288%22%20text-anchor%3D%22middle%22%20font-size%3D%2238%22%20fill%3D%22%233764a0%22%3EMarkdown%20Image%3C%2Ftext%3E%3C%2Fsvg%3E)
* **脚注示例**：Markdown 是一种轻量级标记语言[^1]。

[^1]: 由约翰·格鲁伯（John Gruber）于 2004 年创建。

---

## 4. 表格 (对齐方式控制)

| 左对齐列 | 居中对齐列 | 右对齐列 | 状态 |
| :--- | :---: | ---: | :---: |
| 项目 Alpha | 2026-01 | ¥12,800.00 | ✅ 完成 |
| 项目 Beta | 2026-06 | ¥8,500.50 | ⏳ 进行中 |
| 项目 Gamma | 2026-11 | ¥45,000.00 | 📅 规划中 |

---

## 5. 代码块与数学公式 (LaTeX)

### 代码块
```python
def calculate_fibonacci(n: int) -> list[int]:
    """生成前 n 项斐波那契数列"""
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]

print(calculate_fibonacci(6))
```

### 数学公式
* **行内公式**：质能方程为 $E = mc^2$。
* **块级公式**：
$$
f(x) = \int_{-\infty}^{\infty} \hat{f}(\xi)\,e^{2 \pi i \xi x} \,d\xi
$$

---

## 6. 日志示例

* `[INFO]` 系统初始化成功
* `[WARN]` 缓存命中率低于预期
* `[DONE]` 所有任务执行完毕


---

## 7. 图表渲染 (Mermaid 语法)

> **注意**：标准 Markdown 原生不包含图表，本应用支持通过 `mermaid` 代码块渲染以下图表。

### 7.1 流程图 (Flowchart)
```mermaid
graph TD
    A[开始请求] --> B{身份验证是否通过?}
    B -- 是 --> C[查询数据库]
    B -- 否 --> D[返回 401 错误]
    C --> E[组装 JSON 响应]
    E --> F[结束]
    D --> F
```

### 7.2 时序图 (Sequence Diagram)
```mermaid
sequenceDiagram
    participant U as 用户前端
    participant S as 后端服务
    participant D as 数据库
    U->>S: 提交登录表单 (POST /login)
    S->>D: 校验用户名与密码哈希
    D-->>S: 返回用户信息
    S-->>U: 下发 JWT Token
```

### 7.3 饼图 (Pie Chart)
```mermaid
pie title 2026年 Q4 研发时间分配
    "核心功能开发" : 45
    "Bug 修复与重构" : 25
    "技术调研与文档" : 15
    "会议与沟通" : 15
```

### 7.4 甘特图 (Gantt Chart)
```mermaid
gantt
    title 项目开发进度表
    dateFormat  YYYY-MM-DD
    section 设计阶段
    需求评审           :done,    des1, 2026-11-01, 3d
    UI/UX 设计         :active,  des2, 2026-11-04, 5d
    section 开发阶段
    后端接口开发       :         dev1, 2026-11-09, 7d
    前端页面联调       :         dev2, after dev1, 5d
```

---

## 8. 数据图表（ECharts）

使用 `echarts` 代码块填写 JSON 配置，预览会渲染图表。

```echarts
{
  "title": { "text": "每月阅读量" },
  "tooltip": {},
  "xAxis": { "type": "category", "data": ["一月", "二月", "三月", "四月"] },
  "yAxis": { "type": "value" },
  "series": [{ "type": "bar", "data": [12, 20, 15, 28], "itemStyle": { "color": "#3478f6" } }]
}
```

---

## 9. 排版与分页

- 在控制面板选择主题、字体、颜色、背景、光影及图片尺寸。
- 开启「全文自适应高度」可预览并下载一张长图。
- 开启手动分页后，在 `===` 的上下各留一个空行可以拆分卡片；代码围栏内的内容不会被拆分。
- 自动分页会按实际卡片高度计算；较大的图表或表格可能需要调整尺寸。

> 正文保存在当前浏览器；建议通过导出 Markdown 或备份项目保留副本。
