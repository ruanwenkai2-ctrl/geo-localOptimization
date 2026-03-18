# GEO Toolkit

[English](./README.md) | [中文](./README.zh.md)

A comprehensive Generative Engine Optimization (GEO) toolkit built with React, Rspack, and Tailwind CSS. This toolkit helps you optimize your content for better visibility in AI-powered search engines like ChatGPT, Perplexity, and Google AI Overviews.

![GEO Toolkit](https://img.shields.io/badge/GEO-Optimizaiton-blue) ![React](https://img.shields.io/badge/React-18-blue) ![Rspack](https://img.shields.io/badge/Rspack-v1-green) ![License](https://img.shields.io/badge/License-MIT-yellow)

## Features

### 🛠️ Core Tools

| Feature | Description |
|---------|-------------|
| **Schema Generator** | Generate JSON-LD structured data for Articles, Organizations, FAQs, Websites, and HowTo guides |
| **Content Analyzer** | Analyze your content across 6 dimensions: Completeness, Richness, Freshness, Authority, Compatibility, AI Readability |
| **llms.txt Generator** | Create AI-friendly website descriptions for better crawling |
| **URL Content Fetcher** | Fetch and analyze content from any URL |
| **GEO Writer** | Generate multiple AI-optimized articles in different styles from a URL, with one-click copy |

### 🤖 AI Integration

- **MiniMax API Integration** - Use AI models to generate optimized content
- **Custom Prompts** - Professional GEO optimization prompts for AI models
- **Configurable** - Easy API key configuration in the UI

### 📊 Interactive Workflows

- **Step-by-Step Optimization** - Guided workflow from analysis to optimization
- **Before/After Comparison** - Compare original and optimized content
- **Dashboard** - Track optimization history and results
- **Example Workflow** - Learn GEO best practices with an interactive example

## Quick Start

### Prerequisites

- Node.js 18+
- npm or pnpm

### Installation

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

### Build for Production

```bash
npm run build
```

The built files will be in the `dist` directory.

## Project Structure

```
src/
├── lib/
│   └── geo/
│       ├── api-client.ts      # MiniMax API integration
│       ├── config.ts         # Configuration management
│       ├── content-analyzer.ts # Content analysis engine
│       ├── prompts.ts         # GEO optimization prompts
│       ├── schema-generator.ts # JSON-LD Schema generator
│       ├── url-fetcher.ts    # URL content fetcher
│       └── llms-generator.ts # llms.txt generator
├── components/
│   └── geo/
│       ├── SchemaGenerator.tsx   # Schema generator UI
│       ├── ContentAnalyzer.tsx   # Content analyzer UI
│       └── LLMSGenerator.tsx   # llms.txt generator UI
└── pages/
    └── fullPage/
        ├── GEODemo.tsx       # Main GEO tools demo
        ├── GEOOptimizer.tsx   # AI-powered optimizer
        ├── GEOExample.tsx     # Interactive workflow example
        ├── GEODashboard.tsx   # Results dashboard
        └── GEOWriter.tsx      # Multi-style article generator with URL input
```

## Routes

| Path | Description |
|------|-------------|
| `/` | Home page |
| `/geo` | GEO tools demo with Schema, Content Analyzer, llms.txt generator |
| `/geo-example` | Interactive GEO workflow example |
| `/geo-optimizer` | AI-powered content optimizer with MiniMax API |
| `/geo-dashboard` | Optimization results and statistics dashboard |
| `/geo-writer` | Generate multiple GEO-optimized articles from URL with different styles (Tab-separated, one-click copy) |

## Configuration

### MiniMax API Setup

1. Get your API key from [MiniMax Platform](https://platform.minimaxi.com)
2. Open the GEO Optimizer page
3. Click "配置 API" (Configure API) in the top right
4. Enter your API key and select a model
5. Click "保存并测试" (Save and Test)

### Supported Models

- MiniMax-M2.5 (default)
- MiniMax-M2.5-highspeed
- MiniMax-M2.1
- abab6.5s-chat

## GEO Best Practices

### 1. Structured Content

- Use clear headings (##, ###)
- Add definitions at the beginning
- Use lists and steps
- Include pros/cons comparisons
- Add FAQ sections

### 2. Technical Optimization

- Add JSON-LD Schema markup
- Create llms.txt file
- Use semantic HTML
- Add meta descriptions

### 3. Content Quality

- Write comprehensive content (300+ words)
- Include data and citations
- Update content regularly
- Use natural language

## Tech Stack

- **Framework**: React 18 + React Router
- **Bundler**: Rspack
- **Styling**: Tailwind CSS
- **Icons**: Lucide React
- **AI**: MiniMax API

## License

MIT License - feel free to use this project for any purpose.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

---

For more information about GEO, check out:
- [What is GEO?](https://www.geogen.io/articles/generative-engine-optimization-the-ultimate-guide-to-geo)
- [21st.dev](https://21st.dev) - Great UI components for your projects
