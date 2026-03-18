# GEO Toolkit (GEO 工具集)

[English](./README.md) | [中文](./README.zh.md)

一个完整的生成式引擎优化 (GEO) 工具集，基于 React、Rspack 和 Tailwind CSS 构建。这个工具集帮助您优化内容，提高在 ChatGPT、Perplexity 和 Google AI Overviews 等 AI 搜索引擎中的可见性。

![GEO Toolkit](https://img.shields.io/badge/GEO-Optimizaiton-blue) ![React](https://img.shields.io/badge/React-18-blue) ![Rspack](https://img.shields.io/badge/Rspack-v1-green) ![License](https://img.shields.io/badge/License-MIT-yellow)

## 功能特性

### 🛠️ 核心工具

| 功能 | 描述 |
|------|------|
| **Schema 生成器** | 为文章、组织、FAQ、网站和操作指南生成 JSON-LD 结构化数据 |
| **内容分析器** | 从 6 个维度分析内容：完整性、丰富度、新鲜度、权威性、兼容性、AI 可读性 |
| **llms.txt 生成器** | 创建 AI 友好的网站描述，便于爬虫抓取 |
| **URL 内容获取器** | 获取和分析任意 URL 的内容 |
| **GEO 文章生成器** | 输入网址，AI 生成多篇不同风格的文章，Tab 切换，一键复制发布 |

### 🤖 AI 集成

- **MiniMax API 集成** - 使用 AI 模型生成优化内容
- **自定义提示词** - 专业的 GEO 优化提示词
- **可配置** - 在界面中轻松配置 API Key

### 📊 交互式工作流

- **逐步优化** - 从分析到优化的引导式工作流
- **优化前后对比** - 比较原始内容和优化内容
- **仪表板** - 跟踪优化历史和结果
- **示例工作流** - 通过交互式示例学习 GEO 最佳实践

## 快速开始

### 环境要求

- Node.js 18+
- npm 或 pnpm

### 安装

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

### 生产环境构建

```bash
npm run build
```

构建后的文件将位于 `dist` 目录。

## 项目结构

```
src/
├── lib/
│   └── geo/
│       ├── api-client.ts      # MiniMax API 集成
│       ├── config.ts         # 配置管理
│       ├── content-analyzer.ts # 内容分析引擎
│       ├── prompts.ts        # GEO 优化提示词
│       ├── schema-generator.ts # JSON-LD Schema 生成器
│       ├── url-fetcher.ts    # URL 内容获取器
│       └── llms-generator.ts # llms.txt 生成器
├── components/
│   └── geo/
│       ├── SchemaGenerator.tsx   # Schema 生成器界面
│       ├── ContentAnalyzer.tsx   # 内容分析器界面
│       └── LLMSGenerator.tsx   # llms.txt 生成器界面
└── pages/
    └── fullPage/
        ├── GEODemo.tsx       # GEO 工具演示
        ├── GEOOptimizer.tsx  # AI 驱动的优化器
        ├── GEOExample.tsx    # 交互式工作流示例
        ├── GEODashboard.tsx   # 结果仪表板
        └── GEOWriter.tsx      # 多风格文章生成器
```

## 路由

| 路径 | 描述 |
|------|------|
| `/` | 首页 |
| `/geo` | GEO 工具演示（Schema、内容分析器、llms.txt 生成器） |
| `/geo-example` | 交互式 GEO 工作流示例 |
| `/geo-optimizer` | AI 驱动的内容优化器（支持 MiniMax API） |
| `/geo-dashboard` | 优化结果和统计仪表板 |
| `/geo-writer` | GEO 文章生成器（输入网址，多风格文章，Tab 切换，一键复制） |

## 配置

### MiniMax API 配置

1. 从 [MiniMax 平台](https://platform.minimaxi.com) 获取 API Key
2. 打开 GEO Optimizer 页面
3. 点击右上角的"配置 API"
4. 输入您的 API Key 并选择模型
5. 点击"保存并测试"

### 支持的模型

- MiniMax-M2.5（默认）
- MiniMax-M2.5-highspeed
- MiniMax-M2.1
- abab6.5s-chat

## GEO 最佳实践

### 1. 结构化内容

- 使用清晰的标题（##、###）
- 在开头添加定义
- 使用列表和步骤
- 包含优缺点对比
- 添加 FAQ 部分

### 2. 技术优化

- 添加 JSON-LD Schema 标记
- 创建 llms.txt 文件
- 使用语义化 HTML
- 添加 meta 描述

### 3. 内容质量

- 撰写全面的内容（300+ 字）
- 包含数据和引用
- 定期更新内容
- 使用自然语言

## 技术栈

- **框架**: React 18 + React Router
- **打包工具**: Rspack
- **样式**: Tailwind CSS
- **图标**: Lucide React
- **AI**: MiniMax API

## 许可证

MIT 许可证 - 可以将此项目用于任何目的。

## 贡献

欢迎贡献！请随时提交 Pull Request。

---

了解更多关于 GEO 的信息：
- [什么是 GEO？](https://www.geogen.io/articles/generative-engine-optimization-the-ultimate-guide-to-geo)
- [21st.dev](https://21st.dev) - 为您的项目提供优秀的 UI 组件
