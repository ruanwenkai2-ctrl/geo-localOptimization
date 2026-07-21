// GEO 内容评分器
// 设计要点:
//   * 中英文混合友好(分词、分句、定义/步骤/引用模式都同时覆盖中英)
//   * 每个维度都尽量基于可证伪的启发式信号,而非"恒为真"的判断
//   * 暴露子项分数(geoSignals)以便 UI 给出针对性建议,以及供 refine prompt 反馈

export interface ContentAnalysisResult {
  score: number
  completeness: number
  richness: number
  freshness: number
  authority: number
  compatibility: number
  aiReadability: number
  issues: ContentIssue[]
  suggestions: string[]
  geoSignals: GeoSignals
}

export interface GeoSignals {
  hasTLDR: boolean
  hasFAQ: boolean
  hasHeadings: boolean
  hasLists: boolean
  hasTable: boolean
  hasDefinition: boolean
  hasSteps: boolean
  hasProsCons: boolean
  hasCitation: boolean
  hasNumbers: boolean
  wordCount: number
  sentenceCount: number
  avgSentenceLength: number
  longParagraphRatio: number
  emptyAdjectiveCount: number
}

export interface ContentIssue {
  type: "error" | "warning" | "info"
  category: string
  message: string
}

export interface AnalyzeOptions {
  title: string
  content: string
  keywords?: string[]
  publishedAt?: string
  hasSchema: boolean
  hasStructuredData: boolean
}

// --- 中英文友好的文本工具 ---

function isCJK(text: string): boolean {
  return /[一-龥]/.test(text)
}

function countChars(text: string): number {
  return Array.from(text.replace(/\s+/g, "")).length
}

function countWords(text: string): number {
  // 英文按空格分;中文按字符算(每字 ≈ 0.8 word,近似按字数 / 1.6)
  const ascii = text.replace(/[一-龥]/g, " ")
  const enWords = ascii.split(/\s+/).filter(Boolean).length
  const cjk = (text.match(/[一-龥]/g) || []).length
  return enWords + Math.round(cjk / 1.6)
}

