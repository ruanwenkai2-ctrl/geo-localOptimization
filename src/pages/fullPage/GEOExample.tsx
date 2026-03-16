"use client"

import React, { useState, useEffect } from "react"
import { SchemaGenerator } from "@/components/geo/SchemaGenerator"
import { ContentAnalyzer } from "@/components/geo/ContentAnalyzer"
import { LLMSGenerator } from "@/components/geo/LLMSGenerator"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { NeonButton } from "@/components/ui/neon-button"
import { Badge } from "lucide-react"
import { generateArticleSchema, generateFAQSchema, generateOrganizationSchema, generateWebSiteSchema, analyzeContent } from "@/lib/geo"
import { generateSimpleLLMS } from "@/lib/geo"
import { ChevronRight, BookOpen, FileText, Search, Sparkles } from "lucide-react"

type Step = "intro" | "content" | "schema" | "llms" | "analyze" | "result"

function GEOExample() {
  const [currentStep, setCurrentStep] = useState<Step>("intro")
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set())

  const sampleContent = {
    title: "什么是 GEO? 生成式搜索引擎优化完全指南",
    content: `GEO (Generative Engine Optimization) 是优化内容在 AI 搜索引擎中被引用和展示的实践。随着 ChatGPT、Google AI Overviews、Perplexity 等 AI 平台的兴起，传统的 SEO 策略正在发生根本性变化。

GEO 的核心目标是将内容植入 AI 生成的答案中，而不是仅仅争取传统搜索排名。

## 为什么 GEO 很重要?

首先，AI 搜索引擎正在取代传统搜索。研究显示，超过 50% 的 Google 搜索现在会显示 AI Overviews。其次，用户更信任 AI 生成的答案，这使得品牌在 AI 中的可见性直接影响用户决策。

## GEO 的关键策略

1. 结构化内容: 使用清晰的标题、列表、步骤
2. 添加定义: 解释概念，帮助 AI 理解
3. 提供优缺点: 全面展示信息
4. 引用权威来源: 增加内容可信度
5. 使用 Schema: 添加结构化数据

## 常见问题

Q: GEO 替代传统 SEO 吗?
A: 不是替代关系，而是补充。两者应该同时进行。

Q: 如何开始做 GEO?
A: 首先优化现有内容，添加 Schema 结构化数据，创建 llms.txt 文件。

Q: GEO 效果如何衡量?
A: 可以通过追踪 AI 搜索结果中的品牌提及、引用次数等指标。`,
    keywords: "GEO, 生成式搜索引擎优化, AI搜索, SEO, ChatGPT, Perplexity",
    publishedAt: "2026-03-11",
    faqs: [
      {
        question: "GEO 是什么?",
        answer: "GEO (Generative Engine Optimization) 是优化内容在 AI 搜索引擎中被引用和展示的实践。",
      },
      {
        question: "为什么 GEO 很重要?",
        answer: "AI 搜索引擎正在取代传统搜索，超过 50% 的 Google 搜索现在会显示 AI Overviews。",
      },
      {
        question: "如何开始做 GEO?",
        answer: "首先优化现有内容，添加 Schema 结构化数据，创建 llms.txt 文件。",
      },
    ],
  }

  const completeStep = (step: string) => {
    setCompletedSteps((prev) => new Set([...prev, step]))
  }

  const goToStep = (step: Step) => {
    setCurrentStep(step)
  }

  const allSteps: { id: Step; label: string; icon: React.ReactNode }[] = [
    { id: "intro", label: "介绍", icon: <BookOpen className="w-4 h-4" /> },
    { id: "content", label: "创建内容", icon: <FileText className="w-4 h-4" /> },
    { id: "schema", label: "生成 Schema", icon: <Sparkles className="w-4 h-4" /> },
    { id: "llms", label: "生成 llms.txt", icon: <FileText className="w-4 h-4" /> },
    { id: "analyze", label: "内容分析", icon: <Search className="w-4 h-4" /> },
    { id: "result", label: "结果", icon: <Sparkles className="w-4 h-4" /> },
  ]

  const [generatedSchema, setGeneratedSchema] = useState("")
  const [generatedLLMS, setGeneratedLLMS] = useState("")
  const [analysisResult, setAnalysisResult] = useState<any>(null)

  useEffect(() => {
    if (currentStep === "schema" || currentStep === "result") {
      const articleSchema = generateArticleSchema({
        title: sampleContent.title,
        description: "GEO 完全指南：学习生成式搜索引擎优化策略",
        url: "https://example.com/geo-guide",
        publishedAt: sampleContent.publishedAt,
        keywords: sampleContent.keywords.split(",").map((k) => k.trim()),
      })

      const orgSchema = generateOrganizationSchema({
        name: "Example Company",
        url: "https://example.com",
        description: "领先的数字营销公司",
      })

      const faqSchema = generateFAQSchema(sampleContent.faqs)

      const allSchemas = [articleSchema, orgSchema, faqSchema]
      setGeneratedSchema(JSON.stringify(allSchemas, null, 2))
      completeStep("schema")
    }

    if (currentStep === "llms" || currentStep === "result") {
      const llms = generateSimpleLLMS(
        "Example Company",
        "领先的数字营销公司，专注于 SEO、GEO 和内容营销",
        [
          { name: "SEO 服务", description: "传统搜索引擎优化" },
          { name: "GEO 服务", description: "AI 搜索引擎优化" },
          { name: "内容营销", description: "高质量内容创作" },
        ],
        sampleContent.faqs
      )
      setGeneratedLLMS(llms)
      completeStep("llms")
    }

    if (currentStep === "analyze" || currentStep === "result") {
      const result = analyzeContent({
        title: sampleContent.title,
        content: sampleContent.content,
        keywords: sampleContent.keywords.split(","),
        publishedAt: sampleContent.publishedAt,
        hasSchema: true,
        hasStructuredData: true,
      })
      setAnalysisResult(result)
      completeStep("analyze")
    }
  }, [currentStep])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        
        <div className="text-center">
          <Badge className="mb-4 bg-purple-500">完整示例</Badge>
          <h1 className="text-4xl font-bold text-white mb-4">GEO 工作流完整示例</h1>
          <p className="text-purple-200 max-w-2xl mx-auto">
            跟着这个示例一步步完成整个 GEO 优化流程
          </p>
        </div>

        <div className="flex justify-center">
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            {allSteps.map((step, index) => (
              <React.Fragment key={step.id}>
                <button
                  onClick={() => goToStep(step.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full whitespace-nowrap transition-all ${
                    currentStep === step.id
                      ? "bg-purple-500 text-white"
                      : completedSteps.has(step.id)
                      ? "bg-green-500/20 text-green-300"
                      : "bg-white/10 text-white/60 hover:bg-white/20"
                  }`}
                >
                  {step.icon}
                  <span className="text-sm font-medium">{step.label}</span>
                </button>
                {index < allSteps.length - 1 && (
                  <ChevronRight className="w-4 h-4 text-white/30 flex-shrink-0" />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        {currentStep === "intro" && (
          <Card className="max-w-3xl mx-auto">
            <CardHeader>
              <CardTitle>📚 GEO 工作流介绍</CardTitle>
              <CardDescription>本示例将展示如何优化一篇文章使其在 AI 搜索引擎中获得更好表现</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="p-4 bg-blue-50 rounded-lg">
                <h4 className="font-medium text-blue-700 mb-2">示例内容</h4>
                <p className="text-sm text-blue-600">标题: {sampleContent.title}</p>
              </div>

              <div className="grid md:grid-cols-4 gap-4">
                {[
                  { step: "1", title: "创建内容", desc: "撰写结构化内容" },
                  { step: "2", title: "Schema", desc: "生成结构化数据" },
                  { step: "3", title: "llms.txt", desc: "生成 AI 友好的描述" },
                  { step: "4", title: "分析", desc: "评估优化效果" },
                ].map((item) => (
                  <div key={item.step} className="text-center p-4 bg-gray-50 rounded-lg">
                    <div className="w-8 h-8 bg-purple-500 text-white rounded-full flex items-center justify-center mx-auto mb-2 font-bold">
                      {item.step}
                    </div>
                    <div className="font-medium">{item.title}</div>
                    <div className="text-xs text-gray-500">{item.desc}</div>
                  </div>
                ))}
              </div>

              <NeonButton color="purple" onClick={() => goToStep("content")} className="w-full">
                开始示例
              </NeonButton>
            </CardContent>
          </Card>
        )}

        {currentStep === "content" && (
          <Card className="max-w-3xl mx-auto">
            <CardHeader>
              <CardTitle>📝 示例内容</CardTitle>
              <CardDescription>这是一篇关于 GEO 的文章，我们将对它进行优化</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-sm font-medium mb-1 block">标题</label>
                <div className="p-3 bg-gray-50 rounded-lg">{sampleContent.title}</div>
              </div>

              <div>
                <label className="text-sm font-medium mb-1 block">内容</label>
                <div className="p-3 bg-gray-50 rounded-lg max-h-64 overflow-y-auto text-sm whitespace-pre-line">
                  {sampleContent.content}
                </div>
              </div>

              <div>
                <label className="text-sm font-medium mb-1 block">关键词</label>
                <div className="p-3 bg-gray-50 rounded-lg text-sm">
                  {sampleContent.keywords}
                </div>
              </div>

              <div className="flex gap-4">
                <NeonButton color="blue" onClick={() => goToStep("intro")} className="flex-1">
                  上一步
                </NeonButton>
                <NeonButton color="purple" onClick={() => goToStep("schema")} className="flex-1">
                  下一步: 生成 Schema
                </NeonButton>
              </div>
            </CardContent>
          </Card>
        )}

        {currentStep === "schema" && (
          <Card className="max-w-3xl mx-auto">
            <CardHeader>
              <CardTitle>⚡ JSON-LD Schema 生成</CardTitle>
              <CardDescription>为内容生成结构化数据，帮助 AI 理解页面内容</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
                <p className="text-sm text-green-700">
                  ✅ 已自动生成 Article、Organization、FAQ 三个 Schema
                </p>
              </div>

              <div>
                <label className="text-sm font-medium mb-1 block">生成的 Schema</label>
                <pre className="p-4 bg-gray-900 text-gray-100 rounded-lg overflow-x-auto text-sm max-h-96">
                  {generatedSchema}
                </pre>
              </div>

              <div className="bg-blue-50 p-4 rounded-lg">
                <h4 className="font-medium text-blue-700 mb-2">💡 提示</h4>
                <p className="text-sm text-blue-600">
                  将上述 JSON-LD 代码添加到页面的 &lt;head&gt; 标签中，或使用 Google Tag Manager 注入。
                </p>
              </div>

              <div className="flex gap-4">
                <NeonButton color="blue" onClick={() => goToStep("content")} className="flex-1">
                  上一步
                </NeonButton>
                <NeonButton color="purple" onClick={() => goToStep("llms")} className="flex-1">
                  下一步: 生成 llms.txt
                </NeonButton>
              </div>
            </CardContent>
          </Card>
        )}

        {currentStep === "llms" && (
          <Card className="max-w-3xl mx-auto">
            <CardHeader>
              <CardTitle>📄 llms.txt 生成</CardTitle>
              <CardDescription>生成 AI 可读的网站描述文件</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
                <p className="text-sm text-green-700">
                  ✅ 已自动生成 llms.txt 内容
                </p>
              </div>

              <div>
                <label className="text-sm font-medium mb-1 block">生成的 llms.txt</label>
                <pre className="p-4 bg-gray-900 text-gray-100 rounded-lg overflow-x-auto text-sm max-h-96">
                  {generatedLLMS}
                </pre>
              </div>

              <div className="bg-blue-50 p-4 rounded-lg">
                <h4 className="font-medium text-blue-700 mb-2">💡 提示</h4>
                <p className="text-sm text-blue-600">
                  将内容保存为 llms.txt 文件并放到网站根目录。AI 爬虫会自动读取此文件。
                </p>
              </div>

              <div className="flex gap-4">
                <NeonButton color="blue" onClick={() => goToStep("schema")} className="flex-1">
                  上一步
                </NeonButton>
                <NeonButton color="purple" onClick={() => goToStep("analyze")} className="flex-1">
                  下一步: 内容分析
                </NeonButton>
              </div>
            </CardContent>
          </Card>
        )}

        {currentStep === "analyze" && (
          <Card className="max-w-3xl mx-auto">
            <CardHeader>
              <CardTitle>🔍 内容分析</CardTitle>
              <CardDescription>分析内容在 AI 搜索引擎中的表现</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {analysisResult && (
                <>
                  <div className="text-center p-6 bg-gradient-to-br from-gray-50 to-gray-100 rounded-xl">
                    <div className="text-sm text-gray-500 mb-2">GEO 得分</div>
                    <div className={`text-6xl font-bold ${
                      analysisResult.score >= 80 ? "text-green-500" :
                      analysisResult.score >= 60 ? "text-blue-500" :
                      "text-yellow-500"
                    }`}>
                      {analysisResult.score}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: "完整性", value: analysisResult.completeness },
                      { label: "丰富度", value: analysisResult.richness },
                      { label: "新鲜度", value: analysisResult.freshness },
                      { label: "权威性", value: analysisResult.authority },
                      { label: "兼容性", value: analysisResult.compatibility },
                      { label: "AI可读性", value: analysisResult.aiReadability },
                    ].map((dim) => (
                      <div key={dim.label} className="p-3 border rounded-lg">
                        <div className="text-xs text-gray-500 mb-1">{dim.label}</div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                dim.value >= 70 ? "bg-green-500" :
                                dim.value >= 40 ? "bg-yellow-500" : "bg-red-500"
                              }`}
                              style={{ width: `${dim.value}%` }}
                            />
                          </div>
                          <span className="text-sm font-medium">{dim.value}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {analysisResult.suggestions.length > 0 && (
                    <div className="bg-yellow-50 p-4 rounded-lg">
                      <h4 className="font-medium text-yellow-700 mb-2">优化建议</h4>
                      <ul className="space-y-1">
                        {analysisResult.suggestions.map((s: string, i: number) => (
                          <li key={i} className="text-sm text-yellow-600">• {s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}

              <div className="flex gap-4">
                <NeonButton color="blue" onClick={() => goToStep("llms")} className="flex-1">
                  上一步
                </NeonButton>
                <NeonButton color="green" onClick={() => goToStep("result")} className="flex-1">
                  查看完整结果
                </NeonButton>
              </div>
            </CardContent>
          </Card>
        )}

        {currentStep === "result" && (
          <Card className="max-w-3xl mx-auto">
            <CardHeader>
              <CardTitle>🎉 GEO 优化完成!</CardTitle>
              <CardDescription>所有步骤已完成</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid md:grid-cols-2 gap-4">
                <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                  <h4 className="font-medium text-green-700 mb-2">✅ 已完成</h4>
                  <ul className="text-sm text-green-600 space-y-1">
                    <li>• 创建了结构化内容</li>
                    <li>• 生成了 JSON-LD Schema</li>
                    <li>• 生成了 llms.txt</li>
                    <li>• 完成了内容分析</li>
                  </ul>
                </div>

                <div className="p-4 bg-purple-50 border border-purple-200 rounded-lg">
                  <h4 className="font-medium text-purple-700 mb-2">📊 分析结果</h4>
                  <p className="text-sm text-purple-600">
                    GEO 得分: <strong>{analysisResult?.score || 0}</strong> 分
                  </p>
                </div>
              </div>

              <div className="bg-blue-50 p-4 rounded-lg">
                <h4 className="font-medium text-blue-700 mb-2">🚀 下一步</h4>
                <ol className="text-sm text-blue-600 space-y-1 list-decimal list-inside">
                  <li>将 Schema 代码添加到你的网站</li>
                  <li>创建并部署 llms.txt 文件</li>
                  <li>定期使用内容分析器检查内容质量</li>
                  <li>追踪在 AI 搜索引擎中的表现</li>
                </ol>
              </div>

              <div className="flex gap-4">
                <NeonButton color="blue" onClick={() => goToStep("analyze")} className="flex-1">
                  上一步
                </NeonButton>
                <NeonButton color="green" onClick={() => goToStep("intro")} className="flex-1">
                  重新开始
                </NeonButton>
              </div>
            </CardContent>
          </Card>
        )}

      </div>
    </div>
  )
}

export default GEOExample
