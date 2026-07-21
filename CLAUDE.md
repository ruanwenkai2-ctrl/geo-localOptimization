# CLAUDE.md

本文档为后续 AI 模型/Agent 在该仓库内进行开发、阅读或维护时提供项目的快速索引。包含项目定位、技术栈、目录结构、关键模块、约定与常用命令。

> 项目名（package.json）：**geo-toolkit**
> 仓库根目录：`/Users/ruanwenkai/ZxcvbnData/kevin/geo-localOptimization`
> 主要说明文档：`README.md` / `README.zh.md`

---

## 1. 项目概述

GEO Toolkit（生成式引擎优化工具集）。围绕 **GEO（Generative Engine Optimization）** 提供一组前端工具，帮助用户优化内容在 ChatGPT / Perplexity / Google AI Overviews 等 AI 搜索引擎中的可见性。

核心能力：
- **Schema 生成器**：生成 JSON-LD 结构化数据（Article / Organization / FAQ / WebSite / WebPage / HowTo / Breadcrumb / Speakable）。
- **内容分析器**：从 6 个维度评分（完整性 / 丰富度 / 新鲜度 / 权威性 / 兼容性 / AI 可读性）。
- **llms.txt 生成器**：生成对 AI 爬虫友好的站点描述文件。
- **URL 内容抓取与改写器**：通过 CORS 代理抓取任意 URL 内容并解析。
- **GEO 文章生成器（GEOWriter）**：输入 URL,按多种风格批量生成文章,支持 Tab 切换、一键复制。
- **AI 接入(CC)**：通过浏览器端 `fetch` 调用 OpenAI 兼容 `/chat/completions` 接口。所有大模型相关配置(地址/Key/模型/超时)集中在 `src/lib/geo/cc-config.ts`,UI 不再提供运行时表单。

---

## 2. 技术栈

| 类别 | 选型 |
|------|------|
| 语言 | TypeScript（`strict: true`，`tsx`） |
| 框架 | React 18（`react-dom/client`，`StrictMode`） |
| 路由 | `react-router-dom` v7（`BrowserRouter`） |
| 打包 | **Rspack v1**（`@rspack/cli`、`@rspack/core`、`builtin:swc-loader`） |
| 样式 | Tailwind CSS 3 + PostCSS + Autoprefixer；Less / CSS（firstPage 子页面） |
| UI 组件库 | 自研 shadcn 风格（`src/components/ui/*`） + `@radix-ui/react-*` + `antd`（按需）+ `lucide-react` 图标 |
| 动画 / 3D | `framer-motion`、`@react-three/fiber`、`@react-three/drei`、`three`、`react-player` |
| LLM API | **CC 大模型**（OpenAI 兼容 `chat/completions`，地址 / Key / 模型集中在 `src/lib/geo/cc-config.ts`） |
| 配置存储 | `localStorage`（key：`geo-config`） |

构建目标浏览器：`chrome>=87, edge>=88, firefox>=78, safari>=14`。

---

## 3. 常用命令

```bash
# 安装依赖
npm install

# 开发服务器（rspack serve，已开启 historyApiFallback 以支持 SPA 路由）
npm run dev

# 生产构建（输出至 dist/）
npm run build
```

> 仓库内已有 `node_modules/` 与 `dist/`（`.gitignore` 已忽略）。无单独的 lint / test 脚本。

---

## 4. 目录结构（要点）

