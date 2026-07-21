// 持久化客户端:与 server/ 提供的 /api 通信
// 后端在 npm run server 启动后监听 4000;rspack devServer 已代理 /api

export interface OptimizationRecordRow {
  id: number
  source_url: string
  input_mode: "url" | "manual"
  original_title: string
  optimized_title: string
  keywords: string
  ai_provider: string
  use_ai: 0 | 1
  original_score: number | null
  optimized_score: number | null
  delta_score: number | null
  completeness: number | null
  richness: number | null
  freshness: number | null
  authority: number | null
  compatibility: number | null
  ai_readability: number | null
  created_at: string
  updated_at: string
}

export interface OptimizationBlock {
  value: unknown
  version: number
  updatedAt: string
}

export interface FeedbackRow {
  id: number
  effect_rating: number | null
  effect_note: string
  use_for_training: 0 | 1
  created_at: string
}

export interface RecordDetail {
  record: OptimizationRecordRow
  blocks: Record<string, OptimizationBlock>
  feedbacks: FeedbackRow[]
}

export interface StatsResponse {
  total: number
  avgDelta: number
  maxScore: number
}

const BASE = "/api"

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(`API ${path} 失败 (${res.status}): ${text.slice(0, 200)}`)
  }
  const ct = res.headers.get("content-type") || ""
  if (!ct.includes("application/json")) {
    // dev server 未代理时,SPA fallback 会返回 index.html — 显式抛出而不是静默
    throw new Error(
      `API ${path} 返回的不是 JSON(可能是前端代理未生效)。请确认后端已启动 (npm run server) 并重启 dev server 以加载 /api 代理配置。`
    )
  }
  return res.json() as Promise<T>
}

// --- 健康检查 ---
// 校验必须返回 JSON 且 ok=true;dev server 未代理时会回退到 index.html(200 + HTML),
// 若只判 res.ok 会得到"假连通"的结论,后续所有 fetch 都会拿到 HTML 静默失败
export async function isServerReachable(): Promise<boolean> {
  try {
    const res = await fetch(BASE + "/health", { signal: AbortSignal.timeout(4000) })
    if (!res.ok) return false
    const ct = res.headers.get("content-type") || ""
    if (!ct.includes("application/json")) return false
    const data = await res.json().catch(() => null)
    return Boolean(data && data.ok === true)
  } catch {
    return false
  }
}

// --- records ---
export interface CreateRecordPayload {
  sourceUrl: string
  inputMode: "url" | "manual"
  originalTitle: string
  optimizedTitle: string
  keywords: string
  aiProvider?: string
  useAI: boolean
  originalScore: number | null
  optimizedScore: number | null
  completeness: number | null
  richness: number | null
  freshness: number | null
  authority: number | null
  compatibility: number | null
  aiReadability: number | null
  blocks: Record<string, unknown>
}

export async function createRecord(payload: CreateRecordPayload): Promise<{ id: number }> {
  return request("/records", { method: "POST", body: JSON.stringify(payload) })
}

export interface PatchRecordPayload {
  optimizedTitle?: string
  optimizedScore?: number | null
  originalScore?: number | null
  completeness?: number | null
  richness?: number | null
  freshness?: number | null
  authority?: number | null
  compatibility?: number | null
  aiReadability?: number | null
}

export async function patchRecord(id: number, payload: PatchRecordPayload): Promise<{ ok: true }> {
  return request(`/records/${id}`, { method: "PATCH", body: JSON.stringify(payload) })
}

export async function upsertBlock(id: number, kind: string, payload: unknown): Promise<{ ok: true }> {
  return request(`/records/${id}/blocks/${encodeURIComponent(kind)}`, {
    method: "PUT",
    body: JSON.stringify({ payload }),
  })
}

export async function listRecords(limit = 50, offset = 0): Promise<{ items: OptimizationRecordRow[] }> {
  return request(`/records?limit=${limit}&offset=${offset}`)
}

