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

function calculateWordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

function calculateSentenceCount(text: string): number {
  return text.split(/[.!?]+/).filter(Boolean).length
}

function hasKeywordInContent(content: string, keywords: string[]): boolean {
  if (!keywords || keywords.length === 0) return true
  const lowerContent = content.toLowerCase()
  return keywords.some((kw) => lowerContent.includes(kw.toLowerCase()))
}

function hasClearStructure(text: string): boolean {
  const hasHeadings = /#{1,6}\s/.test(text) || /\n[A-Z][^\n]{10,}\n/.test(text)
  const hasLists = /[-*]\s/.test(text) || /\d+\.\s/.test(text)
  const hasNumbers = /\d+/.test(text)
  return hasHeadings || hasLists || hasNumbers
}

function hasDefinitions(text: string): boolean {
  const definitionPatterns = [
    /is\s+(?:a|an|the)\s+/i,
    /refers\s+to/i,
    /means/i,
    /defined\s+as/i,
    /is\s+defined\s+as/i,
  ]
  return definitionPatterns.some((pattern) => pattern.test(text))
}

function hasSteps(text: string): boolean {
  const stepPatterns = [
    /first|second|third|finally/i,
    /step\s+\d+/i,
    /\d+\.\s+\w+/,
    /首先|其次|最后/,
  ]
  return stepPatterns.some((pattern) => pattern.test(text))
}

function hasProsCons(text: string): boolean {
  const prosConsPatterns = [
    /pros?\s+(?:and|vs|versus)\s+cons?/i,
    /advantages?\s+(?:and|vs|versus)\s+disadvantages?/i,
    /benefits?\s+(?:and|vs|versus)\s+drawbacks?/i,
    /优点|缺点/,
    /优势|劣势/,
  ]
  return prosConsPatterns.some((pattern) => pattern.test(text))
}

function hasCitations(text: string): boolean {
  const citationPatterns = [
    /according\s+to/i,
    /research\s+shows/i,
    /study\s+finds/i,
    /data\s+(?:shows|suggests|indicates)/i,
    /\(\d+\)/,
    /\[?\d+\]?/,
  ]
  return citationPatterns.some((pattern) => pattern.test(text))
}

function isFreshContent(publishedAt?: string): boolean {
  if (!publishedAt) return false
  const publishDate = new Date(publishedAt)
  const now = new Date()
  const daysDiff = (now.getTime() - publishDate.getTime()) / (1000 * 60 * 60 * 24)
  return daysDiff <= 90
}

export function analyzeContent(options: AnalyzeOptions): ContentAnalysisResult {
  const { title, content, keywords, publishedAt, hasSchema, hasStructuredData } = options

  const issues: ContentIssue[] = []
  const suggestions: string[] = []

  const wordCount = calculateWordCount(content)
  const sentenceCount = calculateSentenceCount(content)

  let completeness = 0
  if (wordCount >= 300) completeness += 30
  else if (wordCount >= 150) completeness += 15
  else issues.push({ type: "warning", category: "Length", message: "内容过短，建议至少 300 字" })

  if (title.length >= 10 && title.length <= 60) completeness += 20
  else issues.push({ type: "warning", category: "Title", message: "标题长度建议在 10-60 字符之间" })

  if (hasKeywordInContent(content, keywords || [])) completeness += 25
  else issues.push({ type: "error", category: "Keywords", message: "内容中未包含目标关键词" })

  if (hasSchema || hasStructuredData) completeness += 25
  else {
    issues.push({ type: "error", category: "Schema", message: "缺少 JSON-LD 结构化数据" })
    suggestions.push("添加 Schema.org 结构化数据以提高 AI 可见性")
  }

  let richness = 0
  if (hasClearStructure(content)) richness += 25
  else {
    issues.push({ type: "info", category: "Structure", message: "建议添加标题和列表结构" })
    suggestions.push("使用 Markdown 标题和列表增强内容结构")
  }

  if (hasDefinitions(content)) richness += 20
  if (hasSteps(content)) richness += 20
  if (hasProsCons(content)) richness += 20
  if (hasCitations(content)) richness += 15

  let freshness = 0
  if (publishedAt) {
    if (isFreshContent(publishedAt)) freshness += 60
    else {
      issues.push({ type: "warning", category: "Freshness", message: "内容可能已过期，建议更新" })
      suggestions.push("定期更新内容以保持新鲜度")
    }
  } else {
    issues.push({ type: "warning", category: "Metadata", message: "缺少发布日期" })
    suggestions.push("添加准确的发布日期")
  }

  let authority = 0
  if (hasCitations(content)) authority += 40
  if (keywords && keywords.length >= 3) authority += 30
  if (sentenceCount > 0) {
    const avgWordsPerSentence = wordCount / sentenceCount
    if (avgWordsPerSentence >= 10 && avgWordsPerSentence <= 25) authority += 30
  }

  let compatibility = 0
  if (!/<[a-z]+[^>]*>/i.test(content)) compatibility += 50
  if (!/\{[^}]+\}/.test(content.replace(/\{[^}]+\}/g, ""))) compatibility += 50

  let aiReadability = 0
  const sentences = content.split(/[.!?]+/).filter(Boolean)
  const avgSentenceLength = sentences.length > 0
    ? sentences.reduce((sum, s) => sum + s.split(/\s+/).length, 0) / sentences.length
    : 0

  if (avgSentenceLength <= 20) aiReadability += 50
  else {
    issues.push({ type: "info", category: "Readability", message: "建议缩短句子长度以提高 AI 可读性" })
  }

  if (!/[\u4e00-\u9fa5]/.test(content) || /[a-zA-Z]/.test(content)) aiReadability += 30

  if (content.length > 0) aiReadability += 20

  const score = Math.round(
    completeness * 0.25 +
    richness * 0.2 +
    freshness * 0.15 +
    authority * 0.2 +
    compatibility * 0.1 +
    aiReadability * 0.1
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
    suggestions: [...new Set(suggestions)],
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