```
geo-localOptimization/
├── index.html               # 入口 HTML；内含 rem 自适应脚本（默认未启用 setRem()）
├── rspack.config.ts         # Rspack 配置：swc-loader（ts/tsx）、less/css/postcss、HMR、@→src 别名
├── tsconfig.json            # paths: { "@/*": ["./src/*"] }；jsx: react-jsx
├── tailwind.config.js       # 使用 HSL CSS 变量主题（--background / --primary / ...）
├── postcss.config.js        # tailwindcss + autoprefixer
├── package.json             # scripts: dev / build
├── README.md / README.zh.md # 用户向说明（含功能、路由、最佳实践）
└── src/
    ├── main.tsx             # React 入口；挂载 <AppRouter/>
    ├── index.css            # 全局样式 + Tailwind 主题 CSS 变量
    ├── react-env.d.ts       # 类型补充
    ├── router/
    │   ├── index.tsx        # 主路由（参见 §6）
    │   └── firstPage/index.tsx  # 备用/历史路由（未被 main.tsx 使用）
    ├── lib/
    │   ├── utils.ts         # cn() = twMerge(clsx(...))
    │   └── geo/             # GEO 业务核心库（纯逻辑，无 React 依赖）
    │       ├── index.ts            # 统一 re-export
    │       ├── cc-config.ts        # ★ CC 大模型配置入口（baseUrl / apiKey / model / temperature / maxTokens / timeoutMs）
    │       ├── config.ts           # 运行时配置（cc-config + localStorage 合并）
    │       ├── prompts.ts          # SYSTEM_PROMPT + buildUserPrompt + EXAMPLE_OUTPUT
    │       ├── api-client.ts       # CC 调用 + JSON 解析（optimizeWithAI / testApiConnection）
    │       ├── schema-generator.ts # 7 类 schema.org JSON-LD 生成器
    │       ├── content-analyzer.ts # 评分器（六维 + 等级映射）
    │       ├── llms-generator.ts   # llms.txt 文本拼接 + robots
    │       └── url-fetcher.ts      # CORS 代理抓取、HTML→text、关键词/标题抽取、再写
    ├── components/
    │   ├── ui/              # shadcn 风格基础组件（button/card/avatar/neon-button/display-cards）
    │   └── geo/             # GEO 业务 UI 组件
    │       ├── SchemaGenerator.tsx
    │       ├── ContentAnalyzer.tsx
    │       ├── LLMSGenerator.tsx
    │       └── index.ts
    ├── pages/
    │   ├── fullPage/        # 由 router 实际加载的页面
    │   │   ├── App.tsx          # 仅作示例（计数器）；被 router 作为 /home 历史保留
    │   │   ├── App.css
    │   │   ├── GEODemo.tsx      # /  与 /geo —— 工具集总览页
    │   │   ├── GEOExample.tsx   # /geo-example —— 引导式工作流示例
    │   │   ├── GEOOptimizer.tsx # /geo-optimizer —— AI 驱动优化器（最大文件 ~856 行）
    │   │   ├── GEODashboard.tsx # /geo-dashboard —— 优化记录仪表板（含 mock 数据）
    │   │   ├── GEOWriter.tsx    # /geo-writer —— 多风格文章批量生成器
    │   │   └── ComponentsDemo.tsx # shadcn 组件展示（当前未挂载路由）
    │   └── firstPage/       # 互动直播/礼物面板示例（与 GEO 工具无关，未挂载路由）
    │       ├── index.tsx
    │       ├── components/  # ChatPanel / GiftPanel / ShareModal / VideoPlayer / AvatarModel
    │       └── styles/      # main.less / components.less + 对应 css
    └── assets/react.svg
```

> 注意：`pages/firstPage/` 与 `router/firstPage/` 并未通过 `main.tsx` 实际挂载，是历史/示例代码。新增 GEO 相关功能时不要误改其中文件。

---

## 5. 别名与导入约定

- `@/...` → `src/...`（同时在 `tsconfig.json` 的 `paths` 与 `rspack.config.ts` 的 `resolve.alias` 中声明）。
- GEO 业务模块**集中从** `@/lib/geo` 导入（`src/lib/geo/index.ts` 已 re-export 全部内容）；只有 `url-fetcher` 内部部分函数会从 `@/lib/geo/url-fetcher` 显式引入（如 `fetchUrlContent`、`generateOptimizedContent`）。
- UI 组件统一从 `@/components/ui/*`；GEO 组件从 `@/components/geo/*`。
- 工具函数 `cn` 从 `@/lib/utils` 导入。

---

## 6. 路由表

定义于 `src/router/index.tsx`（已挂载到 `main.tsx`）：

| 路径 | 组件 | 用途 |
|------|------|------|
| `/` | `GEODemo` | 工具集首页（同 `/geo`） |
| `/geo` | `GEODemo` | Schema / Analyzer / llms.txt 总览 |
| `/geo-example` | `GEOExample` | 引导式 GEO 工作流示例 |
| `/geo-optimizer` | `GEOOptimizer` | URL/手动输入 → AI 优化全流程 |
| `/geo-dashboard` | `GEODashboard` | 优化记录与统计（含 mock） |
| `/geo-writer` | `GEOWriter` | URL → 多风格批量生成文章 |

> README 文档中标注的 `/` 为「首页」，实际实现是 `GEODemo`。`ComponentsDemo` 仅作示例，未挂路由。

---

## 7. 核心模块详解（`src/lib/geo/`）

