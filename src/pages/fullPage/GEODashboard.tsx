"use client"

import React, { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { NeonButton } from "@/components/ui/neon-button"
import { Badge } from "@/components/ui/badge"
import {
  BarChart3, TrendingUp, TrendingDown, Eye, Clock, Globe,
  Sparkles, ArrowUp, ArrowDown, ArrowRight, Activity, PieChart, Search, Calendar
} from "lucide-react"

interface OptimizationData {
  id: string
  url: string
  date: string
  title: string
  originalScore: number
  optimizedScore: number
  category: string
}

const mockData: OptimizationData[] = [
  { id: "1", url: "https://example.com/services", date: "2026-03-11", title: "服务页面", originalScore: 45, optimizedScore: 92, category: "Services" },
  { id: "2", url: "https://example.com/about", date: "2026-03-10", title: "关于我们", originalScore: 38, optimizedScore: 88, category: "About" },
  { id: "3", url: "https://example.com/blog/seo", date: "2026-03-09", title: "SEO 博客", originalScore: 62, optimizedScore: 95, category: "Blog" },
  { id: "4", url: "https://example.com/contact", date: "2026-03-08", title: "联系我们", originalScore: 55, optimizedScore: 85, category: "Contact" },
  { id: "5", url: "https://example.com/products", date: "2026-03-07", title: "产品页面", originalScore: 42, optimizedScore: 90, category: "Products" },
  { id: "6", url: "https://example.com/pricing", date: "2026-03-06", title: "价格页面", originalScore: 48, optimizedScore: 87, category: "Pricing" },
]

const monthlyData = [
  { month: "1月", optimizations: 12, avgScore: 72 },
  { month: "2月", optimizations: 18, avgScore: 78 },
  { month: "3月", optimizations: 25, avgScore: 85 },
]

const categoryDistribution = [
  { category: "Services", count: 35, color: "bg-blue-500" },
  { category: "Blog", count: 28, color: "bg-purple-500" },
  { category: "Products", count: 20, color: "bg-green-500" },
  { category: "About", count: 12, color: "bg-yellow-500" },
  { category: "Other", count: 5, color: "bg-gray-500" },
]

function GEODashboard() {
  const [selectedPeriod, setSelectedPeriod] = useState<"week" | "month" | "year">("month")

  const totalOptimizations = mockData.length
  const avgScore = Math.round(mockData.reduce((acc, r) => acc + r.optimizedScore, 0) / mockData.length)
  const avgImprovement = Math.round(mockData.reduce((acc, r) => acc + (r.optimizedScore - r.originalScore), 0) / mockData.length)
  const totalUrls = new Set(mockData.map(r => r.url)).size

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">📊 GEO 优化 Dashboard</h1>
            <p className="text-purple-200">追踪和分析您的 GEO 优化效果</p>
          </div>
          <div className="flex gap-2">
            {(["week", "month", "year"] as const).map((period) => (
              <Button
                key={period}
                variant={selectedPeriod === period ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedPeriod(period)}
                className="text-white"
              >
                {period === "week" ? "本周" : period === "month" ? "本月" : "本年"}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid md:grid-cols-4 gap-4">
          <Card className="bg-gradient-to-br from-blue-500/20 to-blue-600/10 border-blue-500/30">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-blue-200 text-sm">总优化次数</p>
                  <p className="text-3xl font-bold text-white">{totalOptimizations}</p>
                </div>
                <div className="w-12 h-12 bg-blue-500/20 rounded-full flex items-center justify-center">
                  <Sparkles className="w-6 h-6 text-blue-400" />
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1 text-green-400 text-sm">
                <ArrowUp className="w-4 h-4" />
                <span>较上周 +25%</span>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-green-500/20 to-green-600/10 border-green-500/30">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-green-200 text-sm">平均得分</p>
                  <p className="text-3xl font-bold text-white">{avgScore}</p>
                </div>
                <div className="w-12 h-12 bg-green-500/20 rounded-full flex items-center justify-center">
                  <BarChart3 className="w-6 h-6 text-green-400" />
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1 text-green-400 text-sm">
                <TrendingUp className="w-4 h-4" />
                <span>较上周 +8%</span>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-purple-500/20 to-purple-600/10 border-purple-500/30">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-purple-200 text-sm">平均提升</p>
                  <p className="text-3xl font-bold text-white">+{avgImprovement}</p>
                </div>
                <div className="w-12 h-12 bg-purple-500/20 rounded-full flex items-center justify-center">
                  <Activity className="w-6 h-6 text-purple-400" />
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1 text-green-400 text-sm">
                <ArrowUp className="w-4 h-4" />
                <span>持续增长</span>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-orange-500/20 to-orange-600/10 border-orange-500/30">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-orange-200 text-sm">优化页面</p>
                  <p className="text-3xl font-bold text-white">{totalUrls}</p>
                </div>
                <div className="w-12 h-12 bg-orange-500/20 rounded-full flex items-center justify-center">
                  <Globe className="w-6 h-6 text-orange-400" />
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1 text-green-400 text-sm">
                <ArrowUp className="w-4 h-4" />
                <span>新增 3 个</span>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  优化趋势
                </CardTitle>
                <CardDescription>每月优化次数和平均得分</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-6">
                  {monthlyData.map((data, index) => (
                    <div key={index}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium">{data.month}</span>
                        <div className="flex items-center gap-4 text-sm">
                          <span className="text-gray-500">{data.optimizations} 次</span>
                          <span className="text-green-500">得分 {data.avgScore}</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <div 
                          className="h-8 bg-purple-500 rounded" 
                          style={{ width: `${(data.optimizations / 30) * 100}%` }}
                        />
                      </div>
                      <div className="mt-1">
                        <div 
                          className="h-2 bg-green-500 rounded-full" 
                          style={{ width: `${data.avgScore}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Globe className="w-5 h-5" />
                  最近优化
                </CardTitle>
                <CardDescription>最新的页面优化记录</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {mockData.map((record) => (
                    <div key={record.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{record.title}</span>
                          <Badge variant="outline" className="text-xs">{record.category}</Badge>
                        </div>
                        <div className="text-sm text-gray-500 flex items-center gap-1">
                          <Globe className="w-3 h-3" />
                          {record.url}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="flex items-center gap-2">
                          <span className="text-red-400 line-through">{record.originalScore}</span>
                          <ArrowRight className="w-4 h-4" />
                          <span className="text-green-500 font-bold">{record.optimizedScore}</span>
                        </div>
                        <div className="text-xs text-green-500">+{record.optimizedScore - record.originalScore}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <div>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PieChart className="w-5 h-5" />
                  优化类型分布
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {categoryDistribution.map((cat) => (
                    <div key={cat.category}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm">{cat.category}</span>
                        <span className="text-sm text-gray-500">{cat.count}%</span>
                      </div>
                      <div className="h-3 bg-gray-200 rounded-full overflow-hidden">
                        <div 
                          className={`h-full ${cat.color}`} 
                          style={{ width: `${cat.count}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Search className="w-5 h-5" />
                  AI 可见性预测
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="text-center p-4 bg-gradient-to-br from-purple-500/20 to-blue-500/20 rounded-lg">
                  <div className="text-3xl font-bold text-white mb-1">92%</div>
                  <div className="text-purple-200 text-sm">预计 AI 引用率</div>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">ChatGPT 引用</span>
                    <span className="text-green-400">87%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Perplexity 引用</span>
                    <span className="text-green-400">92%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Google AI 引用</span>
                    <span className="text-green-400">78%</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="w-5 h-5" />
                  待处理
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <div className="flex items-center justify-between p-2 border rounded">
                    <span className="text-sm">首页优化</span>
                    <Badge variant="outline" className="text-xs">待处理</Badge>
                  </div>
                  <div className="flex items-center justify-between p-2 border rounded">
                    <span className="text-sm">产品详情页</span>
                    <Badge variant="outline" className="text-xs">待处理</Badge>
                  </div>
                  <div className="flex items-center justify-between p-2 border rounded">
                    <span className="text-sm">FAQ 页面</span>
                    <Badge variant="outline" className="text-xs">待处理</Badge>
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

export default GEODashboard