function splitSentences(text: string): string[] {
  // 同时按中英文句末符切分;过滤掉过短碎片
  return text
    .split(/[.!?。!?;;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4)
}

function avgSentenceLength(sentences: string[]): number {
  if (sentences.length === 0) return 0
  const total = sentences.reduce((sum, s) => sum + countWords(s), 0)
  return total / sentences.length
}

// 单段超长比例(超过 5 行/约 300 字判定为长段)
function longParagraphRatio(text: string): number {
  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  if (paras.length === 0) return 0
  const longCount = paras.filter((p) => countChars(p) > 300).length
  return longCount / paras.length
}

function hasKeywordInContent(content: string, keywords: string[]): boolean {
  if (!keywords || keywords.filter(Boolean).length === 0) return true
  const lower = content.toLowerCase()
  return keywords.some((kw) => kw && lower.includes(kw.toLowerCase()))
}

function hasHeadings(text: string): boolean {
  return /(^|\n)#{1,6}\s/.test(text)
}

function hasLists(text: string): boolean {
  return /(^|\n)\s*([-*+]\s|\d+[.、]\s)/.test(text)
}

function hasTable(text: string): boolean {
  return /\|.+\|.+\|/.test(text) && /\n\s*\|?\s*[-:]+/.test(text)
}

function hasTLDR(text: string): boolean {
  return /\b(tl;?dr|tldr|总结|摘要|一句话(看懂|总结))\b/i.test(text) || /^>\s/m.test(text)
}

function hasFAQ(text: string): boolean {
  return (
    /(##\s*(faq|常见问题|q\s*&\s*a))/i.test(text) ||
    /(\bQ\s*[:：])[\s\S]{1,200}?(\bA\s*[:：])/.test(text) ||
    /\*\*Q[:：]/.test(text)
  )
}

function hasDefinition(text: string): boolean {
  const patterns = [
    /\bis\s+(?:a|an|the)\s+/i,
    /\brefers\s+to\b/i,
    /\bmeans\b/i,
    /\bdefined\s+as\b/i,
    /是指/, /指的是/, /即\s*[:：]/, /是一种/, /是一个/, /定义为/, /是\s*[^,,。.;;]{2,}(?:的)?(一种|一个|平台|方法|工具|系统|服务)/,
  ]
  return patterns.some((p) => p.test(text))
}

function hasSteps(text: string): boolean {
  const patterns = [
    /\b(first|second|third|finally|step\s*\d+)\b/i,
    /(^|\n)\s*\d+[.、)]\s+\S/,
    /首先|其次|然后|接着|最后|第\s*[一二三四五六七八九十1-9]\s*步/,
  ]
  return patterns.some((p) => p.test(text))
}

function hasProsCons(text: string): boolean {
  const patterns = [
    /pros?\s+(?:and|vs|versus|&)\s+cons?/i,
    /advantages?\s+(?:and|vs|versus|&)\s+disadvantages?/i,
    /benefits?\s+(?:and|vs|versus|&)\s+drawbacks?/i,
    /优点[\s\S]{0,200}缺点/, /优势[\s\S]{0,200}劣势/, /利弊/, /对比/,
  ]
  return patterns.some((p) => p.test(text))
}

function hasCitation(text: string): boolean {
  const patterns = [
    /according\s+to/i,
    /research\s+shows/i,
    /study\s+(?:finds|shows)/i,
    /data\s+(?:shows|suggests|indicates)/i,
    /(\bsource\s*[:：])/i,
    /\[\d+\]/,
    /根据[\s\S]{0,30}(报告|数据|研究|官方|公告)/,
    /数据(显示|表明|来源)/,
    /参考资料|引用来源|来源[:：]/,
  ]
  return patterns.some((p) => p.test(text))
}

function hasNumericEvidence(text: string): boolean {
  // 有具体数字/百分比/年份/范围,这些对 AI 引用最有价值
  return /(\d+\s*%|\d{4}\s*年|\d+(\.\d+)?\s*(倍|次|人|个|元|美元|usd|cny))/i.test(text) || /\d+\s*[-–~]\s*\d+/.test(text)
}

function countEmptyAdjectives(text: string): number {
  // 高频空话(无证据修饰)的简单统计
  const words = ["专业的", "卓越的", "领先的", "顶尖的", "一流的", "优秀的", "强大的", "高效的", "完美的", "丰富的经验"]
  let count = 0
  for (const w of words) {
    const matches = text.match(new RegExp(w, "g"))
    if (matches) count += matches.length
  }
  return count
}

function freshnessFromDate(publishedAt?: string): { score: number; reason: "fresh" | "mid" | "stale" | "missing" } {
  if (!publishedAt) return { score: 0, reason: "missing" }
  const d = new Date(publishedAt)
  if (Number.isNaN(d.getTime())) return { score: 0, reason: "missing" }
  const days = (Date.now() - d.getTime()) / (1000 * 60 * 60 * 24)
  if (days <= 90) return { score: 100, reason: "fresh" }
  if (days <= 365) return { score: 60, reason: "mid" }
  return { score: 25, reason: "stale" }
}

// --- 主入口 ---

export function analyzeContent(options: AnalyzeOptions): ContentAnalysisResult {
  const { title, content, keywords, publishedAt, hasSchema, hasStructuredData } = options

  const issues: ContentIssue[] = []
  const suggestions: string[] = []

  const wordCount = countWords(content)
  const sentences = splitSentences(content)
  const avgSL = avgSentenceLength(sentences)
  const cjk = isCJK(content)
  const titleLen = cjk ? countChars(title) : title.length

  const signals: GeoSignals = {
    hasTLDR: hasTLDR(content),
    hasFAQ: hasFAQ(content),
    hasHeadings: hasHeadings(content),
    hasLists: hasLists(content),
    hasTable: hasTable(content),
    hasDefinition: hasDefinition(content),
    hasSteps: hasSteps(content),
    hasProsCons: hasProsCons(content),
    hasCitation: hasCitation(content),
    hasNumbers: hasNumericEvidence(content),
    wordCount,
    sentenceCount: sentences.length,
    avgSentenceLength: Math.round(avgSL * 10) / 10,
    longParagraphRatio: Math.round(longParagraphRatio(content) * 100) / 100,
    emptyAdjectiveCount: countEmptyAdjectives(content),
  }

  // --- 完整性(0-100) ---
  let completeness = 0
  if (wordCount >= 600) completeness += 30
  else if (wordCount >= 300) completeness += 22
  else if (wordCount >= 150) completeness += 12
  else issues.push({ type: "warning", category: "Length", message: `内容偏短(约 ${wordCount} 词),建议至少 300 词` })

  const titleOK = cjk ? titleLen >= 8 && titleLen <= 40 : titleLen >= 10 && titleLen <= 60
  if (titleOK) completeness += 20
  else issues.push({ type: "warning", category: "Title", message: `标题长度不理想(中文 8-40 字 / 英文 10-60 字符)` })

  if (hasKeywordInContent(content, keywords || [])) completeness += 25
  else {
    issues.push({ type: "error", category: "Keywords", message: "内容中未包含目标关键词" })
    suggestions.push("在标题、首段和小标题中各出现一次主关键词")
  }

  if (hasSchema || hasStructuredData) completeness += 25
  else {
    issues.push({ type: "error", category: "Schema", message: "缺少 JSON-LD 结构化数据" })
    suggestions.push("注入 Article 或 FAQPage 的 JSON-LD,以提升 AI 引擎对实体的识别准确率")
  }

  // --- 丰富度(0-100):答案块结构信号 ---
  let richness = 0
  if (signals.hasTLDR) richness += 15
  else suggestions.push("在开头加 2-4 句 TL;DR,这是 AI 引擎最常直接引用的位置")

  if (signals.hasHeadings) richness += 15
  else issues.push({ type: "info", category: "Structure", message: "缺少 Markdown 标题层级" })

  if (signals.hasLists) richness += 12
  if (signals.hasTable) richness += 8
  if (signals.hasDefinition) richness += 12
  if (signals.hasSteps) richness += 10
  if (signals.hasProsCons) richness += 10
  if (signals.hasFAQ) richness += 18
  else suggestions.push("添加 3-6 条 FAQ,覆盖'是什么/怎么做/多少钱/对比'等用户高频问句")
  richness = Math.min(richness, 100)

  // --- 新鲜度(0-100) ---
  const fresh = freshnessFromDate(publishedAt)
  let freshness = fresh.score
  if (fresh.reason === "missing") {
    // 没拿到日期不应该 0 分:看正文里是否带年份/"最新"提示作为补偿信号
    const nowYear = new Date().getFullYear()
    if (new RegExp(`${nowYear}|${nowYear - 1}`).test(content) || /最新|更新于|截至/.test(content)) {
      freshness = 50
      issues.push({ type: "info", category: "Freshness", message: "未提供发布日期,但正文含年份/'最新'信号(部分补偿)" })
    } else {
      freshness = 30
      issues.push({ type: "warning", category: "Metadata", message: "缺少发布日期且正文无年份信号" })
      suggestions.push("在内容或 meta 中添加发布/更新日期,并在正文显式写出年份")
    }
  } else if (fresh.reason === "stale") {
    issues.push({ type: "warning", category: "Freshness", message: "内容超过 1 年未更新" })
    suggestions.push("定期复盘并更新内容,AI 引擎对时效有强偏好")
  }

  // --- 权威性(0-100):引用、数据、关键词覆盖、句长 ---
  let authority = 0
  if (signals.hasCitation) authority += 30
  else suggestions.push("引用权威来源(机构/标准/官方文档),提升 E-E-A-T 中的 Authoritativeness")

  if (signals.hasNumbers) authority += 25
  else suggestions.push("加入具体数字(百分比、版本号、范围),AI 答案块偏好可量化的论据")

  if (keywords && keywords.filter(Boolean).length >= 3) authority += 15

  if (avgSL >= 8 && avgSL <= 22) authority += 15
  else if (avgSL > 0) issues.push({ type: "info", category: "Readability", message: `平均句长 ${signals.avgSentenceLength},建议 8-22 词之间` })

  // 空话扣分
  if (signals.emptyAdjectiveCount > 0) {
    const penalty = Math.min(15, signals.emptyAdjectiveCount * 3)
    authority -= penalty
    suggestions.push(`检测到 ${signals.emptyAdjectiveCount} 处空泛形容词('专业的/卓越的'等),建议替换为具体数据或案例`)
  } else {
    authority += 15
  }
  authority = Math.max(0, Math.min(authority, 100))

  // --- 兼容性(0-100):是否对 AI 友好的纯文本/Markdown ---
  let compatibility = 0
  const hasRawHtml = /<[a-z]+[^>]*>/i.test(content)
  if (!hasRawHtml) compatibility += 40
  else {
    issues.push({ type: "warning", category: "Compatibility", message: "正文混入 HTML 标签,AI 抽取易出错" })
    suggestions.push("将正文转为 Markdown,或剥离 HTML 标签后再发布")
  }

  if (signals.longParagraphRatio === 0) compatibility += 30
  else if (signals.longParagraphRatio < 0.3) compatibility += 20
  else {
    issues.push({ type: "info", category: "Compatibility", message: `存在 ${Math.round(signals.longParagraphRatio * 100)}% 的超长段落` })
    suggestions.push("把长段落拆成 3-5 行的短段,便于 AI 切分答案块")
  }

  if (signals.hasHeadings && signals.hasLists) compatibility += 30
  else if (signals.hasHeadings || signals.hasLists) compatibility += 15
  compatibility = Math.min(compatibility, 100)

  // --- AI 可读性(0-100) ---
  let aiReadability = 0
  if (avgSL > 0 && avgSL <= 20) aiReadability += 35
  else if (avgSL > 0 && avgSL <= 28) aiReadability += 20
  else if (avgSL > 0) issues.push({ type: "info", category: "Readability", message: "句子普遍偏长,建议拆短" })

  if (signals.hasTLDR) aiReadability += 20
  if (signals.hasHeadings) aiReadability += 15
  if (signals.hasLists) aiReadability += 10
  if (signals.hasFAQ) aiReadability += 10
  if (wordCount >= 200) aiReadability += 10
  aiReadability = Math.min(aiReadability, 100)

  const score = Math.round(
    completeness * 0.22 +
    richness * 0.22 +
    freshness * 0.12 +
    authority * 0.2 +
    compatibility * 0.12 +
    aiReadability * 0.12
  )

  return {
    score,
    completeness: Math.round(completeness),
    richness: Math.round(richness),
    freshness: Math.round(freshness),
    authority: Math.round(authority),
    compatibility: Math.round(compatibility),
    aiReadability: Math.round(aiReadability),
    issues,
    suggestions: Array.from(new Set(suggestions)),
    geoSignals: signals,
  }
}

export function getScoreGrade(score: number): { grade: string; color: string } {
  if (score >= 90) return { grade: "A+", color: "text-green-600" }
  if (score >= 80) return { grade: "A", color: "text-green-500" }
  if (score >= 70) return { grade: "B", color: "text-blue-500" }
  if (score >= 60) return { grade: "C", color: "text-yellow-500" }
  if (score >= 50) return { grade: "D", color: "text-orange-500" }
  return { grade: "F", color: "text-red-500" }
}

// --- 把评分结果翻译成 LLM 可执行的"修复指令"(供 refine prompt 使用) ---

import type { ScoreFeedback } from "./prompts"

export function toScoreFeedback(result: ContentAnalysisResult): ScoreFeedback {
  const weak: ScoreFeedback["weakDimensions"] = []
  const push = (name: string, score: number, hint: string) => {
    if (score < 70) weak.push({ name, score, hint })
  }
  push("完整性", result.completeness, "补足主关键词、合适的标题长度、JSON-LD 结构化数据")
  push("丰富度", result.richness, "加 TL;DR、列表、定义、对比、FAQ 等答案块结构")
  push("新鲜度", result.freshness, "在内容中明确写出年份/更新日期,补 meta")
  push("权威性", result.authority, "加入引用、具体数据,删除空泛形容词")
  push("兼容性", result.compatibility, "剥离 HTML、拆短长段、补标题与列表")
  push("AI 可读性", result.aiReadability, "缩短句子(8-22 词)、补 TL;DR 与 FAQ")
  return {
    overall: result.score,
    weakDimensions: weak,
    issues: result.issues.map((i) => `[${i.category}] ${i.message}`),
  }
}
