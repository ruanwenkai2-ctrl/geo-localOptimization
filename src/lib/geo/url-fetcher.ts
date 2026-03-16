export interface FetchedContent {
  url: string
  title: string
  description: string
  content: string
  keywords: string[]
  author?: string
  publishedAt?: string
  h1: string[]
  h2: string[]
  links: string[]
  images: string[]
}

export interface FetchError {
  message: string
  code?: string
}

function stripScripts(html: string): string {
  return html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
}

function stripStyles(html: string): string {
  return html.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
}

function stripComments(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "")
}

function extractMetaContent(html: string, name: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`, "i"),
  ]
  
  for (const pattern of patterns) {
    const match = html.match(pattern)
    if (match) return match[1]
  }
  return null
}

function extractOgContent(html: string, prop: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']og:${prop}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:${prop}["']`, "i"),
  ]
  
  for (const pattern of patterns) {
    const match = html.match(pattern)
    if (match) return match[1]
  }
  return null
}

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([^<]+)<\/title>/i)
  return match ? match[1].trim() : ""
}

function extractHeadings(html: string, tag: string): string[] {
  const pattern = new RegExp(`<${tag}[^>]*>([^<]+)</${tag}>`, "gi")
  const headings: string[] = []
  let match
  
  while ((match = pattern.exec(html)) !== null) {
    headings.push(match[1].trim())
  }
  
  return headings
}

function extractLinks(html: string): string[] {
  const pattern = /<a[^>]+href=["']([^"']+)["'][^>]*>/gi
  const links: string[] = []
  let match
  
  while ((match = pattern.exec(html)) !== null) {
    if (match[1].startsWith("http")) {
      links.push(match[1])
    }
  }
  
  return links
}

function extractImages(html: string): string[] {
  const pattern = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi
  const images: string[] = []
  let match
  
  while ((match = pattern.exec(html)) !== null) {
    if (match[1].startsWith("http")) {
      images.push(match[1])
    }
  }
  
  return images
}

