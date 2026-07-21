// GEO Monitor 前端数据类型 + API
// 独立于 review 模块,便于后续单独抽出

export interface MonitorOverview {
  total_batches: number
  total_results: number
  success_count: number
  error_count: number
  earliest: string | null
  latest: string | null
  tenants: number
  workspaces: number
}

export interface MonitorFunnelStage {
  stage_id: string
  stage_name: string
  focus: string
  label: string
  avg_value: number | null
  min_value: number | null
  max_value: number | null
  batch_count: number
}

export interface MonitorKeywordRow {
  keyword: string
  avg_exposure: number | null
  avg_recommend: number | null
  avg_positive: number | null
  avg_rank: number | null
  total_exposure: number
  batches: number
}

export interface MonitorPlatformRow {
  platform_key: string
  platform_name: string
  total_results: number
  success_count: number
  error_count: number
  avg_answer_length: number | null
}

export interface MonitorBatchRow {
  batch_id: string
  batch_time: string
  finished_at: string | null
  trigger_kind: "manual" | "schedule" | "api" | "other"
  tenant_id: string
  workspace_name: string
  total_platforms: number
  total_stages: number
  total_questions: number
  total_results: number
  success_count: number
  error_count: number
  duration_sec: number
  received_at: string
}

export interface MonitorDashboard {
  range: { from: string | null; to: string | null }
  overview: MonitorOverview
  funnel_avg: MonitorFunnelStage[]
  brand_top: MonitorKeywordRow[]
  competitor_top: MonitorKeywordRow[]
  platform_dist: MonitorPlatformRow[]
  recent_batches: MonitorBatchRow[]
  sentiment_dist: Array<{ sentiment: string; cnt: number }>
  recommend_dist: { recommended?: number; not_recommended?: number; unknown?: number }
}

// 时间序列 —— field=funnel 时 value 是漏斗值;field=keyword 时用 exposure_rate/recommend_rate
export interface TimeseriesFunnelPoint {
  batch_id: string
  batch_time: string
  workspace_name?: string
  stage_id: string
  stage_name: string
  focus: string
  label: string
  value: number | null
}

export interface TimeseriesKeywordPoint {
  batch_id: string
  batch_time: string
  stage_id: string
  keyword: string
  keyword_type: "brand" | "competitor" | "other"
  exposure_rate: number | null
  recommend_rate: number | null
  positive_rate: number | null
  avg_rank: number | null
}

export interface CompareOverview {
  total_batches: number
  total_results: number
  success_count: number
  error_count: number
}

export interface CompareFunnel {
  stage_id: string
  stage_name: string
  focus: string
  label: string
  avg_value: number | null
  n: number
}

export interface CompareKeyword {
  keyword: string
  avg_exposure: number | null
  avg_recommend: number | null
  avg_positive: number | null
  avg_rank: number | null
  batches: number
}

export interface CompareSlice {
  range: { from: string | null; to: string | null }
  overview: CompareOverview
  funnel: CompareFunnel[]
  brand_top: CompareKeyword[]
  competitor_top: CompareKeyword[]
}

export interface CompareResponse {
  a: CompareSlice
  b: CompareSlice
}

export interface BatchDetail {
  batch: Record<string, unknown> & { batch_id: string; batch_time: string }
  funnel: Array<{
    stage_id: string
    stage_name: string
    focus: string
    label: string
    value: number | null
  }>
  keyword_metrics: Array<{
    stage_id: string
    keyword: string
    keyword_type: "brand" | "competitor" | "other"
    total_questions: number
    exposure_count: number
    exposure_rate: number | null
    recommend_count: number | null
    recommend_rate: number | null
    avg_rank: number | null
    positive_rate: number | null
    guidance_rate: number | null
    first_mentioned_rate: number | null
    extra_json: string | null
  }>
  results: Array<{
    result_id: string
    stage_id: string
    stage_name: string
    analysis_focus: string
    platform_key: string
    platform_name: string
    question: string
    search_query: string | null
    answer_preview: string | null
    answer_length: number | null
    timestamp: string | null
    error_message: string | null
  }>
  results_truncated: boolean
}

const BASE = "/api/v1/geo"

async function req<T>(path: string): Promise<T> {
  const res = await fetch(BASE + path)
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(`API ${path} 失败 (${res.status}): ${text.slice(0, 200)}`)
  }
  const ct = res.headers.get("content-type") || ""
  if (!ct.includes("application/json")) {
    throw new Error(`${path} 返回非 JSON(dev server 代理未生效?)`)
  }
  return res.json() as Promise<T>
}

export async function fetchDashboard(range?: {
  from?: string | null
  to?: string | null
}): Promise<MonitorDashboard> {
  const params = new URLSearchParams()
  if (range?.from) params.set("from", range.from)
  if (range?.to) params.set("to", range.to)
  const q = params.toString()
  return req<MonitorDashboard>(`/dashboard${q ? "?" + q : ""}`)
}

export async function fetchTimeseries(opts: {
  field: "funnel" | "keyword"
  from?: string | null
  to?: string | null
  stage_id?: string
  keyword?: string
  limit?: number
}): Promise<{ field: string; points: TimeseriesFunnelPoint[] | TimeseriesKeywordPoint[] }> {
  const params = new URLSearchParams()
  params.set("field", opts.field)
  if (opts.from) params.set("from", opts.from)
  if (opts.to) params.set("to", opts.to)
  if (opts.stage_id) params.set("stage_id", opts.stage_id)
  if (opts.keyword) params.set("keyword", opts.keyword)
  if (opts.limit) params.set("limit", String(opts.limit))
  return req(`/timeseries?${params.toString()}`)
}

export async function fetchCompare(opts: {
  fromA?: string | null
  toA?: string | null
  fromB?: string | null
  toB?: string | null
}): Promise<CompareResponse> {
  const params = new URLSearchParams()
  if (opts.fromA) params.set("fromA", opts.fromA)
  if (opts.toA) params.set("toA", opts.toA)
  if (opts.fromB) params.set("fromB", opts.fromB)
  if (opts.toB) params.set("toB", opts.toB)
  const q = params.toString()
  return req<CompareResponse>(`/compare${q ? "?" + q : ""}`)
}

export async function fetchBatchDetail(batchId: string): Promise<BatchDetail> {
  return req<BatchDetail>(`/batches/${encodeURIComponent(batchId)}`)
}

export async function pingMonitor(): Promise<{ ok: boolean; server_time: string }> {
  return req(`/ping`)
}
