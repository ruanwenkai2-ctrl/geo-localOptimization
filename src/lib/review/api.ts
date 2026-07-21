// 审核系统 API client,鉴权自动附加 Bearer token
import { getToken, setToken, setCurrentUser } from "./token"
import type {
  Article,
  ArticleBlock,
  ArticleDetail,
  AuthUser,
  RevisionDetail,
  TimelineEvent,
} from "./types"

const BASE = "/api"

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init.headers as Record<string, string>) || {}),
  }
  if (token) headers["Authorization"] = `Bearer ${token}`
  const res = await fetch(BASE + path, { ...init, headers })
  if (res.status === 401) {
    // 会话失效时静默清 token,让 UI 重新引导登录
    setToken(null)
    setCurrentUser(null)
    const text = await res.text().catch(() => "")
    throw new Error(text ? tryExtractError(text) : "未登录或会话已失效")
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(tryExtractError(text) || `请求失败 (${res.status})`)
  }
  const ct = res.headers.get("content-type") || ""
  if (!ct.includes("application/json")) {
    throw new Error("接口返回非 JSON(可能是 dev server 代理未生效)")
  }
  return res.json() as Promise<T>
}

function tryExtractError(text: string): string {
  try {
    const j = JSON.parse(text)
    return j.error || text.slice(0, 200)
  } catch {
    return text.slice(0, 200)
  }
}

export interface LoginResponse {
  token: string
  expiresAt: string
  user: AuthUser
}

export async function login(username: string, password: string): Promise<LoginResponse> {
  return request<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  })
}

export async function logout(): Promise<void> {
  try {
    await request<{ ok: true }>("/auth/logout", { method: "POST" })
  } finally {
    setToken(null)
    setCurrentUser(null)
  }
}

export async function fetchMe(): Promise<{ user: AuthUser }> {
  return request<{ user: AuthUser }>("/auth/me")
}

export interface Paged<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
}

export async function listArticles(
  opts: { status?: string; page?: number; pageSize?: number } = {}
): Promise<Paged<Article>> {
  const params = new URLSearchParams()
  if (opts.status) params.set("status", opts.status)
  params.set("page", String(opts.page ?? 1))
  params.set("pageSize", String(opts.pageSize ?? 10))
  return request<Paged<Article>>(`/articles?${params.toString()}`)
}

export async function fetchArticle(id: number): Promise<ArticleDetail> {
  return request<ArticleDetail>(`/articles/${id}`)
}

// 写入不需要登录(GEOWriter 通过前端匿名调用),但接口仍返回 id
export async function createArticle(payload: {
  title: string
  summary: string
  contentBlocks: ArticleBlock[]
  keywords?: string
  style?: string
  angle?: string
  sourceFileIds?: number[]
  createdBy?: string
}): Promise<{ id: number }> {
  return request<{ id: number }>("/articles", {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function reviewArticle(
  id: number,
  payload: { action: "approve" | "reject"; comment: string }
): Promise<{ ok: true; status: string; isValid: boolean }> {
  return request<{ ok: true; status: string; isValid: boolean }>(`/articles/${id}/review`, {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

// 触发 AI 修改:前端已用 LLM 生成好新版本 blocks,后端负责入库 + 留痕
export async function reviseArticle(
  id: number,
  payload: {
    title: string
    summary: string
    contentBlocks: ArticleBlock[]
    keywords?: string[]
    comment: string
    changesSummary?: string
  }
): Promise<{ ok: true; revisionId: number; revisionNo: number; status: string }> {
  return request(`/articles/${id}/revise`, {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function fetchTimeline(id: number): Promise<{ events: TimelineEvent[] }> {
  return request<{ events: TimelineEvent[] }>(`/articles/${id}/timeline`)
}

export async function fetchRevision(
  articleId: number,
  revisionId: number
): Promise<{ revision: RevisionDetail }> {
  return request<{ revision: RevisionDetail }>(`/articles/${articleId}/revisions/${revisionId}`)
}

export async function articleStatsSummary(): Promise<{ stat: Record<string, number> }> {
  return request<{ stat: Record<string, number> }>("/articles/stats/summary")
}

// --- 文章知识库(article_kb) ---
export interface ArticleKbEnabled {
  enabled: boolean
  id?: number
  is_active?: 0 | 1
  created_at?: string
}

export async function checkArticleKbEnabled(articleId: number): Promise<ArticleKbEnabled> {
  return request<ArticleKbEnabled>(`/article-kb/by-article/${articleId}`)
}

export async function enableArticleForKB(
  articleId: number
): Promise<{ id: number; rehydrated: boolean }> {
  return request<{ id: number; rehydrated: boolean }>(`/article-kb`, {
    method: "POST",
    body: JSON.stringify({ articleId }),
  })
}

// 文章知识库 —— 需要审核账号登录的写操作
export async function restoreArticleKb(id: number): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/article-kb/${id}/restore`, { method: "POST" })
}

export async function softDeleteArticleKb(id: number): Promise<{ ok: true; mode: "soft" }> {
  return request<{ ok: true; mode: "soft" }>(`/article-kb/${id}`, { method: "DELETE" })
}
