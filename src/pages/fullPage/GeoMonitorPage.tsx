"use client"

// GEO Monitor 数据看板 /geo-monitor
// - 顶部 KPI 卡片:批次数 / 结果数 / 成功率 / 覆盖平台数
// - 时间范围选择器:近 7 天 / 近 30 天 / 全部 / 自定义
// - 时间序列图:漏斗值 / 关键词曝光随时间变化
// - 漏斗图:五阶段平均值 + min-max 区间
// - 品牌 / 竞品关键词榜单
// - 平台分布 / 情感 / 推荐分布
// - 近 10 批次列表(点击弹批次详情 Dialog)
// - 对比模式:选两段时间做并排对比
// - AI 洞察总结抽屉

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  BarChart3,
  Activity,
  Radar,
  Sparkles,
  RefreshCw,
  Loader2,
  AlertCircle,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Cpu,
  Globe,
  Newspaper,
  Target,
  Shield,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  Calendar,
  GitCompare,
  LineChart as LineChartIcon,
  Minus,
} from "lucide-react"
import {
  fetchDashboard,
  fetchBatchDetail,
  fetchTimeseries,
  fetchCompare,
  type MonitorDashboard,
  type BatchDetail,
  type MonitorFunnelStage,
  type MonitorKeywordRow,
  type TimeseriesFunnelPoint,
  type TimeseriesKeywordPoint,
  type CompareResponse,
  type CompareSlice,
} from "@/lib/monitor"
import { summarizeGeoMonitor, isConfigured } from "@/lib/geo"
import type { MonitorSummaryResult } from "@/lib/geo/prompts"

function pct(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "-"
  const n = Number(v)
  if (!Number.isFinite(n)) return "-"
  return `${(n * 100).toFixed(digits)}%`
}
function num(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "-"
  const n = Number(v)
  if (!Number.isFinite(n)) return "-"
  return digits === 0 ? String(Math.round(n)) : n.toFixed(digits)
}
function fmtDate(v: string | null | undefined): string {
  if (!v) return "-"
  try {
    return new Date(v).toLocaleString("zh-CN", { hour12: false })
  } catch {
    return String(v)
  }
}
function fmtDateShort(v: string | null | undefined): string {
  if (!v) return "-"
  try {
    return new Date(v).toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" })
  } catch {
    return String(v)
  }
}

// --- 时间范围预设 ---
type PresetKey = "7d" | "30d" | "90d" | "all" | "custom"
interface TimeRange {
  from: string | null // ISO
  to: string | null
  preset: PresetKey
}
function computePreset(preset: PresetKey): { from: string | null; to: string | null } {
  const now = new Date()
  const days = preset === "7d" ? 7 : preset === "30d" ? 30 : preset === "90d" ? 90 : 0
  if (!days) return { from: null, to: null }
  const from = new Date(now.getTime() - days * 24 * 3600 * 1000)
  return { from: from.toISOString(), to: null }
}
function fmtRangeLabel(r: TimeRange): string {
  if (r.preset === "all") return "全部时间"
  if (r.preset === "7d") return "近 7 天"
  if (r.preset === "30d") return "近 30 天"
  if (r.preset === "90d") return "近 90 天"
  const a = r.from ? fmtDateShort(r.from) : "起始"
  const b = r.to ? fmtDateShort(r.to) : "至今"
  return `${a} → ${b}`
}
// 日期 → <input type="date"> 需要的 yyyy-MM-dd
function toDateInputValue(v: string | null): string {
  if (!v) return ""
  try {
    const d = new Date(v)
    if (isNaN(d.getTime())) return ""
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, "0")
    const day = String(d.getDate()).padStart(2, "0")
    return `${y}-${m}-${day}`
  } catch {
    return ""
  }
}