export async function getRecord(id: number): Promise<RecordDetail> {
  return request(`/records/${id}`)
}

export async function getStats(): Promise<StatsResponse> {
  return request(`/records/stats`)
}

export async function addFeedback(
  id: number,
  payload: { effectNote: string; effectRating?: number | null; useForTraining?: boolean }
): Promise<{ id: number }> {
  return request(`/records/${id}/feedbacks`, { method: "POST", body: JSON.stringify(payload) })
}

export async function listFeedbacks(id: number): Promise<{ items: FeedbackRow[] }> {
  return request(`/records/${id}/feedbacks`)
}

export async function deleteRecord(id: number, opts?: { hard?: boolean }): Promise<{ ok: true }> {
  const q = opts?.hard ? "?hard=1" : ""
  return request(`/records/${id}${q}`, { method: "DELETE" })
}

// 清空全部(默认软删;hard=true 物理删除)
export async function deleteAllRecords(
  opts?: { hard?: boolean }
): Promise<{ ok: true; mode: "soft" | "hard"; affected: number }> {
  const q = opts?.hard ? "?hard=1" : ""
  return request(`/records/__all__${q}`, { method: "DELETE" })
}

// ============================================================================
// 知识库(用户上传的品牌手册 / 优化偏好 / 行业术语等,注入到优化提示词)
// ============================================================================

export interface KnowledgeFileRow {
  id: number
  original_name: string
  file_ext: string
  size_bytes: number
  char_count: number
  chunk_count: number
  is_active: 0 | 1
  is_deleted: 0 | 1
  note: string
  created_at: string
  updated_at: string
}

export interface KnowledgeChunkRow {
  id: number
  seq: number
  heading: string
  content: string
  char_count: number
  tags: string
  created_at: string
}

export interface ActiveKnowledge {
  count: number
  files: Array<{ id: number; name: string }>
  combined: string
}

export async function listKnowledge(): Promise<{ items: KnowledgeFileRow[] }> {
  return request(`/knowledge`)
}

export async function getActiveKnowledge(): Promise<ActiveKnowledge> {
  return request(`/knowledge/active`)
}

// 按 fileIds 拿定向合并文本(优化前调用)
export async function getKnowledgeForOptimize(fileIds: number[]): Promise<ActiveKnowledge> {
  return request(`/knowledge/for-optimize`, {
    method: "POST",
    body: JSON.stringify({ fileIds }),
  })
}

export async function listKnowledgeChunks(
  id: number
): Promise<{ file: { id: number; original_name: string }; chunks: KnowledgeChunkRow[] }> {
  return request(`/knowledge/${id}/chunks`)
}

