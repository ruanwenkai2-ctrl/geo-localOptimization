"use client"

import React, { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { NeonButton } from "@/components/ui/neon-button"
import { fetchUrlContent, type FetchedContent } from "@/lib/geo/url-fetcher"
import { optimizeWithAI, testApiConnection, getConfig, saveConfig, isConfigured, AVAILABLE_MODELS } from "@/lib/geo"
import { 
  Link2, Loader2, Copy, Check, Settings, Sparkles, 
  FileText, Wand2, Clipboard, CheckCircle, XCircle,
  Cpu, Key, AlertCircle, Download, Share2, RefreshCw
} from "lucide-react"

interface GeneratedArticle {
  id: number
  title: string
  content: string
  summary: string
  keywords: string[]
  style: string
  angle: string
}

const ARTICLE_STYLES = [
  { id: "professional", label: "专业分析型", angle: "从行业专家角度，提供深度分析和见解" },
  { id: "news", label: "新闻资讯型", angle: "从新闻报道角度，客观陈述事实和动态" },
  { id: "guide", label: "指南教程型", angle: "从实用角度，提供步骤和操作指南" },
  { id: "review", label: "评测对比型", angle: "从消费者角度，进行产品评测和对比" },
  { id: "story", label: "故事案例型", angle: "从用户体验角度，讲述真实故事和案例" },
  { id: "qa", label: "问答解疑型", angle: "从用户痛点角度，解决常见问题" },
]

function GEOWriter() {
  const [url, setUrl] = useState("")
  const [articleCount, setArticleCount] = useState(3)
  const [loading, setLoading] = useState(false)
  const [loadingText, setLoadingText] = useState("")
  const [step, setStep] = useState<"input" | "fetching" | "generating" | "result">("input")
  const [generatedArticles, setGeneratedArticles] = useState<GeneratedArticle[]>([])
  const [activeTab, setActiveTab] = useState(0)
  const [fetchedContent, setFetchedContent] = useState<FetchedContent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [apiKey, setApiKey] = useState("")
  const [selectedModel, setSelectedModel] = useState("")
  const [useAI, setUseAI] = useState(false)
  const [apiStatus, setApiStatus] = useState<"idle" | "testing" | "success" | "error">("idle")

  useEffect(() => {
    const config = getConfig()
    setApiKey(config.nimimaxApiKey || "")
    setSelectedModel(config.defaultModel || "abab6.5s-chat")
    if (config.nimimaxApiKey) {
      setUseAI(true)
    }
  }, [])

  const handleSaveConfig = async () => {
    saveConfig({ nimimaxApiKey: apiKey, defaultModel: selectedModel })
    setApiStatus("testing")
    const result = await testApiConnection()
    setApiStatus(result.success ? "success" : "error")
    if (result.success) {
      setUseAI(true)
      setTimeout(() => setShowSettings(false), 1000)
    } else {
      setError(result.message)
    }
  }

  const generateWithAI = async (content: FetchedContent, styleInfo: { id: string, label: string, angle: string }, index: number): Promise<GeneratedArticle> => {
    const anglePrompt = `
请以"${styleInfo.angle}"的角度来重新组织和优化内容。
风格要求：${styleInfo.label}
`
    
    const aiResult = await optimizeWithAI({
      originalTitle: content.title,
      originalContent: content.content.substring(0, 6000) + anglePrompt,
      keywords: content.keywords,
    })

    return {
      id: index,
      title: aiResult.optimizedTitle,
      content: aiResult.optimizedContent,
      summary: content.description || content.content.substring(0, 200) + "...",
      keywords: content.keywords,
      style: styleInfo.label,
      angle: styleInfo.angle,
    }
  }

  const generateLocalArticle = (content: FetchedContent, styleInfo: { id: string, label: string, angle: string }, index: number): GeneratedArticle => {
    const title = content.title || "未命名文章"
    const sentences = content.content.split(/[.!?。！？]/).filter(s => s.trim().length > 10)
    const summary = sentences.slice(0, 3).join(". ") + "."

    const stylePrefix: Record<string, string> = {
      professional: "【深度分析】",
      news: "【今日资讯】",
      guide: "【实用指南】",
      review: "【全面评测】",
      story: "【真实案例】",
      qa: "【答疑解惑】",
    }

    let contentSections = `# ${stylePrefix[styleInfo.id] || ""}${title}\n\n`
    
    if (content.description) {
      contentSections += `${content.description}\n\n`
    }
    
    contentSections += "---\n\n"
    
    switch (styleInfo.id) {
      case "guide":
        contentSections += "## 操作步骤\n\n"
        const steps = content.h2.length > 0 ? content.h2 : sentences.slice(0, 5)
        steps.forEach((step, i) => {
          contentSections += `${i + 1}. ${typeof step === 'string' ? step : step}\n`
        })
        contentSections += "\n"
        break
      case "review":
        contentSections += "## 产品评测\n\n"
        contentSections += `### 优点\n`
        contentSections += `- ${sentences[0] || "内容丰富"}\n`
        contentSections += `- ${sentences[1] || "结构清晰"}\n\n`
        contentSections += `### 缺点\n`
        contentSections += `- 需要进一步完善\n\n`
        break
      case "story":
        contentSections += "## 案例背景\n"
        contentSections += summary + "\n\n"
        contentSections += "## 用户体验\n"
        contentSections += sentences.slice(0, 3).join("\n\n") + "\n\n"
        break
      case "qa":
        contentSections += "## 常见问题\n\n"
        const qas = [
          { q: `${title} 是什么?`, a: summary },
          { q: `主要特点?`, a: sentences[0] || "提供专业服务" },
          { q: `如何使用?`, a: "请参考下方详细说明" },
        ]
        qas.forEach(qa => {
          contentSections += `**Q: ${qa.q}**\nA: ${qa.a}\n\n`
        })
        break
      default:
        if (content.h1.length > 0 || content.h2.length > 0) {
          contentSections += "## 核心内容\n"
          const headings = [...content.h1, ...content.h2].slice(0, 5)
          headings.forEach((h, i) => {
            contentSections += `${i + 1}. ${h}\n`
          })
          contentSections += "\n"
        }
        contentSections += "## 内容概览\n"
        contentSections += summary + "\n\n"
    }
    
    contentSections += "---\n\n"
    contentSections += "## 总结\n"
    contentSections += "以上就是关于" + title + "的详细介绍。如需了解更多，请持续关注。\n\n"
    
    if (content.keywords.length > 0) {
      contentSections += `---\n**关键词**: ${content.keywords.slice(0, 8).join(", ")}\n`
      contentSections += `\n*本文以${styleInfo.label}风格呈现*\n`
    }

    return {
      id: index,
      title: `${stylePrefix[styleInfo.id] || ""}${title}`,
      content: contentSections,
      summary,
      keywords: content.keywords,
      style: styleInfo.label,
      angle: styleInfo.angle,
    }
  }

  const handleGenerate = async () => {
    if (!url) return

    setLoading(true)
    setLoadingText("正在获取网页内容...")
    setStep("fetching")
    setError(null)
    setGeneratedArticles([])
    setActiveTab(0)

    try {
      const content = await fetchUrlContent(url)
      setFetchedContent(content)
      setLoadingText("正在生成文章...")

      const selectedStyles = ARTICLE_STYLES.slice(0, Math.min(articleCount, ARTICLE_STYLES.length))
      
      const finalStyles = [...selectedStyles]
      while (finalStyles.length < articleCount) {
        const baseStyle = ARTICLE_STYLES[finalStyles.length % ARTICLE_STYLES.length]
        finalStyles.push({
          ...baseStyle,
          id: `${baseStyle.id}_${finalStyles.length}`,
          label: `${baseStyle.label} (${Math.floor(finalStyles.length / ARTICLE_STYLES.length) + 1})`,
        })
      }

      setStep("generating")

      const articles: GeneratedArticle[] = []

      for (let i = 0; i < finalStyles.length; i++) {
        setLoadingText(`正在生成第 ${i + 1}/${finalStyles.length} 篇...`)
        
        let article: GeneratedArticle

        if (useAI && isConfigured()) {
          article = await generateWithAI(content, finalStyles[i], i)
        } else {
          article = generateLocalArticle(content, finalStyles[i], i)
        }

        articles.push(article)
      }

      setGeneratedArticles(articles)
      setStep("result")
      setLoading(false)
    } catch (err) {
      setLoading(false)
      setError(err instanceof Error ? err.message : "处理失败，请检查 URL 或稍后重试")
      setStep("input")
    }
  }

  const handleCopy = (article: GeneratedArticle) => {
    const fullContent = `# ${article.title}\n\n${article.content}`
    navigator.clipboard.writeText(fullContent)
    setCopiedIndex(article.id)
    setTimeout(() => setCopiedIndex(null), 2000)
  }

  const handleCopyTab = (index: number) => {
    if (generatedArticles[index]) {
      handleCopy(generatedArticles[index])
    }
  }

  const handleNew = () => {
    setUrl("")
    setGeneratedArticles([])
    setFetchedContent(null)
    setStep("input")
    setError(null)
    setActiveTab(0)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h1 className="text-3xl font-bold text-gray-900">✍️ GEO 文章生成器</h1>
              <span className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-sm">
                AI 驱动
              </span>
            </div>
            <p className="text-gray-600">输入网址，AI 智能生成多篇不同风格的 GEO 优化文章，一键复制发布</p>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant={useAI ? "default" : "outline"}
              onClick={() => setShowSettings(!showSettings)}
              className={useAI ? "bg-green-600 hover:bg-green-700" : ""}
            >
              {useAI ? <Cpu className="w-4 h-4 mr-2" /> : <Key className="w-4 h-4 mr-2" />}
              {useAI ? "API 已配置" : "配置 API"}
            </Button>
          </div>
        </div>

        {/* API Settings */}
        {showSettings && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="w-5 h-5" />
                API 配置
              </CardTitle>
              <CardDescription>配置 Minimax API Key 以启用 AI 生成功能</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium mb-1 block">Minimax API Key</label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="输入您的 API Key"
                      className="w-full px-3 py-2 border rounded-lg bg-background"
                    />
                  </div>

                  <div>
                    <label className="text-sm font-medium mb-1 block">选择模型</label>
                    <select
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg bg-background"
                    >
                      {AVAILABLE_MODELS.map((model) => (
                        <option key={model.value} value={model.value}>
                          {model.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="p-4 bg-blue-50 rounded-lg">
                    <p className="text-sm text-blue-700">
                      <strong>💡 说明:</strong> 配置 API Key 后，将使用 Minimax 大模型生成更专业的 GEO 优化文章。未配置时使用本地生成。
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <NeonButton color="blue" onClick={handleSaveConfig}>
                      {apiStatus === "testing" ? "测试中..." : "保存并测试"}
                    </NeonButton>
                    {apiStatus === "success" && (
                      <span className="flex items-center gap-1 text-green-600">
                        <CheckCircle className="w-4 h-4" />
                        连接成功
                      </span>
                    )}
                    {apiStatus === "error" && (
                      <span className="flex items-center gap-1 text-red-600">
                        <XCircle className="w-4 h-4" />
                        连接失败
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Error Message */}
        {error && (
          <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 rounded-lg text-red-600">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Main Content */}
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left Column - Input */}
          <div className="lg:col-span-1">
            {step === "input" && (
              <Card className="sticky top-8">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Link2 className="w-5 h-5" />
                    输入设置
                  </CardTitle>
                  <CardDescription>输入要生成文章的源网址</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-4">
                    <div>
                      <label className="text-sm font-medium mb-1 block">源网址</label>
                      <div className="relative">
                        <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                        <input
                          type="url"
                          value={url}
                          onChange={(e) => setUrl(e.target.value)}
                          placeholder="https://example.com/article"
                          className="w-full pl-10 pr-4 py-3 border rounded-lg bg-background"
                          onKeyDown={(e) => e.key === "Enter" && handleGenerate()}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-sm font-medium mb-1 block">生成文章数量</label>
                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={articleCount}
                          onChange={(e) => setArticleCount(Math.max(1, Math.min(6, parseInt(e.target.value) || 1)))}
                          className="w-20 px-3 py-2 border rounded-lg bg-background text-center"
                        />
                        <span className="text-sm text-gray-500">篇 (1-6篇)</span>
                      </div>
                      <p className="text-xs text-gray-400 mt-1">
                        不同文章将使用不同风格：专业分析、新闻资讯、指南教程、评测对比、故事案例、问答解疑
                      </p>
                    </div>

                    <NeonButton 
                      color="blue" 
                      onClick={handleGenerate} 
                      disabled={!url || loading}
                      className="w-full"
                    >
                      <Wand2 className="w-4 h-4 mr-2" />
                      生成 {articleCount} 篇文章
                    </NeonButton>
                  </div>

                  <div className="text-center text-gray-500 text-sm">
                    或选择示例体验
                  </div>

                  <NeonButton 
                    color="purple" 
                    onClick={() => {
                      setUrl("https://example.com/geo-service")
                      setTimeout(() => handleGenerate(), 100)
                    }} 
                    className="w-full"
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    使用示例体验
                  </NeonButton>
                </CardContent>
              </Card>
            )}

            {/* Loading State */}
            {(step === "fetching" || step === "generating") && (
              <Card>
                <CardContent className="py-16 text-center">
                  <Loader2 className="w-16 h-16 mx-auto mb-4 text-purple-500 animate-spin" />
                  <h3 className="text-xl font-medium mb-2">{loadingText}</h3>
                  <p className="text-gray-500">AI 正在努力工作中...</p>
                </CardContent>
              </Card>
            )}

            {/* Result Sidebar */}
            {step === "result" && generatedArticles.length > 0 && (
              <div className="space-y-4">
                <Card className="sticky top-8">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5" />
                      生成完成
                    </CardTitle>
                    <CardDescription>
                      <a href={url} target="_blank" rel="noopener noreferrer" className="text-purple-600 hover:underline flex items-center gap-1">
                        <Link2 className="w-3 h-3" />
                        查看原文
                      </a>
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 border rounded-lg text-center">
                        <div className="text-xl font-bold">{generatedArticles.length}</div>
                        <div className="text-xs text-gray-500">文章数量</div>
                      </div>
                      <div className="p-3 border rounded-lg text-center">
                        <div className="text-xl font-bold text-green-600">{useAI ? "AI" : "本地"}</div>
                        <div className="text-xs text-gray-500">生成方式</div>
                      </div>
                    </div>

                    <NeonButton 
                      color={copiedIndex !== null ? "green" : "blue"} 
                      onClick={() => handleCopyTab(activeTab)}
                      className="w-full"
                    >
                      {copiedIndex === activeTab ? (
                        <>
                          <Check className="w-4 h-4 mr-2" />
                          已复制到剪贴板
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 mr-2" />
                          一键复制当前文章
                        </>
                      )}
                    </NeonButton>

                    <Button 
                      variant="outline" 
                      onClick={handleNew} 
                      className="w-full"
                    >
                      <RefreshCw className="w-4 h-4 mr-2" />
                      生成新文章
                    </Button>
                  </CardContent>
                </Card>

                {/* Publishing Guide */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Share2 className="w-4 h-4" />
                      发布指南
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="p-3 bg-blue-50 rounded-lg">
                      <h5 className="font-medium text-blue-700 mb-1 text-sm">📝 推荐平台</h5>
                      <p className="text-xs text-blue-600">微信公众号 / 知乎 / 百家号 / WordPress</p>
                    </div>
                    <div className="p-3 bg-green-50 rounded-lg">
                      <h5 className="font-medium text-green-700 mb-1 text-sm">🎯 优化要点</h5>
                      <p className="text-xs text-green-600">标题含关键词 + 结构清晰 + 添加FAQ</p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>

          {/* Right Column - Content Display */}
          <div className="lg:col-span-2">
            {step === "input" && (
              <Card>
                <CardContent className="py-16 text-center">
                  <FileText className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                  <h3 className="text-xl font-medium text-gray-600 mb-2">等待输入网址</h3>
                  <p className="text-gray-400">输入要生成文章的源网址，设置文章数量，AI 将自动生成多篇不同风格的文章</p>
                </CardContent>
              </Card>
            )}

            {(step === "fetching" || step === "generating") && (
              <Card>
                <CardContent className="py-16 text-center">
                  <Loader2 className="w-16 h-16 mx-auto mb-4 text-purple-500 animate-spin" />
                  <h3 className="text-xl font-medium mb-2">{loadingText}</h3>
                  <p className="text-gray-500">AI 正在努力工作中...</p>
                </CardContent>
              </Card>
            )}

            {step === "result" && generatedArticles.length > 0 && (
              <div className="space-y-4">
                {/* Tabs */}
                <div className="flex flex-wrap gap-2">
                  {generatedArticles.map((article, index) => (
                    <button
                      key={article.id}
                      onClick={() => setActiveTab(index)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        activeTab === index
                          ? "bg-purple-600 text-white"
                          : "bg-white text-gray-600 hover:bg-gray-100 border"
                      }`}
                    >
                      {article.style}
                    </button>
                  ))}
                </div>

                {/* Article Content */}
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">
                        {generatedArticles[activeTab]?.title}
                      </CardTitle>
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-2 py-1 bg-purple-100 text-purple-700 rounded">
                          {generatedArticles[activeTab]?.style}
                        </span>
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => handleCopy(generatedArticles[activeTab])}
                        >
                          {copiedIndex === generatedArticles[activeTab]?.id ? (
                            <Check className="w-4 h-4 text-green-600" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="p-4 bg-gray-900 rounded-lg max-h-[500px] overflow-y-auto">
                      <pre className="text-gray-100 text-sm whitespace-pre-wrap font-mono leading-relaxed">
                        {generatedArticles[activeTab]?.content}
                      </pre>
                    </div>
                  </CardContent>
                </Card>

                {/* All Articles Quick Copy */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">全部文章一键复制</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {generatedArticles.map((article, index) => (
                        <div key={article.id} className="flex items-center justify-between p-3 border rounded-lg">
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">{article.style}</div>
                            <div className="text-xs text-gray-500 truncate">{article.title}</div>
                          </div>
                          <Button 
                            variant="ghost" 
                            size="sm"
                            onClick={() => handleCopy(article)}
                          >
                            {copiedIndex === article.id ? (
                              <Check className="w-4 h-4 text-green-600" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}

export default GEOWriter