### 7.1 `cc-config.ts`（★ 配置入口）
- 导出 `CC_CONFIG: CCConfig`,字段：`baseUrl` / `apiKey` / `model` / `temperature` / `maxTokens` / `timeoutMs`。
- 所有大模型调用最终从这里取默认值；想换接入,只需改这一个文件。
- 当前默认值为空字符串,等待运维填入。

### 7.2 `config.ts`
- `GEOConfig`：`ccBaseUrl` / `ccApiKey` / `ccModel`。
- `getConfig()`：`{ ...CC_CONFIG defaults, ...localStorage("geo-config") }`,localStorage 仅作覆盖通道（当前 UI 不再写入,保留接口供后续按需启用）。
- `saveConfig(partial)` / `isConfigured()`：三项齐备才视为已配置。
- 已移除 MiniMax 模型枚举,不再绑定特定厂商。

### 7.3 `prompts.ts`
- `SYSTEM_PROMPT`：中文 GEO 专家系统提示,要求**严格 JSON 输出**：`{ optimizedTitle, optimizedContent, changes[], seoSuggestions[] }`。
- `buildUserPrompt(ctx)`：拼接原标题 / 内容 / 关键词 / 受众 / 行业。
- `EXAMPLE_OUTPUT`：示例输出（供调试/参考）。

### 7.4 `api-client.ts`
- 端点：`<CC_CONFIG.baseUrl>/chat/completions`（OpenAI 兼容）。
- `optimizeWithAI(ctx)`：拼 prompt → POST → 用正则截取首个 `{ ... }` JSON 段解析为 `OptimizeResult`。
- `testApiConnection()`：发一条 `Hi` 的最小请求验证连通。
- 调用时合并优先级：`localStorage` 覆盖 > `CC_CONFIG`；任一关键字段（baseUrl / apiKey / model）缺失时直接抛带文案的错误,UI 自动回退到本地优化。
- 内置 `AbortController` 超时（`CC_CONFIG.timeoutMs`,默认 60s）。

### 7.5 `schema-generator.ts`
导出函数（均返回 JS 对象，使用方负责 `JSON.stringify`）：
- `generateArticleSchema(content, org?)`
- `generateOrganizationSchema(org)`
- `generateFAQSchema(faqs[])`
- `generateBreadcrumbSchema(items[])`
- `generateHowToSchema(steps[])`
- `generateWebSiteSchema(org)` —— 含 `SearchAction` potentialAction
- `generateWebPageSchema(content)`
- `generateSpeakableSchema(selectors[])`
- `generateMultipleSchemas(schemas[])` —— 多 schema 合并为格式化 JSON 字符串

### 7.6 `content-analyzer.ts`
- 入口：`analyzeContent({ title, content, keywords?, publishedAt?, hasSchema, hasStructuredData })`。
- 内部启发式：词数 / 句数 / 关键词命中 / 标题结构 / 定义 / 步骤 / 优缺点 / 引用 / 新鲜度（90 天阈值）/ HTML 残留 / 平均句长 / 中英文混合等。
- 权重：`completeness*0.25 + richness*0.2 + freshness*0.15 + authority*0.2 + compatibility*0.1 + aiReadability*0.1`。
- `getScoreGrade(score)` → `A+` / `A` / `B` / `C` / `D` / `F` + Tailwind 颜色类。

### 7.7 `llms-generator.ts`
- `generateLLMSText(config)`：多层级 `# / ## / ###` Markdown 生成 llms.txt。
- `generateSimpleLLMS(brand, desc, services[], faqs[])`：品牌简版。
- `generateLLMSRobots()`：返回针对 GPTBot / ChatGPT-User / Google-Extended / BingBot 的 robots 片段。

### 7.8 `url-fetcher.ts`
- `fetchUrlContent(url)`：依次尝试三个 CORS 代理：
  1. `https://api.allorigins.win/raw?url=`
  2. `https://corsproxy.io/?`
  3. `https://r.jina.ai/`
- 解析：`<title>` / meta description / og:* / h1 / h2 / links / images / author / publishedAt；自有 `htmlToText`（剥离 script/style/comment + 常见实体反转义）+ `extractKeywords`（含中英文停用词表）。
- `analyzeFetchedContent(content)`：基于 H1/H2/字数/链接数等给出 issues + suggestions。
- `generateOptimizedContent(content)`：本地（无 AI）规则化改写，生成 Markdown + changes 列表。
- `generateLLMSFromContent(content)`：抓取结果 → llms.txt 文本。
- `getSchemaTemplate(type, data)`：返回包裹了 `<script type="application/ld+json">` 的可粘贴片段（type ∈ article/organization/faq/website）。
- `getSchemaUsageGuides()` / `getLLMSUsageGuide()`：UI 使用说明数据。