export async function patchKnowledge(
  id: number,
  payload: { isActive?: boolean; note?: string }
): Promise<{ ok: true }> {
  return request(`/knowledge/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
}

// 逻辑删除;hard=true 时强制删除(级联 chunks + 删磁盘文件)
export async function deleteKnowledge(
  id: number,
  opts?: { hard?: boolean }
): Promise<{ ok: true; mode: "soft" | "hard" }> {
  const q = opts?.hard ? "?hard=1" : ""
  return request(`/knowledge/${id}${q}`, { method: "DELETE" })
}

// 仅解析文件返回纯文本(不入库),用于前端拿 .docx 内容送 AI 拆分
export async function parseKnowledgeFile(
  file: File
): Promise<{
  originalName: string
  fileExt: string
  mimeType: string
  sizeBytes: number
  text: string
  charCount: number
}> {
  const form = new FormData()
  form.append("file", file)
  const res = await fetch(BASE + "/knowledge/parse", { method: "POST", body: form })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(`解析失败 (${res.status}): ${text.slice(0, 300)}`)
  }
  return res.json()
}

// 上传:走 multipart/form-data,不能复用 request()
// chunks 参数存在时会作为 chunksJson form 字段发给后端,后端优先使用它;
// 若解析或 AI 拆分失败,前端可以不传 chunks,后端会本地兜底拆分
export async function uploadKnowledge(
  file: File,
  opts?: { note?: string; chunks?: Array<{ heading: string; content: string; tags?: string[] }> }
): Promise<{ id: number; chunkCount: number; chunkSource?: "ai" | "local" }> {
  const form = new FormData()
  form.append("file", file)
  if (opts?.note) form.append("note", opts.note)
  if (opts?.chunks && opts.chunks.length > 0) {
    form.append("chunksJson", JSON.stringify(opts.chunks))
  }
  const res = await fetch(BASE + "/knowledge/upload", { method: "POST", body: form })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(`上传失败 (${res.status}): ${text.slice(0, 300)}`)
  }
  const ct = res.headers.get("content-type") || ""
  if (!ct.includes("application/json")) {
    throw new Error("上传返回的不是 JSON,前端代理可能未生效,请重启 dev server")
  }
  return res.json()
}

// 一次性:让后端修复历史已入库文件名的 latin1 乱码
export async function fixKnowledgeNames(): Promise<{
  ok: true
  fixed: number
  changes: Array<{ id: number; before: string; after: string }>
}> {
  return request(`/knowledge/fix-names`, { method: "POST" })
}

// --- 文章知识库(article_kb):GEOWriter 用 ---
export interface ArticleKbRow {
  id: number
  source_article_id: number
  title: string
  summary: string
  keywords: string
  char_count: number
  is_active: 0 | 1
  added_by: string
  created_at: string
  updated_at: string
}

export interface ArticleKbForOptimize {
  count: number
  articles: Array<{ id: number; title: string }>
  combined: string
}

export async function listArticleKb(
  page = 1,
  pageSize = 100
): Promise<{ items: ArticleKbRow[]; page: number; pageSize: number; total: number }> {
  return request(`/article-kb?page=${page}&pageSize=${pageSize}`)
}

export async function getArticleKbForOptimize(ids: number[]): Promise<ArticleKbForOptimize> {
  return request(`/article-kb/for-optimize`, {
    method: "POST",
    body: JSON.stringify({ ids }),
  })
}

// --- 文章知识库:详情 / 垃圾桶 / 日志 / 删除 / 恢复 ---

// 复用 review 的 ArticleBlock 类型(结构一致);为了避免循环依赖用本地宽松定义
export interface ArticleKbDetail extends ArticleKbRow {
  is_deleted: 0 | 1
  deleted_at: string | null
  content_blocks: Array<
    | { type: "text"; content: string; heading?: string }
    | { type: "image"; imagePrompt: string; alt: string; caption?: string; imageUrl?: string }
  >
  source_article_id: number
}

export async function getArticleKbDetail(id: number): Promise<{ item: ArticleKbDetail }> {
  return request(`/article-kb/${id}`)
}

export interface ArticleKbTrashRow extends ArticleKbRow {
  deleted_at: string
}

export async function listArticleKbTrash(
  page = 1,
  pageSize = 50
): Promise<{ items: ArticleKbTrashRow[]; page: number; pageSize: number; total: number }> {
  return request(`/article-kb/trash?page=${page}&pageSize=${pageSize}`)
}

// 注:恢复 / 删除都需要审核账号鉴权,前端走 @/lib/review 的 restoreArticleKb / softDeleteArticleKb

export interface ArticleKbLogEvent {
  kind: "create" | "revision" | "review" | "kb_enable" | "kb_delete"
  at: string
  title: string
  detail: string
  payload: Record<string, unknown>
}

export async function fetchArticleKbLogs(id: number): Promise<{
  kb: {
    id: number
    source_article_id: number
    title: string
    added_by: string
    created_at: string
    is_deleted: number
  }
  events: ArticleKbLogEvent[]
}> {
  return request(`/article-kb/${id}/logs`)
}