function htmlToText(html: string): string {
  let text = html
  
  text = stripScripts(text)
  text = stripStyles(text)
  text = stripComments(text)
  
  text = text.replace(/<br\s*\/?>/gi, "\n")
  text = text.replace(/<\/p>/gi, "\n\n")
  text = text.replace(/<\/div>/gi, "\n")
  text = text.replace(/<\/li>/gi, "\n")
  text = text.replace(/<\/h[1-6]>/gi, "\n\n")
  
  text = text.replace(/<[^>]+>/g, " ")
  
  text = text.replace(/&nbsp;/g, " ")
  text = text.replace(/&amp;/g, "&")
  text = text.replace(/&lt;/g, "<")
  text = text.replace(/&gt;/g, ">")
  text = text.replace(/&quot;/g, '"')
  text = text.replace(/&#39;/g, "'")
  text = text.replace(/&rsquo;/g, "'")
  text = text.replace(/&lsquo;/g, "'")
  text = text.replace(/&mdash;/g, "—")
  text = text.replace(/&ndash;/g, "-")
  text = text.replace(/&hellip;/g, "...")
  
  text = text.replace(/\n{3,}/g, "\n\n")
  text = text.replace(/[ \t]+/g, " ")
  
  text = text.trim()
  
  return text
}

function extractKeywords(html: string): string[] {
  const keywords: Set<string> = new Set()
  
  const metaKeywords = extractMetaContent(html, "keywords")
  if (metaKeywords) {
    metaKeywords.split(",").forEach((k) => keywords.add(k.trim().toLowerCase()))
  }
  
  const ogKeywords = extractOgContent(html, "keywords")
  if (ogKeywords) {
    ogKeywords.split(",").forEach((k) => keywords.add(k.trim().toLowerCase()))
  }
  
  const description = extractMetaContent(html, "description") || extractOgContent(html, "description") || ""
  const title = extractTitle(html)
  
  const commonWords = new Set([
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
    "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
    "being", "have", "has", "had", "do", "does", "did", "will", "would",
    "could", "should", "may", "might", "must", "shall", "can", "need",
    "this", "that", "these", "those", "i", "you", "he", "she", "it", "we",
    "they", "what", "which", "who", "whom", "whose", "where", "when", "why",
    "how", "all", "each", "every", "both", "few", "more", "most", "other",
    "some", "such", "no", "nor", "not", "only", "own", "same", "so", "than",
    "too", "very", "just", "也", "的", "了", "是", "在", "我", "有", "和",
    "就", "不", "人", "都", "一", "一个", "上", "也", "很", "到", "说", "要",
    "去", "你", "会", "着", "没有", "看", "好", "自己", "这"
  ])
  
  const words = (title + " " + description).toLowerCase().split(/\W+/)
  words.forEach((word) => {
    if (word.length > 3 && !commonWords.has(word)) {
      keywords.add(word)
    }
  })
  
  return Array.from(keywords).slice(0, 10)
}

export async function fetchUrlContent(url: string): Promise<FetchedContent> {
  const corsProxies = [
    "https://api.allorigins.win/raw?url=",
    "https://corsproxy.io/?",
    "https://r.jina.ai/",
  ]
  
  const tryFetch = async (proxy: string): Promise<string | null> => {
    try {
      const proxyUrl = proxy + encodeURIComponent(url)
      const response = await fetch(proxyUrl, {
        headers: {
          "Accept": "text/html,application/xhtml+xml,*/*",
        },
        signal: AbortSignal.timeout(10000),
      })
      
      if (!response.ok) return null
      
      if (proxy.includes("jina.ai")) {
        return await response.text()
      }
      
      return await response.text()
    } catch {
      return null
    }
  }

  let html = ""
  let usedProxy = ""
  
  for (const proxy of corsProxies) {
    const result = await tryFetch(proxy)
    if (result) {
      html = result
      usedProxy = proxy
      break
    }
  }
  
  if (!html) {
    throw new Error("无法获取网页内容，请检查 URL 是否正确，或该网站是否允许访问")
  }

  let title = ""
  let description = ""
  
  if (usedProxy.includes("jina.ai")) {
    const lines = html.split("\n")
    title = lines[0] || ""
    description = lines.slice(1).join(" ").substring(0, 300)
  } else {
    title = extractTitle(html) || extractOgContent(html, "title") || extractHeadings(html, "h1")[0] || ""
    description = extractMetaContent(html, "description") || extractOgContent(html, "description") || ""
  }
  
  const content = htmlToText(html)
  const keywords = extractKeywords(html)
  const h1 = extractHeadings(html, "h1")
  const h2 = extractHeadings(html, "h2")
  const links = extractLinks(html)
  const images = extractImages(html)
  
  const author = extractMetaContent(html, "author") || extractOgContent(html, "article:author") || undefined
  const publishedAt = extractMetaContent(html, "article:published_time") || extractOgContent(html, "article:published_time") || undefined
  
  return {
    url,
    title,
    description,
    content,
    keywords,
    author,
    publishedAt,
    h1,
    h2,
    links,
    images,
  }
}

export function analyzeFetchedContent(content: FetchedContent) {
  const issues: string[] = []
  const suggestions: string[] = []
  
  if (!content.title || content.title.length < 10) {
    issues.push("标题缺失或过短")
    suggestions.push("添加一个清晰的标题，建议 30-60 个字符")
  }
  
  if (!content.description || content.description.length < 50) {
    issues.push("Meta 描述缺失或过短")
    suggestions.push("添加 meta description，建议 150-160 个字符")
  }
  
  if (content.h1.length === 0) {
    issues.push("缺少 H1 标题")
    suggestions.push("添加一个 H1 标题来定义页面主题")
  } else if (content.h1.length > 1) {
    issues.push("多个 H1 标题")
    suggestions.push("建议只使用一个 H1 标题")
  }
  
  if (content.h2.length < 3) {
    issues.push("内容结构不足")
    suggestions.push("添加更多副标题 (H2) 来组织内容结构")
  }
  
  if (content.keywords.length < 3) {
    issues.push("关键词不足")
    suggestions.push("添加更多相关关键词到 meta keywords")
  }
  
  if (content.content.split(/\s+/).length < 100) {
    issues.push("内容过短")
    suggestions.push("内容建议至少 300 字以获得更好的 AI 可见性")
  }
  
  if (!content.links || content.links.length < 2) {
    issues.push("缺少内部链接")
    suggestions.push("添加更多内部链接以帮助 SEO")
  }
  
  return {
    issues,
    suggestions,
    stats: {
      wordCount: content.content.split(/\s+/).length,
      headingCount: content.h1.length + content.h2.length,
      linkCount: content.links.length,
      imageCount: content.images.length,
    },
  }
}

export function generateOptimizedContent(content: FetchedContent) {
  const title = content.title || "页面标题"
  const description = content.description || ""
  const originalContent = content.content
  
  const wordCount = originalContent.split(/\s+/).length
  
  const optimizedTitle = title.length < 60 
    ? `${title} | 专业解决方案`
    : title
  
  let sections: string[] = []
  let changes: string[] = []
  
  sections.push(`# ${title}\n`)
  
  if (description) {
    sections.push(`${description}\n`)
    changes.push("保留并优化了 Meta 描述")
  }
  
  sections.push("---\n")
  
  const sentences = originalContent.split(/[.!?。！？]/).filter(s => s.trim().length > 10)
  
  if (sentences.length > 0) {
    sections.push("## 内容概览\n")
    sections.push(`${sentences.slice(0, 3).join(". ")}.\n\n`)
    changes.push("提取了原文核心内容作为概述")
  }
  
  if (content.h1.length > 0 || content.h2.length > 0) {
    sections.push("## 主题\n")
    const allHeadings = [...content.h1, ...content.h2].slice(0, 5)
    allHeadings.forEach((h, i) => {
      sections.push(`${i + 1}. ${h}\n`)
    })
    sections.push("\n")
    changes.push("保留了原有标题结构，增强可读性")
  } else {
    sections.push("## 核心要点\n")
    const keyPoints = originalContent.split("\n").filter(s => s.length > 20).slice(0, 5)
    keyPoints.forEach((point, i) => {
      sections.push(`${i + 1}. ${point.trim().substring(0, 100)}\n`)
    })
    sections.push("\n")
    changes.push("从原文中提取了关键点")
  }
  
  if (wordCount > 100) {
    sections.push("## 详细信息\n")
    const paragraphs = originalContent.split("\n\n").filter(p => p.trim().length > 30).slice(0, 4)
    paragraphs.forEach(para => {
      sections.push(`${para.trim()}\n\n`)
    })
    changes.push("保留了原文主要内容")
  }
  
  sections.push("---\n")
  
  sections.push("## 常见问题\n\n")
  
  const commonQuestions = [
    { q: `${title} 是什么?`, a: `${title} 是一个提供相关服务和解决方案的页面。` },
    { q: `主要特点有哪些?`, a: `本页面提供专业、高效的服务体验。` },
    { q: `如何开始使用?`, a: `您可以通过页面上的联系方式与我们沟通。` },
  ]
  
  commonQuestions.forEach(faq => {
    sections.push(`**Q: ${faq.q}**\n`)
    sections.push(`A: ${faq.a}\n\n`)
  })
  changes.push("添加了 FAQ 部分，增加长尾关键词覆盖")
  
  if (content.keywords.length > 0) {
    sections.push("---\n")
    sections.push(`**关键词**: ${content.keywords.slice(0, 8).join(", ")}\n`)
    changes.push("整理了关键词标签")
  }
  
  const optimizedContent = sections.join("\n")
  
  return {
    originalTitle: title,
    originalContent: originalContent.substring(0, 500) + (originalContent.length > 500 ? "..." : ""),
    optimizedTitle,
    optimizedContent,
    changes,
  }
}

export interface SchemaUsageGuide {
  step: string
  title: string
  description: string
  code?: string
}

export function getSchemaUsageGuides(): SchemaUsageGuide[] {
  return [
    {
      step: "1",
      title: "添加到 HTML",
      description: "将生成的 Schema JSON-LD 代码添加到网页的 <head> 标签中",
    },
    {
      step: "2",
      title: "WordPress",
      description: "使用 SEO 插件（如 Yoast SEO、Rank Math）添加结构化数据",
    },
    {
      step: "3",
      title: "Next.js/React",
      description: "使用 next/script 组件或在 _document.tsx 中添加",
    },
    {
      step: "4",
      title: "验证",
      description: "使用 Google Rich Results Test 验证 Schema 是否正确",
    },
  ]
}

export function generateLLMSFromContent(content: FetchedContent): string {
  const title = content.title || "页面"
  const description = content.description || ""
  const keywords = content.keywords
  const url = content.url
  
  let output = `# ${title}\n\n`
  output += `${description}\n\n`
  output += `---\n\n`
  
  output += `## 页面信息\n\n`
  output += `- URL: ${url}\n`
  output += `- 标题: ${title}\n`
  if (description) {
    output += `- 描述: ${description}\n`
  }
  if (keywords.length > 0) {
    output += `- 关键词: ${keywords.join(", ")}\n`
  }
  output += `\n`
  
  if (content.h1.length > 0 || content.h2.length > 0) {
    output += `## 内容结构\n\n`
    const headings = [...content.h1, ...content.h2].slice(0, 10)
    headings.forEach((h, i) => {
      output += `${i + 1}. ${h}\n`
    })
    output += `\n`
  }
  
  output += `---\n\n`
  
  output += `## 核心内容\n\n`
  const paragraphs = content.content.split("\n").filter(p => p.trim().length > 30).slice(0, 5)
  paragraphs.forEach(para => {
    output += `${para.trim().substring(0, 300)}\n\n`
  })
  
  output += `---\n\n`
  
  output += `## FAQ\n\n`
  const faqs = [
    { q: `${title} 是什么?`, a: description || `${title} 是一个专业页面。` },
    { q: `主要功能是什么?`, a: `本页提供关于 ${keywords[0] || '相关内容'} 的详细信息。` },
    { q: `如何获取更多信息?`, a: `请访问 ${url} 获取完整信息。` },
  ]
  faqs.forEach(faq => {
    output += `Q: ${faq.q}\n`
    output += `A: ${faq.a}\n\n`
  })
  
  return output
}

export function getLLMSUsageGuide(): { title: string; content: string }[] {
  return [
    {
      title: "创建文件",
      content: "在网站根目录创建 llms.txt 文件",
    },
    {
      title: "部署",
      content: "将文件上传到服务器或部署到 Vercel/Netlify",
    },
    {
      title: "更新 robots.txt",
      content: "在 robots.txt 中添加 Sitemap: https://yourdomain.com/llms.txt",
    },
    {
      title: "AI 爬虫访问",
      content: "AI 工具会自动发现并读取该文件",
    },
  ]
}

export function getSchemaTemplate(type: "article" | "organization" | "faq" | "website", data: Record<string, unknown>): string {
  const templates: Record<string, string> = {
    article: `<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Article",
  ...data,
}, null, 2)}
</script>`,
    
    organization: `<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Organization",
  ...data,
}, null, 2)}
</script>`,
    
    faq: `<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": data.mainEntity || [],
}, null, 2)}
</script>`,
    
    website: `<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  ...data,
}, null, 2)}
</script>`,
  }
  
  return templates[type] || templates.article
}
