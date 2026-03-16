"use client"

import React, { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { NeonButton } from "@/components/ui/neon-button"
import { analyzeContent, getScoreGrade, type ContentAnalysisResult } from "@/lib/geo"
import { Search, AlertTriangle, AlertCircle, Info, CheckCircle, XCircle } from "lucide-react"

export function ContentAnalyzer() {
  const [title, setTitle] = useState("")
  const [content, setContent] = useState("")
  const [keywords, setKeywords] = useState("")
  const [publishedAt, setPublishedAt] = useState("")
  const [hasSchema, setHasSchema] = useState(false)
  const [result, setResult] = useState<ContentAnalysisResult | null>(null)

  const handleAnalyze = () => {
    const analysisResult = analyzeContent({
      title,
      content,
      keywords: keywords.split(",").map((k) => k.trim()).filter(Boolean),
      publishedAt: publishedAt || undefined,
      hasSchema,
      hasStructuredData: hasSchema,
    })
    setResult(analysisResult)
  }

  const getIssueIcon = (type: string) => {
    switch (type) {
      case "error":
        return <XCircle className="w-4 h-4 text-red-500" />
      case "warning":
        return <AlertTriangle className="w-4 h-4 text-yellow-500" />
      default:
        return <Info className="w-4 h-4 text-blue-500" />
    }
  }

  const scoreDimensions = result
    ? [
        { label: "完整性", value: result.completeness, key: "completeness" },
        { label: "丰富度", value: result.richness, key: "richness" },
        { label: "新鲜度", value: result.freshness, key: "freshness" },
        { label: "权威性", value: result.authority, key: "authority" },
        { label: "兼容性", value: result.compatibility, key: "compatibility" },
        { label: "AI可读性", value: result.aiReadability, key: "aiReadability" },
      ]
    : []

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Search className="w-5 h-5" />
          内容分析器
        </CardTitle>
        <CardDescription>分析内容在 AI 搜索引擎中的表现</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-4">
          <div>
            <label className="text-sm font-medium mb-1 block">标题</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="输入文章标题"
              className="w-full px-3 py-2 border rounded-md bg-background"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">内容 *</label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="输入要分析的内容..."
              className="w-full px-3 py-2 border rounded-md bg-background"
              rows={6}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">关键词（逗号分隔）</label>
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="GEO, AI搜索, 结构化数据"
              className="w-full px-3 py-2 border rounded-md bg-background"
            />
          </div>
          <div className="flex gap-4">
            <div className="flex-1">
              <label className="text-sm font-medium mb-1 block">发布日期</label>
              <input
                type="date"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
                className="w-full px-3 py-2 border rounded-md bg-background"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasSchema}
                  onChange={(e) => setHasSchema(e.target.checked)}
                  className="w-4 h-4"
                />
                <span className="text-sm">已添加 Schema</span>
              </label>
            </div>
          </div>
        </div>

        <NeonButton color="green" onClick={handleAnalyze} className="w-full">
          分析内容
        </NeonButton>

        {result && (
          <div className="space-y-6">
            <div className="text-center p-6 bg-gradient-to-br from-gray-50 to-gray-100 rounded-xl">
              <div className="text-sm text-gray-500 mb-2">GEO 得分</div>
              <div className={`text-6xl font-bold ${getScoreGrade(result.score).color}`}>
                {result.score}
              </div>
              <div className={`text-2xl mt-2 ${getScoreGrade(result.score).color}`}>
                {getScoreGrade(result.score).grade}
              </div>
            </div>

            <div>
              <h4 className="font-medium mb-3">维度分析</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {scoreDimensions.map((dim) => (
                  <div key={dim.key} className="p-3 border rounded-lg">
                    <div className="text-xs text-gray-500 mb-1">{dim.label}</div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            dim.value >= 70
                              ? "bg-green-500"
                              : dim.value >= 40
                              ? "bg-yellow-500"
                              : "bg-red-500"
                          }`}
                          style={{ width: `${dim.value}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium">{dim.value}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {result.issues.length > 0 && (
              <div>
                <h4 className="font-medium mb-3">问题</h4>
                <div className="space-y-2">
                  {result.issues.map((issue, index) => (
                    <div
                      key={index}
                      className={`flex items-start gap-2 p-3 rounded-lg ${
                        issue.type === "error"
                          ? "bg-red-50"
                          : issue.type === "warning"
                          ? "bg-yellow-50"
                          : "bg-blue-50"
                      }`}
                    >
                      {getIssueIcon(issue.type)}
                      <div>
                        <div className="text-sm font-medium">{issue.category}</div>
                        <div className="text-sm text-gray-600">{issue.message}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result.suggestions.length > 0 && (
              <div>
                <h4 className="font-medium mb-3">优化建议</h4>
                <ul className="space-y-2">
                  {result.suggestions.map((suggestion, index) => (
                    <li key={index} className="flex items-start gap-2 text-sm">
                      <CheckCircle className="w-4 h-4 text-green-500 mt-0.5 flex-shrink-0" />
                      {suggestion}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
