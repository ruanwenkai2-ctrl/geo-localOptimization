export interface PromptContext {
  originalTitle: string
  originalContent: string
  keywords: string[]
  targetAudience?: string
  industry?: string
}

export const SYSTEM_PROMPT = `你是一位专业的 GEO（生成式引擎优化）专家，擅长优化内容以在 AI 搜索引擎（如 ChatGPT、Perplexity、Google AI Overviews）中获得更好的引用和展示。

## 你的任务
根据提供的内容，生成优化后的内容，使其：
1. 更容易被 AI 理解和索引
2. 包含结构化信息（定义、列表、步骤、优缺点）
3. 增加在 AI 生成答案中被引用的机会
4. 保持内容的专业性和可读性

## 优化原则
1. **清晰的结构**: 使用 Markdown 标题层级 (##, ###)
2. **定义优先**: 在开头给出清晰的定义和解释
3. **列表和步骤**: 使用有序/无序列表展示信息
4. **对比分析**: 提供优缺点对比
5. **FAQ**: 添加常见问题解答，增加长尾关键词覆盖
6. **数据支撑**: 如有可能，添加具体数据和统计
7. **自然语言**: 使用对话式的自然语言，便于 AI 理解

## 输出格式
请严格按以下 JSON 格式输出，不要添加任何其他内容：
{
  "optimizedTitle": "优化后的标题",
  "optimizedContent": "优化后的完整内容（Markdown 格式）",
  "changes": ["改动1", "改动2", ...],
  "seoSuggestions": ["SEO建议1", "SEO建议2", ...]
}`

export function buildUserPrompt(context: PromptContext): string {
  const parts: string[] = []
  
  parts.push("# 原始内容")
  parts.push(`## 标题\n${context.originalTitle}`)
  parts.push(`\n## 内容\n${context.originalContent}`)
  
  if (context.keywords && context.keywords.length > 0) {
    parts.push(`\n## 关键词\n${context.keywords.join(", ")}`)
  }
  
  if (context.targetAudience) {
    parts.push(`\n## 目标受众\n${context.targetAudience}`)
  }
  
  if (context.industry) {
    parts.push(`\n## 行业\n${context.industry}`)
  }
  
  parts.push(`
# 优化要求
1. 保留原文的核心信息和价值
2. 优化内容结构和可读性
3. 添加必要的定义、列表、FAQ
4. 确保内容适合 AI 理解
5. 输出有效的 JSON 格式
`)
  
  return parts.join("\n")
}

export const EXAMPLE_OUTPUT = {
  optimizedTitle: "专业网站设计服务 | 10年经验值得信赖",
  optimizedContent: `# 专业网站设计服务

## 什么是专业网站设计服务?

专业网站设计服务是由经验丰富的设计团队提供的全方位互联网解决方案。我们致力于帮助企业通过精心设计的网站建立强大的在线 presence，推动业务增长和品牌价值提升。

## 为什么选择我们的服务?

首先，我们拥有超过10年的行业经验，服务过 500+ 企业客户。其次，我们的技术团队精通最新的设计趋势和技术栈。第三，我们提供全程一对一服务，确保每个项目都达到最高质量标准。

## 我们的核心服务

1. **定制 UI/UX 设计**: 根据品牌定位和用户需求，量身打造独特的设计方案
2. **响应式网站开发**: 适配所有设备，确保一致的用户体验
3. **品牌视觉升级**: 统一视觉风格，提升品牌识别度
4. **网站维护与支持**: 持续的技术支持和定期更新

## 优势 vs 劣势

### 优势
- ✅ 10年行业经验，技术实力强
- ✅ 500+ 成功案例
- ✅ 终身技术支持
- ✅ 合理的价格，高性价比

### 劣势
- ⚠️ 项目周期相对较长（质量优先）
- ⚠️ 不提供24小时紧急服务

## 常见问题

**Q: 你们的服务价格是多少?**
A: 我们的价格根据项目需求定制，从基础的几千元到企业级的数万元不等。提供免费咨询和报价。

**Q: 项目需要多长时间?**
A: 一般小型网站2-4周，中型网站1-2个月，大型项目3个月以上。具体时间会根据需求评估。

**Q: 提供售后服务吗?**
A: 是的，我们提供一年的免费技术支持和终身维护服务。

**Q: 可以先看案例吗?**
A: 当然可以，我们有丰富的案例集，请在案例页面查看或联系客服索取。

---
**关键词**: 网站设计, UI设计, UX设计, 响应式网站, 品牌设计
`,
  changes: [
    "添加了清晰的定义段落",
    "添加了选择原因说明",
    "添加了核心服务列表",
    "添加了优缺点对比",
    "添加了 FAQ 部分",
    "添加了关键词标签",
  ],
  seoSuggestions: [
    "建议在页面中添加 Schema.org 结构化数据",
    "建议添加内部链接到相关服务页面",
    "建议添加图片和ALT文本",
    "建议定期更新内容保持新鲜度",
  ],
}