---

## 8. UI 组件（`src/components/ui/`）

- `button.tsx` / `card.tsx` / `avatar.tsx`：shadcn/ui 风格（基于 `@radix-ui/react-*` + `class-variance-authority`）。
- `neon-button.tsx`：自定义霓虹效果按钮。
- `display-cards.tsx`：卡片陈列组件。
- 主题色基于 CSS 变量（`--primary` / `--background` 等），在 `tailwind.config.js` 内以 `hsl(var(--...))` 形式映射。

GEO 业务组件（`src/components/geo/`）均是受控表单 + 调用 `src/lib/geo/*` 纯函数生成结果的展示型组件。

---

## 9. AI 调用流程（GEOOptimizer / GEOWriter 共用）

1. 页面 mount 时 `useEffect` 读 `isConfigured()` 判断 CC 是否就绪,只在右上角显示一个只读状态徽章（绿色「CC 已就绪」/ 黄色「CC 未配置」）。
2. **没有运行时设置面板。** 想换 baseUrl / apiKey / model,直接编辑 `src/lib/geo/cc-config.ts`。
3. 业务流程：抓取 URL（`fetchUrlContent`）→ 本地分析（`analyzeContent`）→ CC 调用（`optimizeWithAI`）→ 展示 + 复制。
4. 失败回退：URL 抓取失败 → 错误提示;CC 调用失败 → 自动落回本地规则化生成（`generateOptimizedContent` / `generateLocalArticle`）。
5. 鉴权头：`Authorization: Bearer <ccApiKey>`,请求体走 OpenAI 兼容 schema（`model` / `messages` / `temperature` / `max_tokens`）。

---

## 10. 编码风格与约定

- 文件命名：组件 / 页面用 **PascalCase**；纯函数模块用 **kebab-case**（`url-fetcher.ts`、`api-client.ts`）。
- 大量页面顶部存在 `"use client"` 标记（仅历史/Next.js 习惯，对当前 SPA 无效，但请保持一致不要随意删除）。
- 严格 TypeScript（`strict: true`），统一显式定义 `interface`，业务返回值用 `export interface`。
- 字段命名拼写：原 `nimimax*` 已统一改为 `cc*`。如需向后兼容旧 localStorage 数据,需在 `getConfig` 内添加迁移逻辑。
- 中文 UI 文案为主，注释与字段名保留英文。
- 不要添加 README 之外的文档文件，除非用户明确要求。
- 编辑现有文件优先，禁止无谓拆分；避免改动 `pages/firstPage/` 与未挂载路由的代码。

---

## 11. 已知风险与改造点

- `api-client.ts` 的所有大模型参数均来自 `cc-config.ts`,新增/替换接入时**只改 cc-config.ts 即可**,无需动业务代码。
- `fetchUrlContent` 使用第三方公共 CORS 代理,存在失效/限流/隐私风险,部署到生产时应替换为自建后端代理。
- `parseResponse` 用正则 `\{[\s\S]*\}` 抓 JSON,模型输出夹带额外文本/嵌套对象时可能解析错误,必要时改为更严谨的 JSON 抽取。
- `GEOOptimizer.tsx` / `GEOWriter.tsx` 单文件较大（800+ / 650+ 行),扩展功能时优先抽离 hooks/sections,避免继续膨胀。
- 路由模式为 `BrowserRouter`,部署时务必同步配置 server fallback（dev server 已在 `rspack.config.ts` 中开 `historyApiFallback`）。

---

## 12. 快速定位（FAQ 速查）

| 我想… | 去看… |
|------|------|
| 改路由 | `src/router/index.tsx` |
| 加一个 GEO 工具 | 在 `src/lib/geo/` 写纯逻辑 → `src/components/geo/` 写 UI → 在 `src/pages/fullPage/GEODemo.tsx` 或新建页面挂载 |
| 调整评分规则 | `src/lib/geo/content-analyzer.ts` |
| 改 CC 接入地址 / Key / 模型 | **`src/lib/geo/cc-config.ts`(单文件入口)** |
| 改 AI 提示词 / 输出格式 | `src/lib/geo/prompts.ts` |
| 修改主题色 / Tailwind 变量 | `src/index.css` + `tailwind.config.js` |
| 调整打包/loader | `rspack.config.ts` |

---

_Last scanned & generated: 2026-06-26._
