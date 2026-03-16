"use client"

import React from "react"
import { SchemaGenerator } from "@/components/geo/SchemaGenerator"
import { ContentAnalyzer } from "@/components/geo/ContentAnalyzer"
import { LLMSGenerator } from "@/components/geo/LLMSGenerator"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "lucide-react"

function GEODemo() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-8">
      <div className="max-w-6xl mx-auto space-y-12">
        <section>
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-gray-900">GEO 工作流工具</h1>
            <Badge variant="outline" className="bg-blue-50">Generative Engine Optimization</Badge>
          </div>
          <p className="text-gray-600 mb-8">
            一套完整的 GEO 工具集，帮助优化内容在 AI 搜索引擎中的可见性
          </p>
        </section>

        <section>
          <Card>
            <CardHeader>
              <CardTitle>什么是 GEO?</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-gray-600 mb-4">
                GEO (Generative Engine Optimization) 是优化内容在 AI 搜索引擎（如 ChatGPT、Perplexity、Google AI Overviews）中被引用和展示的实践。
              </p>
              <div className="grid md:grid-cols-3 gap-4">
                <div className="p-4 bg-blue-50 rounded-lg">
                  <h4 className="font-medium text-blue-700 mb-2">AI 可见性</h4>
                  <p className="text-sm text-blue-600">让 AI 更容易理解和引用你的内容</p>
                </div>
                <div className="p-4 bg-green-50 rounded-lg">
                  <h4 className="font-medium text-green-700 mb-2">结构化数据</h4>
                  <p className="text-sm text-green-600">使用 Schema.org 帮助 AI 理解内容</p>
                </div>
                <div className="p-4 bg-purple-50 rounded-lg">
                  <h4 className="font-medium text-purple-700 mb-2">持续优化</h4>
                  <p className="text-sm text-purple-600">数据驱动的内容优化策略</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">GEO 工作流</h2>
          <div className="grid lg:grid-cols-2 gap-6">
            <SchemaGenerator />
            <LLMSGenerator />
          </div>
        </section>

        <section>
          <ContentAnalyzer />
        </section>

        <section>
          <Card>
            <CardHeader>
              <CardTitle>快速开始</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center flex-shrink-0 font-bold">
                  1
                </div>
                <div>
                  <h4 className="font-medium">创建内容</h4>
                  <p className="text-sm text-gray-600">撰写高质量、结构化的内容，包含定义、步骤、优缺点</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center flex-shrink-0 font-bold">
                  2
                </div>
                <div>
                  <h4 className="font-medium">生成 Schema</h4>
                  <p className="text-sm text-gray-600">使用 Schema 生成器创建 JSON-LD 结构化数据</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center flex-shrink-0 font-bold">
                  3
                </div>
                <div>
                  <h4 className="font-medium">创建 llms.txt</h4>
                  <p className="text-sm text-gray-600">生成 llms.txt 文件，帮助 AI 爬虫理解你的网站</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 bg-blue-500 text-white rounded-full flex items-center justify-center flex-shrink-0 font-bold">
                  4
                </div>
                <div>
                  <h4 className="font-medium">分析优化</h4>
                  <p className="text-sm text-gray-600">使用内容分析器评估和改进内容质量</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

      </div>
    </div>
  )
}

export default GEODemo
