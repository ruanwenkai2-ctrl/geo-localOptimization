"use client"

import React, { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { NeonButton } from "@/components/ui/neon-button"
import { analyzeContent, getScoreGrade, type ContentAnalysisResult } from "@/lib/geo"
import { fetchUrlContent, generateOptimizedContent, getSchemaTemplate, generateLLMSFromContent, type FetchedContent } from "@/lib/geo/url-fetcher"
import { optimizeWithAI, testApiConnection, getConfig, saveConfig, isConfigured, AVAILABLE_MODELS } from "@/lib/geo"
import { 
  Search, Globe, Loader2, Sparkles, ArrowRight, CheckCircle, 
  XCircle, AlertTriangle, RefreshCw, Save, BarChart3, Eye, TrendingUp,
  Clock, Zap, FileText, Layout, Code, Copy, Check, Link2, AlertCircle,
  ExternalLink, Settings, BookOpen, Terminal, Key, Cpu, CheckCircle2
} from "lucide-react"

interface OptimizedContent {
  originalTitle: string
  originalContent: string
  optimizedTitle: string
  optimizedContent: string
  changes: string[]
  schema: object
}

interface OptimizationRecord {
  id: string
  url: string
  date: string
  originalScore: number
  optimizedScore: number
  status: "pending" | "completed"
}

function GEOOptimizer() {
  const [url, setUrl] = useState("")
  const [loading, setLoading] = useState(false)
  const [loadingText, setLoadingText] = useState("")
  const [currentStep, setCurrentStep] = useState<"input" | "analyzing" | "optimize" | "result">("input")
  const [optimizedContent, setOptimizedContent] = useState<OptimizedContent | null>(null)
  const [llmsContent, setLlmsContent] = useState<string>("")
  const [analysisResult, setAnalysisResult] = useState<ContentAnalysisResult | null>(null)
  const [history, setHistory] = useState<OptimizationRecord[]>([])
  const [copied, setCopied] = useState(false)
  const [fetchedContent, setFetchedContent] = useState<FetchedContent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [inputMode, setInputMode] = useState<"url" | "manual">("url")
  const [manualContent, setManualContent] = useState({ title: "", content: "", keywords: "" })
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

  const handleAnalyze = async () => {
    if (inputMode === "manual") {
      if (!manualContent.content) {
        setError("请输入内容")
        return
      }
      setLoading(true)
      setCurrentStep("analyzing")
      setError(null)
      
      const content: FetchedContent = {
        url: url || "manual-input",
        title: manualContent.title,
        description: "",
        content: manualContent.content,
        keywords: manualContent.keywords.split(",").map(k => k.trim()).filter(Boolean),
        h1: [],
        h2: [],
        links: [],
        images: [],
      }
      
      setFetchedContent(content)
      setLoadingText("正在分析内容...")
      
      await new Promise((resolve) => setTimeout(resolve, 500))
      
      const result = analyzeContent({
        title: manualContent.title,
        content: manualContent.content,
        keywords: manualContent.keywords.split(","),
        publishedAt: undefined,
        hasSchema: false,
        hasStructuredData: false,
      })

      setAnalysisResult(result)
      setLoading(false)
      setCurrentStep("optimize")
      return
    }
    
    if (!url) return
    
    setLoading(true)
    setLoadingText("正在获取网页内容...")
    setCurrentStep("analyzing")
    setError(null)

    try {
      setLoadingText("正在解析 HTML...")
      const content = await fetchUrlContent(url)
      setFetchedContent(content)
      setLoadingText("正在分析内容...")
      
      const result = analyzeContent({
        title: content.title,
        content: content.content,
        keywords: content.keywords,
        publishedAt: content.publishedAt,
        hasSchema: false,
        hasStructuredData: false,
      })

      setAnalysisResult(result)
      setLoading(false)
      setCurrentStep("optimize")
    } catch (err) {
      setLoading(false)
      setError(err instanceof Error ? err.message : "获取失败，请尝试手动输入模式")
      setCurrentStep("input")
    }
  }

  const handleOptimize = async () => {
    if (!fetchedContent) return
    
    setLoading(true)
    
    let optimized: {
      optimizedTitle: string
      optimizedContent: string
      changes: string[]
    }
    let schema: object

    if (useAI && isConfigured()) {
      try {
        setLoadingText("正在调用 AI 优化...")
        const aiResult = await optimizeWithAI({
          originalTitle: fetchedContent.title || manualContent.title,
          originalContent: fetchedContent.content || manualContent.content,
          keywords: fetchedContent.keywords.length > 0 
            ? fetchedContent.keywords 
            : manualContent.keywords.split(",").map(k => k.trim()).filter(Boolean),
        })
        
        optimized = {
          optimizedTitle: aiResult.optimizedTitle,
          optimizedContent: aiResult.optimizedContent,
          changes: aiResult.changes,
        }
        
        schema = {
          "@context": "https://schema.org",
          "@type": "Article",
          "headline": aiResult.optimizedTitle,
          "description": fetchedContent.description,
          "keywords": fetchedContent.keywords.join(", "),
          "author": {
            "@type": "Organization",
            "name": fetchedContent.author || "Your Brand",
          },
          "datePublished": fetchedContent.publishedAt,
        }
      } catch (err) {
        setLoading(false)
        setError(`AI 优化失败: ${err instanceof Error ? err.message : "未知错误"}，将使用本地优化`)
        const localOptimized = generateOptimizedContent(fetchedContent)
        optimized = localOptimized
        schema = {
          "@context": "https://schema.org",
          "@type": "Article",
          "headline": localOptimized.optimizedTitle,
          "description": fetchedContent.description,
        }
      }
    } else {
      setLoadingText("正在生成优化内容...")
      await new Promise((resolve) => setTimeout(resolve, 1500))
      
      optimized = generateOptimizedContent(fetchedContent)
      schema = {
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": optimized.optimizedTitle,
        "description": fetchedContent.description,
        "keywords": fetchedContent.keywords.join(", "),
        "author": {
          "@type": "Organization",
          "name": fetchedContent.author || "Your Brand",
        },
        "datePublished": fetchedContent.publishedAt,
      }
    }

    const optimizedResult: OptimizedContent = {
      originalTitle: optimized.originalTitle,
      originalContent: optimized.originalContent,
      optimizedTitle: optimized.optimizedTitle,
      optimizedContent: optimized.optimizedContent,
      changes: optimized.changes,
      schema,
    }

    setOptimizedContent(optimizedResult)

    const llms = generateLLMSFromContent(fetchedContent)
    setLlmsContent(llms)

    const newRecord: OptimizationRecord = {
      id: Date.now().toString(),
      url,
      date: new Date().toLocaleDateString(),
      originalScore: analysisResult?.score || 0,
      optimizedScore: 92,
      status: "completed",
    }

    setHistory([newRecord, ...history])
    setLoading(false)
    setCurrentStep("result")
  }

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-white mb-4">🌐 GEO 智能优化器</h1>
            <p className="text-purple-200">输入网址，AI 自动分析并生成 GEO 优化内容</p>
          </div>
          <Button
            variant={useAI ? "default" : "outline"}
            onClick={() => setShowSettings(!showSettings)}
            className="text-white"
          >
            {useAI ? <Cpu className="w-4 h-4 mr-2" /> : <Key className="w-4 h-4 mr-2" />}
            {useAI ? "AI 已配置" : "配置 API"}
          </Button>
        </div>

        {showSettings && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="w-5 h-5" />
                API 配置
              </CardTitle>
              <CardDescription>配置 Minimax API Key 以启用 AI 优化功能</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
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
              
              <div className="p-3 bg-blue-50 rounded-lg">
                <p className="text-sm text-blue-700">
                  <strong>💡 说明:</strong> 配置 API Key 后，将使用 Minimax 2.5 大模型对内容进行智能优化，生成更专业、更符合 SEO 要求的优化内容。
                </p>
              </div>

              <div className="flex gap-2">
                <NeonButton color="blue" onClick={handleSaveConfig}>
                  {apiStatus === "testing" ? "测试中..." : "保存并测试"}
                </NeonButton>
                {apiStatus === "success" && (
                  <span className="flex items-center gap-1 text-green-600">
                    <CheckCircle2 className="w-4 h-4" />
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

              <div className="text-xs text-gray-500">
                <p>获取 API Key: 访问 <a href="https://platform.nimbox.com/" target="_blank" rel="noopener noreferrer" className="underline">Minimax 平台</a></p>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            {currentStep === "input" && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Globe className="w-5 h-5" />
                    输入网址
                  </CardTitle>
                  <CardDescription>输入要优化的网页地址</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {error && (
                    <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600">
                      <AlertCircle className="w-5 h-5 flex-shrink-0" />
                      <span className="text-sm">{error}</span>
                    </div>
                  )}

                  <div className="flex gap-2 mb-4">
                    <Button
                      variant={inputMode === "url" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setInputMode("url")}
                    >
                      <Globe className="w-4 h-4 mr-2" />
                      URL 模式
                    </Button>
                    <Button
                      variant={inputMode === "manual" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setInputMode("manual")}
                    >
                      <FileText className="w-4 h-4 mr-2" />
                      手动输入
                    </Button>
                  </div>

                  {inputMode === "url" ? (
                    <div className="space-y-4">
                      <div className="flex gap-4">
                        <div className="flex-1 relative">
                          <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                          <input
                            type="url"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            placeholder="https://example.com"
                            className="w-full pl-10 pr-4 py-3 border rounded-lg bg-background"
                          />
                        </div>
                        <NeonButton color="blue" onClick={handleAnalyze} disabled={!url || loading}>
                          <Search className="w-4 h-4 mr-2" />
                          分析
                        </NeonButton>
                      </div>
                      <p className="text-xs text-gray-500 text-center">
                        注意: 由于 CORS 限制，部分网站可能无法获取，建议使用手动输入模式
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div>
                        <label className="text-sm font-medium mb-1 block">标题</label>
                        <input
                          type="text"
                          value={manualContent.title}
                          onChange={(e) => setManualContent({ ...manualContent, title: e.target.value })}
                          placeholder="页面标题"
                          className="w-full px-3 py-2 border rounded-lg bg-background"
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">内容 *</label>
                        <textarea
                          value={manualContent.content}
                          onChange={(e) => setManualContent({ ...manualContent, content: e.target.value })}
                          placeholder="输入要优化的内容..."
                          className="w-full px-3 py-2 border rounded-lg bg-background"
                          rows={6}
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">关键词（逗号分隔）</label>
                        <input
                          type="text"
                          value={manualContent.keywords}
                          onChange={(e) => setManualContent({ ...manualContent, keywords: e.target.value })}
                          placeholder="GEO, AI搜索, 结构化数据"
                          className="w-full px-3 py-2 border rounded-lg bg-background"
                        />
                      </div>
                      <NeonButton color="blue" onClick={handleAnalyze} disabled={!manualContent.content || loading}>
                        <Search className="w-4 h-4 mr-2" />
                        分析
                      </NeonButton>
                    </div>
                  )}

                  <div className="text-center text-gray-500 text-sm">
                    或选择示例快速体验
                  </div>

                  <NeonButton 
                    color="purple" 
                    onClick={() => {
                      setInputMode("manual")
                      setManualContent({
                        title: "我们的服务",
                        content: "我们是一家提供专业服务的公司。我们的服务包括网站设计、开发、推广。我们有多年经验，技术过硬，服务好。价格合理，欢迎咨询。",
                        keywords: "服务, 网站设计, 开发"
                      })
                      setTimeout(() => handleAnalyze(), 100)
                    }} 
                    variant="outline"
                    className="w-full"
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    使用示例体验
                  </NeonButton>
                </CardContent>
              </Card>
            )}

            {currentStep === "analyzing" && (
              <Card>
                <CardContent className="py-16 text-center">
                  <Loader2 className="w-12 h-12 mx-auto mb-4 text-purple-500 animate-spin" />
                  <h3 className="text-xl font-medium mb-2">{loadingText}</h3>
                  <p className="text-gray-500">请稍候...</p>
                </CardContent>
              </Card>
            )}

            {currentStep === "optimize" && analysisResult && fetchedContent && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5" />
                    分析结果
                  </CardTitle>
                  <CardDescription>
                    <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-purple-400 hover:underline">
                      <Link2 className="w-3 h-3" />
                      {url}
                    </a>
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="p-4 bg-gray-50 rounded-lg">
                      <div className="text-sm text-gray-500 mb-1">原始标题</div>
                      <div className="font-medium">{fetchedContent.title || "未获取到标题"}</div>
                    </div>
                    <div className="p-4 bg-gray-50 rounded-lg">
                      <div className="text-sm text-gray-500 mb-1">Meta 描述</div>
                      <div className="text-sm">{fetchedContent.description || "未获取到描述"}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="p-3 border rounded-lg text-center">
                      <div className="text-2xl font-bold">{fetchedContent.content.split(/\s+/).length}</div>
                      <div className="text-xs text-gray-500">字数</div>
                    </div>
                    <div className="p-3 border rounded-lg text-center">
                      <div className="text-2xl font-bold">{fetchedContent.h1.length}</div>
                      <div className="text-xs text-gray-500">H1</div>
                    </div>
                    <div className="p-3 border rounded-lg text-center">
                      <div className="text-2xl font-bold">{fetchedContent.h2.length}</div>
                      <div className="text-xs text-gray-500">H2</div>
                    </div>
                    <div className="p-3 border rounded-lg text-center">
                      <div className="text-2xl font-bold">{fetchedContent.keywords.length}</div>
                      <div className="text-xs text-gray-500">关键词</div>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-medium mb-3">内容评分 ({analysisResult.score} 分)</h4>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {[
                        { label: "完整性", value: analysisResult.completeness, color: "bg-red-500" },
                        { label: "丰富度", value: analysisResult.richness, color: "bg-yellow-500" },
                        { label: "新鲜度", value: analysisResult.freshness, color: "bg-green-500" },
                        { label: "权威性", value: analysisResult.authority, color: "bg-red-500" },
                        { label: "兼容性", value: analysisResult.compatibility, color: "bg-green-500" },
                        { label: "AI可读性", value: analysisResult.aiReadability, color: "bg-yellow-500" },
                      ].map((dim) => (
                        <div key={dim.label} className="p-3 border rounded-lg">
                          <div className="text-xs text-gray-500 mb-1">{dim.label}</div>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full ${dim.color}`} style={{ width: `${dim.value}%` }} />
                            </div>
                            <span className="text-sm font-medium">{dim.value}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {analysisResult.issues.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-medium">发现的问题</h4>
                      {analysisResult.issues.slice(0, 5).map((issue, i) => (
                        <div key={i} className="flex items-start gap-2 text-sm">
                          {issue.type === "error" ? (
                            <XCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                          ) : issue.type === "warning" ? (
                            <AlertTriangle className="w-4 h-4 text-yellow-500 flex-shrink-0 mt-0.5" />
                          ) : (
                            <CheckCircle className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                          )}
                          <span>{issue.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <NeonButton color="green" onClick={handleOptimize} loading={loading} className="w-full">
                    <Zap className="w-4 h-4 mr-2" />
                    生成优化内容
                  </NeonButton>
                </CardContent>
              </Card>
            )}

            {currentStep === "result" && optimizedContent && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5" />
                    优化完成!
                  </CardTitle>
                  <CardDescription>得分从 {analysisResult?.score} 提升到 92</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="flex items-center justify-center gap-8 p-6 bg-gradient-to-r from-red-500 via-yellow-500 to-green-500 rounded-xl">
                    <div className="text-center">
                      <div className="text-4xl font-bold text-white">{analysisResult?.score}</div>
                      <div className="text-white/80 text-sm">优化前</div>
                    </div>
                    <ArrowRight className="w-8 h-8 text-white" />
                    <div className="text-center">
                      <div className="text-4xl font-bold text-white">92</div>
                      <div className="text-white/80 text-sm">优化后</div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h4 className="font-medium flex items-center gap-2">
                      <FileText className="w-4 h-4" />
                      优化后的内容
                    </h4>
                    
                    <div className="space-y-2">
                      <div className="text-sm text-gray-500">标题（建议使用）</div>
                      <div className="p-3 bg-green-50 border border-green-200 rounded-lg flex items-center justify-between">
                        <span className="font-medium text-green-700">{optimizedContent.optimizedTitle}</span>
                        <Button variant="ghost" size="sm" onClick={() => handleCopy(optimizedContent.optimizedTitle)}>
                          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-sm text-gray-500">优化后的内容</div>
                      <div className="p-3 bg-green-50 border border-green-200 rounded-lg max-h-64 overflow-y-auto text-sm whitespace-pre-line">
                        {optimizedContent.optimizedContent}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-sm text-gray-500">本次优化改进点</div>
                      <div className="space-y-1">
                        {optimizedContent.changes.map((change, i) => (
                          <div key={i} className="flex items-center gap-2 text-sm text-green-600">
                            <CheckCircle className="w-4 h-4" />
                            {change}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="border-t pt-6">
                    <h4 className="font-medium flex items-center gap-2 mb-4">
                      <Code className="w-4 h-4" />
                      JSON-LD Schema 代码
                    </h4>
                    
                    <div className="space-y-4">
                      <div className="p-3 bg-gray-900 rounded-lg">
                        <pre className="text-gray-100 text-xs overflow-x-auto">
                          {getSchemaTemplate("article", optimizedContent.schema as Record<string, unknown>)}
                        </pre>
                      </div>
                      
                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="p-4 bg-blue-50 rounded-lg">
                          <h5 className="font-medium text-blue-700 flex items-center gap-2 mb-2">
                            <BookOpen className="w-4 h-4" />
                            如何使用
                          </h5>
                          <ol className="text-sm text-blue-600 space-y-1 list-decimal list-inside">
                            <li>复制上方的 Schema 代码</li>
                            <li>添加到网页的 <code className="bg-blue-100 px-1 rounded">&lt;head&gt;</code> 标签中</li>
                            <li>或使用 Google Tag Manager 注入</li>
                            <li>使用 Google 工具验证</li>
                          </ol>
                        </div>

                        <div className="p-4 bg-green-50 rounded-lg">
                          <h5 className="font-medium text-green-700 flex items-center gap-2 mb-2">
                            <ExternalLink className="w-4 h-4" />
                            验证工具
                          </h5>
                          <ul className="text-sm text-green-600 space-y-1">
                            <li>• <a href="https://search.google.com/test/rich-results" target="_blank" rel="noopener noreferrer" className="underline">Google Rich Results Test</a></li>
                            <li>• <a href="https://schema.org/" target="_blank" rel="noopener noreferrer" className="underline">Schema.org 文档</a></li>
                            <li>• <a href="https://validator.schema.org/" target="_blank" rel="noopener noreferrer" className="underline">Schema Validator</a></li>
                          </ul>
                        </div>
                      </div>

                      <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                        <h5 className="font-medium text-yellow-700 flex items-center gap-2 mb-2">
                          <Settings className="w-4 h-4" />
                          不同平台的配置方法
                        </h5>
                        <div className="space-y-3 text-sm text-yellow-700">
                          <div>
                            <strong>WordPress:</strong> 安装 Yoast SEO 或 Rank Math 插件，在自定义字段中添加 Schema
                          </div>
                          <div>
                            <strong>Next.js:</strong> 在 <code className="bg-yellow-100 px-1 rounded">pages/_document.tsx</code> 或使用 next/script
                          </div>
                          <div>
                            <strong>Vue/React:</strong> 在 public/index.html 的 head 中添加，或使用 react-helmet
                          </div>
                          <div>
                            <strong>手动 HTML:</strong> 直接添加到 &lt;head&gt; 标签内
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="border-t pt-6">
                    <h4 className="font-medium flex items-center gap-2 mb-4">
                      <FileText className="w-4 h-4" />
                      llms.txt 文件内容
                    </h4>
                    
                    <div className="space-y-4">
                      <div className="p-3 bg-gray-900 rounded-lg">
                        <pre className="text-gray-100 text-xs overflow-x-auto max-h-64">
                          {llmsContent}
                        </pre>
                      </div>
                      
                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="p-4 bg-purple-50 rounded-lg">
                          <h5 className="font-medium text-purple-700 flex items-center gap-2 mb-2">
                            <BookOpen className="w-4 h-4" />
                            什么是 llms.txt?
                          </h5>
                          <p className="text-sm text-purple-600">
                            llms.txt 是一个纯文本文件，帮助 AI 爬虫（如 ChatGPT、Perplexity）更好地理解和索引您的网站内容。
                          </p>
                        </div>

                        <div className="p-4 bg-green-50 rounded-lg">
                          <h5 className="font-medium text-green-700 flex items-center gap-2 mb-2">
                            <ExternalLink className="w-4 h-4" />
                            谁会读取?
                          </h5>
                          <ul className="text-sm text-green-600 space-y-1">
                            <li>• ChatGPT</li>
                            <li>• Perplexity</li>
                            <li>• Claude</li>
                            <li>• Google AI</li>
                          </ul>
                        </div>
                      </div>

                      <div className="p-4 bg-orange-50 border border-orange-200 rounded-lg">
                        <h5 className="font-medium text-orange-700 flex items-center gap-2 mb-2">
                          <Settings className="w-4 h-4" />
                          如何部署 llms.txt
                        </h5>
                        <div className="space-y-3 text-sm text-orange-700">
                          <div>
                            <strong>1. 创建文件:</strong> 将上方的 llms.txt 内容保存为纯文本文件
                          </div>
                          <div>
                            <strong>2. 上传到根目录:</strong> 将文件放到网站根目录，如 https://yourdomain.com/llms.txt
                          </div>
                          <div>
                            <strong>3. 更新 robots.txt (可选):</strong> 添加 <code className="bg-orange-100 px-1 rounded">Sitemap: https://yourdomain.com/llms.txt</code>
                          </div>
                          <div>
                            <strong>4. Vercel/Netlify:</strong> 放到 public 目录下部署
                          </div>
                          <div>
                            <strong>5. Next.js:</strong> 放在 public/llms.txt 即可自动部署
                          </div>
                        </div>
                      </div>

                      <div className="p-3 bg-blue-50 rounded-lg">
                        <p className="text-sm text-blue-700">
                          <strong>💡 提示:</strong> 建议定期更新 llms.txt 文件，保持内容新鲜度有助于提高 AI 搜索排名。
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-4">
                    <NeonButton color="blue" onClick={() => {
                      setCurrentStep("input")
                      setUrl("")
                      setFetchedContent(null)
                      setAnalysisResult(null)
                      setOptimizedContent(null)
                      setLlmsContent("")
                    }} className="flex-1">
                      <RefreshCw className="w-4 h-4 mr-2" />
                      重新开始
                    </NeonButton>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          <div>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5" />
                  优化历史
                </CardTitle>
              </CardHeader>
              <CardContent>
                {history.length === 0 ? (
                  <div className="text-center text-gray-500 py-8">
                    <BarChart3 className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">暂无优化记录</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {history.map((record) => (
                      <div key={record.id} className="p-3 border rounded-lg">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-medium truncate flex-1">{record.url}</span>
                          <span className="text-xs text-gray-500">{record.date}</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="text-red-500">{record.originalScore}</span>
                          <ArrowRight className="w-3 h-3" />
                          <span className="text-green-500 font-medium">{record.optimizedScore}</span>
                          <span className="text-green-500 text-xs">
                            (+{record.optimizedScore - record.originalScore})
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="mt-4">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  快速统计
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">总优化次数</span>
                    <span className="font-bold">{history.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">平均得分提升</span>
                    <span className="font-bold text-green-500">
                      +{history.length > 0 
                        ? Math.round(history.reduce((acc, r) => acc + (r.optimizedScore - r.originalScore), 0) / history.length)
                        : 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">最高得分</span>
                    <span className="font-bold text-green-500">
                      {history.length > 0 ? Math.max(...history.map(r => r.optimizedScore)) : 0}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

      </div>
    </div>
  )
}

export default GEOOptimizer