export default function GeoMonitorPage() {
  const [data, setData] = useState<MonitorDashboard | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [openBatchId, setOpenBatchId] = useState<string | null>(null)
  const [summaryOpen, setSummaryOpen] = useState(false)

  // 时间范围 + 对比模式
  const [range, setRange] = useState<TimeRange>({ preset: "all", from: null, to: null })
  const [compareMode, setCompareMode] = useState(false)
  const [rangeB, setRangeB] = useState<TimeRange>({ preset: "custom", from: null, to: null })

  const load = useCallback(
    async (r: TimeRange) => {
      setLoading(true)
      setError(null)
      try {
        const dash = await fetchDashboard({ from: r.from, to: r.to })
        setData(dash)
      } catch (err) {
        setError(err instanceof Error ? err.message : "加载失败")
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    if (!compareMode) load(range)
  }, [load, range, compareMode])

  const kpi = useMemo(() => {
    const o = data?.overview
    if (!o) return null
    const total = Number(o.success_count || 0) + Number(o.error_count || 0)
    const successRate = total > 0 ? Number(o.success_count) / total : 0
    return {
      totalBatches: Number(o.total_batches || 0),
      totalResults: Number(o.total_results || 0),
      successRate,
      platforms: data?.platform_dist?.length ?? 0,
      earliest: o.earliest,
      latest: o.latest,
    }
  }, [data])

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <Radar className="w-6 h-6 text-purple-600" />
            <div>
              <div className="font-bold text-gray-900">GEO 监测数据看板</div>
              <div className="text-xs text-gray-500">
                Chrome 扩展推送 · 跨批次汇总 · AI 洞察
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={compareMode ? "default" : "outline"}
              size="sm"
              onClick={() => setCompareMode((v) => !v)}
              className={compareMode ? "" : "border-purple-300 text-purple-700 hover:bg-purple-50"}
            >
              <GitCompare className="w-4 h-4 mr-1" />
              {compareMode ? "退出对比" : "时间段对比"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSummaryOpen(true)}
              disabled={!data || kpi?.totalBatches === 0 || compareMode}
              className="border-purple-300 text-purple-700 hover:bg-purple-50"
            >
              <Sparkles className="w-4 h-4 mr-1" />
              AI 洞察总结
            </Button>
            <Button variant="outline" size="sm" onClick={() => load(range)} disabled={loading}>
              {loading ? (
                <Loader2 className="w-4 h-4 mr-1 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4 mr-1" />
              )}
              刷新
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {error && (
          <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        {/* 时间选择器(对比模式下用两个) */}
        {compareMode ? (
          <div className="grid md:grid-cols-2 gap-4">
            <TimeRangePicker
              label="时间段 A"
              value={range}
              onChange={setRange}
              tone="blue"
            />
            <TimeRangePicker
              label="时间段 B"
              value={rangeB}
              onChange={setRangeB}
              tone="purple"
            />
          </div>
        ) : (
          <TimeRangePicker label="时间范围" value={range} onChange={setRange} tone="purple" />
        )}

        {/* 对比模式主体 */}
        {compareMode ? (
          <CompareView rangeA={range} rangeB={rangeB} />
        ) : loading && !data ? (
          <div className="py-24 text-center text-gray-400">
            <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500" />
          </div>
        ) : data && kpi ? (
          <>
            {/* KPI */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <KpiCard
                icon={<Newspaper className="w-4 h-4" />}
                label="监测批次"
                value={String(kpi.totalBatches)}
                sub={
                  kpi.earliest && kpi.latest
                    ? `${new Date(kpi.earliest).toLocaleDateString()} → ${new Date(
                        kpi.latest
                      ).toLocaleDateString()}`
                    : "-"
                }
              />
              <KpiCard
                icon={<Activity className="w-4 h-4" />}
                label="总结果条数"
                value={kpi.totalResults.toLocaleString()}
                sub={`成功 ${data.overview.success_count} · 错误 ${data.overview.error_count}`}
              />
              <KpiCard
                icon={<CheckCircle2 className="w-4 h-4 text-green-600" />}
                label="成功率"
                value={pct(kpi.successRate, 1)}
                sub={kpi.successRate >= 0.95 ? "健康" : kpi.successRate >= 0.85 ? "良好" : "需关注"}
                accent={
                  kpi.successRate >= 0.95
                    ? "green"
                    : kpi.successRate >= 0.85
                    ? "yellow"
                    : "red"
                }
              />
              <KpiCard
                icon={<Cpu className="w-4 h-4" />}
                label="覆盖 AI 平台"
                value={String(kpi.platforms)}
                sub={data.platform_dist.map((p) => p.platform_key).join(" · ") || "-"}
              />
            </div>

            {kpi.totalBatches === 0 ? (
              <Card>
                <CardContent className="py-16 text-center text-gray-500">
                  <Radar className="w-12 h-12 mx-auto mb-2 opacity-40" />
                  <div className="text-sm">尚无数据。请让 Chrome 扩展推送批次到后端。</div>
                  <div className="text-xs text-gray-400 mt-1">
                    推送接口:POST /api/v1/geo/batches
                  </div>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* 时间序列图:漏斗值 / 关键词曝光随批次变化 */}
                <TimeseriesCard range={range} keywordOptions={data.brand_top} />

                {/* 漏斗 */}
                <FunnelCard funnel={data.funnel_avg} />

                <div className="grid md:grid-cols-2 gap-6">
                  <KeywordTable
                    title="品牌关键词"
                    icon={<Target className="w-5 h-5 text-green-600" />}
                    rows={data.brand_top}
                  />
                  <KeywordTable
                    title="竞品关键词"
                    icon={<Shield className="w-5 h-5 text-orange-600" />}
                    rows={data.competitor_top}
                  />
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  <PlatformCard rows={data.platform_dist} />
                  <SentimentCard
                    sentiment={data.sentiment_dist}
                    recommend={data.recommend_dist}
                  />
                </div>

                {/* 近 10 批次 */}
                <RecentBatchesCard
                  rows={data.recent_batches}
                  onOpen={(id) => setOpenBatchId(id)}
                />
              </>
            )}
          </>
        ) : null}
      </main>

      {/* 批次详情 */}
      <BatchDetailDialog
        batchId={openBatchId}
        onClose={() => setOpenBatchId(null)}
      />

      {/* AI 汇总 */}
      <MonitorSummaryDialog
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        dashboard={data}
      />
    </div>
  )
}

// --- KPI 卡片 ---
function KpiCard({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode
  label: string
  value: string
  sub?: string
  accent?: "green" | "yellow" | "red"
}) {
  const color =
    accent === "green"
      ? "text-green-600"
      : accent === "yellow"
      ? "text-yellow-600"
      : accent === "red"
      ? "text-red-600"
      : "text-gray-900"
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-1.5 text-xs text-gray-500 mb-1">
          {icon}
          {label}
        </div>
        <div className={`text-2xl font-bold ${color}`}>{value}</div>
        {sub && <div className="text-xs text-gray-500 mt-1 truncate">{sub}</div>}
      </CardContent>
    </Card>
  )
}

// --- 漏斗 ---
function FunnelCard({ funnel }: { funnel: MonitorFunnelStage[] }) {
  const stages = funnel.filter((f) => f.avg_value != null)
  if (stages.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="w-5 h-5" />
            五阶段漏斗
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-gray-500 py-6 text-center">
          暂无漏斗数据
        </CardContent>
      </Card>
    )
  }
  // 排名 focus 的 value 是"平均排名",越低越好;这里用 100 - value*10 的经验反转做视觉
  const isRank = (focus: string) => focus === "ranking"
  const displayVal = (s: MonitorFunnelStage): number =>
    isRank(s.focus)
      ? Math.max(0, Math.min(1, 1 - Math.min(10, Number(s.avg_value) || 0) / 10))
      : Math.max(0, Math.min(1, Number(s.avg_value) || 0))
  const maxWidth = 100
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <TrendingUp className="w-5 h-5" />
          五阶段漏斗
        </CardTitle>
        <CardDescription>
          跨批次平均值 · 灰色区间为 min-max
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {stages.map((s) => {
          const v = displayVal(s)
          const min = isRank(s.focus)
            ? Math.max(0, Math.min(1, 1 - Math.min(10, Number(s.max_value) || 0) / 10))
            : Math.max(0, Math.min(1, Number(s.min_value) || 0))
          const max = isRank(s.focus)
            ? Math.max(0, Math.min(1, 1 - Math.min(10, Number(s.min_value) || 0) / 10))
            : Math.max(0, Math.min(1, Number(s.max_value) || 0))
          const rawLabel = isRank(s.focus)
            ? `平均排名 ${num(s.avg_value, 2)}`
            : pct(s.avg_value, 0)
          return (
            <div key={s.stage_id}>
              <div className="flex items-center justify-between text-xs mb-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-gray-800">{s.stage_name}</span>
                  <span className="text-gray-400">{s.label}</span>
                </div>
                <div className="text-gray-600">
                  <span className="font-bold text-purple-700">{rawLabel}</span>
                  <span className="text-gray-400 ml-2">n={s.batch_count}</span>
                </div>
              </div>
              <div className="relative h-4 bg-gray-100 rounded overflow-hidden">
                {/* 区间 */}
                <div
                  className="absolute top-0 bottom-0 bg-gray-200"
                  style={{
                    left: `${min * maxWidth}%`,
                    width: `${(max - min) * maxWidth}%`,
                  }}
                />
                {/* 均值 */}
                <div
                  className="absolute top-0 bottom-0 bg-gradient-to-r from-purple-500 to-purple-700 rounded"
                  style={{ width: `${v * maxWidth}%` }}
                />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

// --- 关键词榜单 ---
function KeywordTable({
  title,
  icon,
  rows,
}: {
  title: string
  icon: React.ReactNode
  rows: MonitorKeywordRow[]
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          {icon}
          {title}
          <span className="text-xs text-gray-400 font-normal">({rows.length})</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="text-sm text-gray-500 py-6 text-center">暂无数据</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-xs text-gray-500 border-b">
              <tr>
                <th className="text-left py-1.5">关键词</th>
                <th className="text-right py-1.5">曝光</th>
                <th className="text-right py-1.5">推荐</th>
                <th className="text-right py-1.5">正面</th>
                <th className="text-right py-1.5">批次</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.keyword} className="border-b last:border-b-0 hover:bg-gray-50">
                  <td className="py-1.5 max-w-[10em] truncate">{r.keyword}</td>
                  <td className="text-right font-medium">{pct(r.avg_exposure)}</td>
                  <td className="text-right text-gray-600">{pct(r.avg_recommend)}</td>
                  <td className="text-right text-gray-600">{pct(r.avg_positive)}</td>
                  <td className="text-right text-xs text-gray-400">{r.batches}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  )
}

// --- 平台分布 ---
function PlatformCard({ rows }: { rows: MonitorDashboard["platform_dist"] }) {
  const max = Math.max(1, ...rows.map((r) => r.total_results))
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Globe className="w-5 h-5" />
          平台分布
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.length === 0 ? (
          <div className="text-sm text-gray-500 py-4 text-center">暂无数据</div>
        ) : (
          rows.map((r) => {
            const succ = Number(r.success_count) / Math.max(1, r.total_results)
            return (
              <div key={r.platform_key}>
                <div className="flex items-center justify-between text-xs mb-0.5">
                  <span className="font-medium">
                    {r.platform_name || r.platform_key}
                  </span>
                  <span className="text-gray-500">
                    {r.total_results} 条 · 成功 {pct(succ)}
                  </span>
                </div>
                <div className="h-2.5 bg-gray-100 rounded overflow-hidden flex">
                  <div
                    className="bg-green-500"
                    style={{ width: `${(r.success_count / max) * 100}%` }}
                  />
                  <div
                    className="bg-red-400"
                    style={{ width: `${(r.error_count / max) * 100}%` }}
                  />
                </div>
              </div>
            )
          })
        )}
      </CardContent>
    </Card>
  )
}

// --- 情感 / 推荐 ---
function SentimentCard({
  sentiment,
  recommend,
}: {
  sentiment: MonitorDashboard["sentiment_dist"]
  recommend: MonitorDashboard["recommend_dist"]
}) {
  const sentTotal = sentiment.reduce((s, x) => s + x.cnt, 0)
  const recRec = Number(recommend.recommended || 0)
  const recNot = Number(recommend.not_recommended || 0)
  const recTotal = recRec + recNot
  const colorMap: Record<string, string> = {
    positive: "bg-green-500",
    neutral: "bg-gray-400",
    negative: "bg-red-500",
    mixed: "bg-yellow-500",
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Zap className="w-5 h-5" />
          情感 / 推荐分布
        </CardTitle>
        <CardDescription>基于所有关键词分析</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="text-xs text-gray-500 mb-1">情感倾向(共 {sentTotal} 条)</div>
          <div className="flex h-3 rounded overflow-hidden">
            {sentiment.length === 0 && (
              <div className="w-full bg-gray-100" />
            )}
            {sentiment.map((s) => (
              <div
                key={s.sentiment}
                className={colorMap[s.sentiment] || "bg-purple-400"}
                style={{ width: `${(s.cnt / Math.max(1, sentTotal)) * 100}%` }}
                title={`${s.sentiment}: ${s.cnt}`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-2 mt-1 text-xs">
            {sentiment.map((s) => (
              <span key={s.sentiment} className="inline-flex items-center gap-1">
                <span
                  className={`inline-block w-2 h-2 rounded ${
                    colorMap[s.sentiment] || "bg-purple-400"
                  }`}
                />
                {s.sentiment} · {s.cnt}
              </span>
            ))}
          </div>
        </div>
        <div>
          <div className="text-xs text-gray-500 mb-1">推荐情况(共 {recTotal} 条)</div>
          <div className="flex h-3 rounded overflow-hidden">
            <div
              className="bg-green-500"
              style={{ width: `${(recRec / Math.max(1, recTotal)) * 100}%` }}
            />
            <div
              className="bg-red-400"
              style={{ width: `${(recNot / Math.max(1, recTotal)) * 100}%` }}
            />
          </div>
          <div className="text-xs text-gray-500 mt-1 flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block w-2 h-2 rounded bg-green-500" />
              推荐 {recRec}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block w-2 h-2 rounded bg-red-400" />
              未推荐 {recNot}
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// --- 近 10 批次 ---
function RecentBatchesCard({
  rows,
  onOpen,
}: {
  rows: MonitorDashboard["recent_batches"]
  onOpen: (id: string) => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="w-5 h-5" />
          近 10 批次
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="text-sm text-gray-500 py-4 text-center">暂无批次</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-gray-500 border-b">
                <tr>
                  <th className="text-left py-2">批次 ID</th>
                  <th className="text-left py-2">时间</th>
                  <th className="text-left py-2">来源</th>
                  <th className="text-right py-2">结果数</th>
                  <th className="text-right py-2">成功</th>
                  <th className="text-right py-2">错误</th>
                  <th className="text-right py-2">耗时</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.batch_id}
                    onClick={() => onOpen(r.batch_id)}
                    className="border-b last:border-b-0 hover:bg-purple-50 cursor-pointer"
                  >
                    <td className="py-2 pr-2 font-mono text-xs truncate max-w-[16em]">
                      {r.batch_id}
                    </td>
                    <td className="py-2 pr-2 text-xs text-gray-500">
                      {fmtDate(r.batch_time)}
                    </td>
                    <td className="py-2 pr-2">
                      <span className="text-xs px-1.5 py-0.5 bg-purple-50 text-purple-700 rounded">
                        {r.trigger_kind}
                      </span>
                      {r.workspace_name && (
                        <span className="ml-1 text-xs text-gray-500">
                          {r.workspace_name}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right">{r.total_results}</td>
                    <td className="py-2 text-right text-green-600">
                      {r.success_count}
                    </td>
                    <td className="py-2 text-right text-red-500">
                      {r.error_count || "-"}
                    </td>
                    <td className="py-2 text-right text-xs text-gray-500">
                      {r.duration_sec ? `${r.duration_sec}s` : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// --- 批次详情 Dialog ---
function BatchDetailDialog({
  batchId,
  onClose,
}: {
  batchId: string | null
  onClose: () => void
}) {
  const [detail, setDetail] = useState<BatchDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!batchId) return
    setDetail(null)
    setError(null)
    setLoading(true)
    fetchBatchDetail(batchId)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : "加载失败"))
      .finally(() => setLoading(false))
  }, [batchId])

  return (
    <Dialog open={batchId != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[92vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5" />
            批次详情
          </DialogTitle>
          <DialogDescription className="font-mono text-xs">{batchId}</DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto max-h-[70vh] -mx-2 px-2 space-y-4">
          {loading || !detail ? (
            <div className="py-12 text-center">
              <Loader2 className="w-6 h-6 mx-auto animate-spin text-purple-500 mb-2" />
              <div className="text-sm text-gray-500">{error || "加载中..."}</div>
            </div>
          ) : (
            <>
              <BatchOverviewBlock batch={detail.batch} />
              <BatchFunnelBlock funnel={detail.funnel} />
              <BatchKeywordBlock keyword_metrics={detail.keyword_metrics} />
              <BatchResultsBlock
                results={detail.results}
                truncated={detail.results_truncated}
              />
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function BatchOverviewBlock({ batch }: { batch: BatchDetail["batch"] }) {
  const fields: Array<[string, unknown]> = [
    ["批次开始", fmtDate(batch.batch_time as string)],
    ["批次结束", fmtDate(batch.finished_at as string)],
    ["触发方式", batch.trigger_kind],
    ["调度键", batch.schedule_key || "-"],
    ["租户", batch.tenant_id],
    ["Workspace", batch.workspace_name],
    ["扩展版本", batch.extension_version],
    ["平台数", batch.total_platforms],
    ["阶段数", batch.total_stages],
    ["问题数", batch.total_questions],
    ["结果数", batch.total_results],
    ["成功 / 错误", `${batch.success_count} / ${batch.error_count}`],
    ["耗时", `${batch.duration_sec}s`],
    ["接收时间", fmtDate(batch.received_at as string)],
  ]
  return (
    <div className="border rounded-lg p-3 bg-gray-50">
      <div className="text-sm font-semibold mb-2">概览</div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
        {fields.map(([k, v]) => (
          <div key={k} className="flex justify-between">
            <span className="text-gray-500">{k}</span>
            <span className="text-gray-800 truncate ml-2">{String(v ?? "-")}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function BatchFunnelBlock({ funnel }: { funnel: BatchDetail["funnel"] }) {
  if (funnel.length === 0) return null
  return (
    <div className="border rounded-lg p-3">
      <div className="text-sm font-semibold mb-2">漏斗</div>
      <div className="space-y-2">
        {funnel.map((f) => (
          <div key={f.stage_id}>
            <div className="flex items-center justify-between text-xs mb-0.5">
              <span>
                {f.stage_name} · <span className="text-gray-500">{f.label}</span>
              </span>
              <span className="font-medium">
                {f.focus === "ranking" ? num(f.value, 2) : pct(f.value)}
              </span>
            </div>
            <div className="h-2 bg-gray-100 rounded overflow-hidden">
              <div
                className="h-full bg-purple-500"
                style={{
                  width: `${
                    (f.focus === "ranking"
                      ? Math.max(0, 1 - Math.min(10, Number(f.value) || 0) / 10)
                      : Math.max(0, Math.min(1, Number(f.value) || 0))) * 100
                  }%`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function BatchKeywordBlock({
  keyword_metrics,
}: {
  keyword_metrics: BatchDetail["keyword_metrics"]
}) {
  if (keyword_metrics.length === 0) return null
  return (
    <div className="border rounded-lg p-3">
      <div className="text-sm font-semibold mb-2">关键词聚合</div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-gray-500 border-b">
            <tr>
              <th className="text-left py-1">阶段</th>
              <th className="text-left py-1">关键词</th>
              <th className="text-left py-1">类型</th>
              <th className="text-right py-1">曝光</th>
              <th className="text-right py-1">推荐</th>
              <th className="text-right py-1">正面</th>
              <th className="text-right py-1">排名</th>
            </tr>
          </thead>
          <tbody>
            {keyword_metrics.map((k, i) => (
              <tr key={i} className="border-b last:border-b-0">
                <td className="py-1 pr-2 text-gray-500">{k.stage_id}</td>
                <td className="py-1 pr-2 max-w-[10em] truncate">{k.keyword}</td>
                <td className="py-1 pr-2">
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded ${
                      k.keyword_type === "brand"
                        ? "bg-green-100 text-green-700"
                        : k.keyword_type === "competitor"
                        ? "bg-orange-100 text-orange-700"
                        : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    {k.keyword_type}
                  </span>
                </td>
                <td className="py-1 text-right">{pct(k.exposure_rate)}</td>
                <td className="py-1 text-right">{pct(k.recommend_rate)}</td>
                <td className="py-1 text-right">{pct(k.positive_rate)}</td>
                <td className="py-1 text-right">{num(k.avg_rank, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function BatchResultsBlock({
  results,
  truncated,
}: {
  results: BatchDetail["results"]
  truncated: boolean
}) {
  if (results.length === 0) return null
  return (
    <div className="border rounded-lg p-3">
      <div className="text-sm font-semibold mb-2 flex items-center gap-2">
        逐条结果
        <span className="text-xs text-gray-400 font-normal">
          {results.length}
          {truncated && " · 已截断"}
        </span>
      </div>
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {results.slice(0, 50).map((r) => (
          <div key={r.result_id} className="text-xs border rounded p-2 bg-gray-50">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded">
                {r.stage_id}
              </span>
              <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded">
                {r.platform_key}
              </span>
              {r.error_message ? (
                <span className="text-red-600 flex items-center gap-1">
                  <XCircle className="w-3 h-3" />
                  错误
                </span>
              ) : (
                <span className="text-green-600 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  成功
                </span>
              )}
              <span className="text-gray-400 ml-auto">
                {fmtDate(r.timestamp)}
              </span>
            </div>
            <div className="font-medium">{r.question}</div>
            {r.search_query && (
              <div className="text-gray-500 mt-0.5">搜索:{r.search_query}</div>
            )}
            {r.answer_preview && (
              <div className="text-gray-700 mt-1 line-clamp-3 whitespace-pre-wrap">
                {r.answer_preview}
              </div>
            )}
            {r.error_message && (
              <div className="text-red-600 mt-1 whitespace-pre-wrap">
                {r.error_message}
              </div>
            )}
          </div>
        ))}
        {results.length > 50 && (
          <div className="text-xs text-gray-400 text-center py-2">
            仅显示前 50 条 / 共 {results.length} 条
          </div>
        )}
      </div>
    </div>
  )
}

// --- AI 洞察抽屉(Dialog 实现) ---
function MonitorSummaryDialog({
  open,
  onClose,
  dashboard,
}: {
  open: boolean
  onClose: () => void
  dashboard: MonitorDashboard | null
}) {
  const [result, setResult] = useState<MonitorSummaryResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async () => {
    if (!dashboard) return
    if (!isConfigured()) {
      setError("CC 大模型未配置,请编辑 src/lib/geo/cc-config.ts")
      return
    }
    setError(null)
    setLoading(true)
    try {
      const r = await summarizeGeoMonitor(dashboard)
      setResult(r)
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI 总结失败")
    } finally {
      setLoading(false)
    }
  }, [dashboard])

  useEffect(() => {
    if (open && !result && !loading) run()
    if (!open) {
      // 关闭时保留上一次结果;打开时如果还没有结果自动触发
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-purple-600" />
            AI 洞察总结
          </DialogTitle>
          <DialogDescription>
            基于当前汇总数据 · 品牌 vs 竞品 · 平台分布 · 情感与推荐
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-y-auto max-h-[68vh] -mx-2 px-2">
          {loading ? (
            <div className="py-16 text-center">
              <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500 mb-2" />
              <div className="text-sm text-gray-500">AI 正在分析数据...</div>
            </div>
          ) : error ? (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-red-600 text-sm">
              <div className="flex items-center gap-2 mb-1">
                <AlertCircle className="w-4 h-4" />
                总结失败
              </div>
              <div className="whitespace-pre-wrap">{error}</div>
            </div>
          ) : result ? (
            <SummarySections result={result} />
          ) : (
            <div className="text-sm text-gray-500 text-center py-8">
              点击"重新生成"开始
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            关闭
          </Button>
          <Button onClick={run} disabled={loading}>
            {loading ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4 mr-2" />
            )}
            重新生成
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SummarySections({ result }: { result: MonitorSummaryResult }) {
  return (
    <div className="space-y-4">
      {result.executive_summary && (
        <section className="p-3 bg-purple-50 border-l-4 border-purple-400 rounded">
          <div className="text-xs text-purple-600 mb-1 font-medium">执行摘要</div>
          <div className="text-sm text-gray-800">{result.executive_summary}</div>
        </section>
      )}
      <SummaryList
        title="关键发现"
        icon={<Radar className="w-4 h-4 text-blue-600" />}
        items={result.key_findings}
        accent="blue"
      />
      <SummaryList
        title="机会点"
        icon={<ArrowUpRight className="w-4 h-4 text-green-600" />}
        items={result.opportunities}
        accent="green"
      />
      <SummaryList
        title="风险点"
        icon={<ArrowDownRight className="w-4 h-4 text-red-600" />}
        items={result.risks}
        accent="red"
      />
      <SummaryList
        title="下一步建议"
        icon={<Target className="w-4 h-4 text-purple-600" />}
        items={result.next_steps}
        accent="purple"
      />
    </div>
  )
}

function SummaryList({
  title,
  icon,
  items,
  accent,
}: {
  title: string
  icon: React.ReactNode
  items: string[]
  accent: "blue" | "green" | "red" | "purple"
}) {
  if (items.length === 0) return null
  const borderClass = {
    blue: "border-blue-200",
    green: "border-green-200",
    red: "border-red-200",
    purple: "border-purple-200",
  }[accent]
  return (
    <section className={`border ${borderClass} rounded p-3`}>
      <div className="flex items-center gap-2 mb-2 text-sm font-medium">
        {icon}
        {title}
        <span className="text-xs text-gray-400">({items.length})</span>
      </div>
      <ul className="space-y-1.5 text-sm text-gray-700">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2">
            <span className="text-gray-400 flex-shrink-0">{i + 1}.</span>
            <span className="whitespace-pre-wrap">{t}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ============================================================================
// 时间维度组件
// ============================================================================

// --- 时间范围选择器 ---
function TimeRangePicker({
  label,
  value,
  onChange,
  tone = "purple",
}: {
  label: string
  value: TimeRange
  onChange: (r: TimeRange) => void
  tone?: "purple" | "blue"
}) {
  const presets: Array<{ key: PresetKey; label: string }> = [
    { key: "7d", label: "近 7 天" },
    { key: "30d", label: "近 30 天" },
    { key: "90d", label: "近 90 天" },
    { key: "all", label: "全部" },
  ]
  const activeCls =
    tone === "blue"
      ? "bg-blue-600 text-white border-blue-600"
      : "bg-purple-600 text-white border-purple-600"

  const pickPreset = (key: PresetKey) => {
    const r = computePreset(key)
    onChange({ preset: key, from: r.from, to: r.to })
  }

  const setCustomFrom = (dateStr: string) => {
    const from = dateStr ? new Date(dateStr).toISOString() : null
    onChange({ preset: "custom", from, to: value.to })
  }
  const setCustomTo = (dateStr: string) => {
    // to 端 +1 天,让"选到 7/14"包含 7/14 一整天
    let to: string | null = null
    if (dateStr) {
      const d = new Date(dateStr)
      d.setDate(d.getDate() + 1)
      to = d.toISOString()
    }
    onChange({ preset: "custom", from: value.from, to })
  }
  // 显示用的 to 是回退一天:UI 上"至今日"更符合直觉
  const displayTo = value.to
    ? (() => {
        const d = new Date(value.to)
        d.setDate(d.getDate() - 1)
        return toDateInputValue(d.toISOString())
      })()
    : ""

  return (
    <Card>
      <CardContent className="p-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <Calendar className="w-4 h-4" />
            {label}
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {presets.map((p) => (
              <button
                key={p.key}
                onClick={() => pickPreset(p.key)}
                className={`px-2.5 py-1 rounded text-xs border transition ${
                  value.preset === p.key
                    ? activeCls
                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <input
              type="date"
              value={toDateInputValue(value.from)}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-2 py-1 border rounded"
            />
            <span className="text-gray-400">至</span>
            <input
              type="date"
              value={displayTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-2 py-1 border rounded"
            />
          </div>
          <div className="ml-auto text-xs text-gray-500">
            当前:{fmtRangeLabel(value)}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// --- 时间序列图 ---
function TimeseriesCard({
  range,
  keywordOptions,
}: {
  range: TimeRange
  keywordOptions: MonitorKeywordRow[]
}) {
  const [field, setField] = useState<"funnel" | "keyword">("funnel")
  const [stageId, setStageId] = useState<string>("")
  const [keyword, setKeyword] = useState<string>("")
  const [loading, setLoading] = useState(false)
  const [points, setPoints] = useState<Array<TimeseriesFunnelPoint | TimeseriesKeywordPoint>>([])
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    // 关键词默认取榜首
    if (field === "keyword" && !keyword && keywordOptions.length > 0) {
      setKeyword(keywordOptions[0].keyword)
    }
  }, [field, keyword, keywordOptions])

  useEffect(() => {
    let alive = true
    const load = async () => {
      setLoading(true)
      setErr(null)
      try {
        const r = await fetchTimeseries({
          field,
          from: range.from,
          to: range.to,
          stage_id: stageId || undefined,
          keyword: field === "keyword" ? keyword || undefined : undefined,
          limit: 60,
        })
        if (alive) setPoints(r.points)
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "加载失败")
      } finally {
        if (alive) setLoading(false)
      }
    }
    load()
    return () => {
      alive = false
    }
  }, [field, range.from, range.to, stageId, keyword])

  // 组织成"每个批次一个 x,每个 series 一条线"
  const chart = useMemo(() => buildChart(points, field), [points, field])

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <LineChartIcon className="w-5 h-5" />
            时间变化趋势
          </CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex text-xs border rounded overflow-hidden">
              <button
                onClick={() => setField("funnel")}
                className={`px-2 py-1 ${
                  field === "funnel" ? "bg-purple-600 text-white" : "bg-white text-gray-600"
                }`}
              >
                漏斗
              </button>
              <button
                onClick={() => setField("keyword")}
                className={`px-2 py-1 ${
                  field === "keyword" ? "bg-purple-600 text-white" : "bg-white text-gray-600"
                }`}
              >
                关键词
              </button>
            </div>
            {field === "funnel" && (
              <select
                value={stageId}
                onChange={(e) => setStageId(e.target.value)}
                className="text-xs border rounded px-2 py-1"
              >
                <option value="">全部阶段</option>
                <option value="category">品类认知</option>
                <option value="brand_recommend">品牌推荐</option>
                <option value="brand_eval">品牌评估</option>
                <option value="competitive">竞品对比</option>
                <option value="conversion">行动转化</option>
              </select>
            )}
            {field === "keyword" && (
              <select
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                className="text-xs border rounded px-2 py-1 max-w-[10em]"
              >
                {keywordOptions.map((k) => (
                  <option key={k.keyword} value={k.keyword}>
                    {k.keyword}
                  </option>
                ))}
                <option value="">- 全部 -</option>
              </select>
            )}
          </div>
        </div>
        <CardDescription>
          {field === "funnel"
            ? "每个批次一个数据点;曲线越靠上代表指标越好(排名指标已反转)"
            : "关键词曝光 / 推荐率随批次变化"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading && points.length === 0 ? (
          <div className="py-8 text-center">
            <Loader2 className="w-6 h-6 mx-auto animate-spin text-purple-500" />
          </div>
        ) : err ? (
          <div className="text-sm text-red-600">{err}</div>
        ) : chart.series.length === 0 ? (
          <div className="text-sm text-gray-500 py-8 text-center">该时间范围内无数据</div>
        ) : (
          <LineChartSvg chart={chart} />
        )}
      </CardContent>
    </Card>
  )
}

// 图表数据结构
interface ChartSeries {
  key: string
  label: string
  color: string
  points: Array<{ x: number; y: number; label?: string; batchId?: string; date?: string }>
}
interface ChartData {
  xTicks: Array<{ x: number; label: string }>
  yTicks: Array<{ y: number; label: string }>
  yMin: number
  yMax: number
  series: ChartSeries[]
}

const SERIES_COLORS = [
  "#7c3aed", // purple
  "#2563eb", // blue
  "#059669", // green
  "#d97706", // amber
  "#dc2626", // red
  "#0891b2", // cyan
  "#c026d3", // fuchsia
]

function buildChart(
  points: Array<TimeseriesFunnelPoint | TimeseriesKeywordPoint>,
  field: "funnel" | "keyword"
): ChartData {
  if (points.length === 0) {
    return { xTicks: [], yTicks: [], yMin: 0, yMax: 1, series: [] }
  }
  // 按批次收集 x 轴
  const orderedBatches: string[] = []
  const batchDate: Record<string, string> = {}
  for (const p of points) {
    if (!orderedBatches.includes(p.batch_id)) {
      orderedBatches.push(p.batch_id)
      batchDate[p.batch_id] = p.batch_time
    }
  }
  const xIndex = new Map(orderedBatches.map((b, i) => [b, i]))

  // 按 series 分组
  const seriesMap = new Map<
    string,
    { label: string; points: ChartSeries["points"] }
  >()
  const push = (key: string, label: string, x: number, y: number, date: string, batchId: string) => {
    if (!seriesMap.has(key)) seriesMap.set(key, { label, points: [] })
    seriesMap.get(key)!.points.push({ x, y, batchId, date })
  }

  const isRank = (focus: string) => focus === "ranking"
  // 排名反转:1 - min(10, v)/10
  const rankToPct = (v: number) => Math.max(0, 1 - Math.min(10, v) / 10)

  if (field === "funnel") {
    for (const p of points as TimeseriesFunnelPoint[]) {
      if (p.value == null) continue
      const x = xIndex.get(p.batch_id)!
      const y = isRank(p.focus) ? rankToPct(Number(p.value)) : Number(p.value)
      push(p.stage_id, p.stage_name || p.stage_id, x, y, p.batch_time, p.batch_id)
    }
  } else {
    for (const p of points as TimeseriesKeywordPoint[]) {
      if (p.exposure_rate == null) continue
      const x = xIndex.get(p.batch_id)!
      push(
        `${p.keyword}-exposure`,
        `${p.keyword} 曝光`,
        x,
        Number(p.exposure_rate),
        p.batch_time,
        p.batch_id
      )
      if (p.recommend_rate != null) {
        push(
          `${p.keyword}-recommend`,
          `${p.keyword} 推荐`,
          x,
          Number(p.recommend_rate),
          p.batch_time,
          p.batch_id
        )
      }
    }
  }

  const series: ChartSeries[] = []
  let colorIdx = 0
  for (const [key, s] of seriesMap.entries()) {
    series.push({
      key,
      label: s.label,
      color: SERIES_COLORS[colorIdx++ % SERIES_COLORS.length],
      points: s.points.sort((a, b) => a.x - b.x),
    })
  }

  const yMin = 0
  const yMax = 1
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((y) => ({ y, label: `${y * 100}%` }))
  const xTicks = orderedBatches.map((b, i) => ({
    x: i,
    label: fmtDateShort(batchDate[b]).slice(5), // MM/DD
  }))

  return { xTicks, yTicks, yMin, yMax, series }
}

function LineChartSvg({ chart }: { chart: ChartData }) {
  const W = 720
  const H = 260
  const padL = 44
  const padR = 12
  const padT = 12
  const padB = 44
  const w = W - padL - padR
  const h = H - padT - padB
  const xMax = Math.max(1, chart.xTicks.length - 1)
  const scaleX = (x: number) => padL + (x / xMax) * w
  const scaleY = (y: number) => padT + (1 - (y - chart.yMin) / (chart.yMax - chart.yMin)) * h

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-64" preserveAspectRatio="none">
        {/* y 网格 */}
        {chart.yTicks.map((t) => (
          <g key={t.label}>
            <line
              x1={padL}
              x2={W - padR}
              y1={scaleY(t.y)}
              y2={scaleY(t.y)}
              stroke="#e5e7eb"
              strokeDasharray="3 3"
            />
            <text
              x={padL - 6}
              y={scaleY(t.y) + 4}
              fontSize={10}
              fill="#9ca3af"
              textAnchor="end"
            >
              {t.label}
            </text>
          </g>
        ))}
        {/* x 轴刻度 */}
        {chart.xTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={scaleX(t.x)}
              x2={scaleX(t.x)}
              y1={padT}
              y2={H - padB}
              stroke="#f3f4f6"
            />
            {i % Math.max(1, Math.ceil(chart.xTicks.length / 10)) === 0 && (
              <text
                x={scaleX(t.x)}
                y={H - padB + 14}
                fontSize={10}
                fill="#6b7280"
                textAnchor="middle"
              >
                {t.label}
              </text>
            )}
          </g>
        ))}
        {/* series 折线 */}
        {chart.series.map((s) => {
          if (s.points.length === 0) return null
          const d = s.points
            .map((p, i) => `${i === 0 ? "M" : "L"} ${scaleX(p.x).toFixed(1)} ${scaleY(p.y).toFixed(1)}`)
            .join(" ")
          return (
            <g key={s.key}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2} />
              {s.points.map((p, i) => (
                <circle
                  key={i}
                  cx={scaleX(p.x)}
                  cy={scaleY(p.y)}
                  r={3}
                  fill={s.color}
                >
                  <title>
                    {s.label} · {fmtDate(p.date)}
                    {"\n"}
                    值 {(p.y * 100).toFixed(0)}% · {p.batchId}
                  </title>
                </circle>
              ))}
            </g>
          )
        })}
      </svg>
      {/* 图例 */}
      <div className="flex flex-wrap gap-3 mt-2 text-xs">
        {chart.series.map((s) => (
          <div key={s.key} className="flex items-center gap-1">
            <span className="inline-block w-3 h-1 rounded" style={{ background: s.color }} />
            <span className="text-gray-600">{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// --- 对比视图 ---
function CompareView({ rangeA, rangeB }: { rangeA: TimeRange; rangeB: TimeRange }) {
  const [data, setData] = useState<CompareResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      setLoading(true)
      setErr(null)
      try {
        const r = await fetchCompare({
          fromA: rangeA.from,
          toA: rangeA.to,
          fromB: rangeB.from,
          toB: rangeB.to,
        })
        if (alive) setData(r)
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "加载失败")
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [rangeA.from, rangeA.to, rangeB.from, rangeB.to])

  if (loading && !data) {
    return (
      <div className="py-16 text-center">
        <Loader2 className="w-6 h-6 mx-auto animate-spin text-purple-500" />
      </div>
    )
  }
  if (err) {
    return (
      <div className="p-3 bg-red-50 border border-red-200 rounded text-red-600 text-sm">
        {err}
      </div>
    )
  }
  if (!data) return null

  return (
    <div className="space-y-6">
      <CompareOverviewRow a={data.a} b={data.b} />
      <CompareFunnelRow a={data.a} b={data.b} />
      <div className="grid md:grid-cols-2 gap-6">
        <CompareKeywordCard
          title="品牌关键词对比"
          icon={<Target className="w-5 h-5 text-green-600" />}
          a={data.a.brand_top}
          b={data.b.brand_top}
        />
        <CompareKeywordCard
          title="竞品关键词对比"
          icon={<Shield className="w-5 h-5 text-orange-600" />}
          a={data.a.competitor_top}
          b={data.b.competitor_top}
        />
      </div>
    </div>
  )
}

function CompareOverviewRow({ a, b }: { a: CompareSlice; b: CompareSlice }) {
  const successA =
    a.overview.total_batches > 0
      ? Number(a.overview.success_count) /
        (Number(a.overview.success_count) + Number(a.overview.error_count) || 1)
      : 0
  const successB =
    b.overview.total_batches > 0
      ? Number(b.overview.success_count) /
        (Number(b.overview.success_count) + Number(b.overview.error_count) || 1)
      : 0
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <CompareCell
        label="批次数"
        a={a.overview.total_batches}
        b={b.overview.total_batches}
        format={(n) => String(n)}
      />
      <CompareCell
        label="结果数"
        a={a.overview.total_results}
        b={b.overview.total_results}
        format={(n) => Number(n).toLocaleString()}
      />
      <CompareCell
        label="成功率"
        a={successA}
        b={successB}
        format={(n) => pct(n, 1)}
        isRate
      />
    </div>
  )
}

function CompareCell({
  label,
  a,
  b,
  format,
  isRate = false,
}: {
  label: string
  a: number
  b: number
  format: (v: number) => string
  isRate?: boolean
}) {
  const delta = b - a
  const deltaPct = a === 0 ? (b === 0 ? 0 : 1) : (b - a) / Math.abs(a)
  const dir = delta > 0 ? "up" : delta < 0 ? "down" : "flat"
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-gray-500 mb-2">{label}</div>
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <div className="text-xs text-blue-600 mb-0.5">A</div>
            <div className="text-lg font-bold">{format(a)}</div>
          </div>
          <ChangeArrow dir={dir} />
          <div className="flex-1">
            <div className="text-xs text-purple-600 mb-0.5">B</div>
            <div className="text-lg font-bold">{format(b)}</div>
          </div>
        </div>
        <div className="mt-2 text-xs">
          <span
            className={
              dir === "up"
                ? "text-green-600"
                : dir === "down"
                ? "text-red-600"
                : "text-gray-500"
            }
          >
            {dir === "up" ? "↑" : dir === "down" ? "↓" : "→"} {isRate ? pct(Math.abs(delta), 1) : format(Math.abs(delta))}
            {!isRate && a !== 0 && ` · ${pct(Math.abs(deltaPct), 1)}`}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

function ChangeArrow({ dir }: { dir: "up" | "down" | "flat" }) {
  if (dir === "up") return <ArrowUpRight className="w-5 h-5 text-green-600 flex-shrink-0" />
  if (dir === "down") return <ArrowDownRight className="w-5 h-5 text-red-600 flex-shrink-0" />
  return <Minus className="w-5 h-5 text-gray-400 flex-shrink-0" />
}

function CompareFunnelRow({ a, b }: { a: CompareSlice; b: CompareSlice }) {
  const stages = new Map<string, { name: string; focus: string; aVal: number | null; bVal: number | null }>()
  a.funnel.forEach((f) =>
    stages.set(f.stage_id, {
      name: f.stage_name,
      focus: f.focus,
      aVal: f.avg_value,
      bVal: null,
    })
  )
  b.funnel.forEach((f) => {
    const existing = stages.get(f.stage_id)
    if (existing) existing.bVal = f.avg_value
    else
      stages.set(f.stage_id, {
        name: f.stage_name,
        focus: f.focus,
        aVal: null,
        bVal: f.avg_value,
      })
  })
  const rows = Array.from(stages.entries())
  if (rows.length === 0) return null

  const isRank = (focus: string) => focus === "ranking"
  const disp = (focus: string, v: number | null) =>
    v == null ? "-" : isRank(focus) ? num(v, 2) : pct(v, 0)

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <TrendingUp className="w-5 h-5" />
          五阶段漏斗对比
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map(([stageId, s]) => {
          const aScaled = isRank(s.focus)
            ? s.aVal == null
              ? 0
              : Math.max(0, 1 - Math.min(10, Number(s.aVal)) / 10)
            : Math.max(0, Math.min(1, Number(s.aVal || 0)))
          const bScaled = isRank(s.focus)
            ? s.bVal == null
              ? 0
              : Math.max(0, 1 - Math.min(10, Number(s.bVal)) / 10)
            : Math.max(0, Math.min(1, Number(s.bVal || 0)))
          const better =
            s.aVal == null || s.bVal == null
              ? "flat"
              : isRank(s.focus)
              ? Number(s.bVal) < Number(s.aVal)
                ? "up"
                : Number(s.bVal) > Number(s.aVal)
                ? "down"
                : "flat"
              : Number(s.bVal) > Number(s.aVal)
              ? "up"
              : Number(s.bVal) < Number(s.aVal)
              ? "down"
              : "flat"
          return (
            <div key={stageId}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium">{s.name || stageId}</span>
                <span className="flex items-center gap-2">
                  <span className="text-blue-600">A {disp(s.focus, s.aVal)}</span>
                  <ChangeArrow dir={better as "up" | "down" | "flat"} />
                  <span className="text-purple-700">B {disp(s.focus, s.bVal)}</span>
                </span>
              </div>
              <div className="relative h-3 bg-gray-100 rounded overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 bg-blue-400"
                  style={{ width: `${aScaled * 50}%` }}
                />
                <div
                  className="absolute top-0 bottom-0 bg-purple-500"
                  style={{ left: "50%", width: `${bScaled * 50}%` }}
                />
                <div className="absolute inset-y-0 left-1/2 w-px bg-gray-400" />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

function CompareKeywordCard({
  title,
  icon,
  a,
  b,
}: {
  title: string
  icon: React.ReactNode
  a: CompareSlice["brand_top"]
  b: CompareSlice["brand_top"]
}) {
  const map = new Map<string, { aExpo: number | null; bExpo: number | null }>()
  a.forEach((k) => map.set(k.keyword, { aExpo: k.avg_exposure, bExpo: null }))
  b.forEach((k) => {
    const existing = map.get(k.keyword)
    if (existing) existing.bExpo = k.avg_exposure
    else map.set(k.keyword, { aExpo: null, bExpo: k.avg_exposure })
  })
  const rows = Array.from(map.entries()).sort((x, y) => {
    const yb = Number(y[1].bExpo || y[1].aExpo || 0)
    const xb = Number(x[1].bExpo || x[1].aExpo || 0)
    return yb - xb
  })
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="text-sm text-gray-500 py-4 text-center">暂无数据</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-xs text-gray-500 border-b">
              <tr>
                <th className="text-left py-1">关键词</th>
                <th className="text-right py-1 text-blue-600">A 曝光</th>
                <th className="text-right py-1 text-purple-600">B 曝光</th>
                <th className="text-right py-1">变化</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([kw, v]) => {
                const dir =
                  v.aExpo == null || v.bExpo == null
                    ? "flat"
                    : Number(v.bExpo) > Number(v.aExpo)
                    ? "up"
                    : Number(v.bExpo) < Number(v.aExpo)
                    ? "down"
                    : "flat"
                const delta =
                  v.aExpo != null && v.bExpo != null ? Number(v.bExpo) - Number(v.aExpo) : null
                return (
                  <tr key={kw} className="border-b last:border-b-0">
                    <td className="py-1 pr-2 truncate max-w-[8em]">{kw}</td>
                    <td className="py-1 text-right">{pct(v.aExpo)}</td>
                    <td className="py-1 text-right font-medium">{pct(v.bExpo)}</td>
                    <td className="py-1 text-right">
                      <span
                        className={
                          dir === "up"
                            ? "text-green-600"
                            : dir === "down"
                            ? "text-red-600"
                            : "text-gray-400"
                        }
                      >
                        {dir === "up" ? "↑" : dir === "down" ? "↓" : "→"}{" "}
                        {delta != null ? pct(Math.abs(delta), 1) : "-"}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  )
}
