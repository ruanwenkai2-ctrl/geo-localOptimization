"use client"

// 审核系统页面 /review
// 结构:未登录 → LoginView;已登录 → ReviewDashboard(根据角色渲染)
// - 审核意见框旁边有"AI 修改"按钮:调 LLM 生成新版本 → 版本对比 Dialog → 确认后入库
// - 详情有"版本"tab 列全部版本 + "流程日志"按钮打开时间线 Dialog

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Loader2,
  LogOut,
  Shield,
  Scale,
  Eye,
  CheckCircle2,
  XCircle,
  AlertCircle,
  LogIn,
  Newspaper,
  History,
  RefreshCw,
  Sparkles,
  GitCommit,
  GitBranch,
  ArrowRight,
  FileEdit,
  ClipboardList,
  X,
  BookOpenCheck,
  BookMarked,
  Trash2,
} from "lucide-react"
import {
  fetchArticle,
  fetchMe,
  fetchRevision,
  fetchTimeline,
  getCurrentUser,
  getToken,
  listArticles,
  login,
  logout,
  reviewArticle,
  reviseArticle,
  setCurrentUser,
  setToken,
  checkArticleKbEnabled,
  enableArticleForKB,
  softDeleteArticleKb,
  STATUS_LABELS,
  STATUS_STYLES,
  ROLE_LABELS,
  type Article,
  type ArticleDetail,
  type ArticleStatus,
  type AuthUser,
  type RevisionDetail,
  type RevisionSummary,
  type ReviewLog,
  type TimelineEvent,
  type UserRole,
} from "@/lib/review"
import { reviseArticleWithAI, type ArticleBlock } from "@/lib/geo"
import { getKnowledgeForOptimize } from "@/lib/geo/db-client"
import { ArticlePreview } from "@/components/review/ArticlePreview"
import { Pagination } from "@/components/review/Pagination"

function defaultStatusFor(role: UserRole): ArticleStatus | "all" {
  if (role === "medical") return "pending"
  if (role === "legal") return "medical_approved"
  if (role === "pr") return "legal_approved"
  return "all"
}

function tabsFor(role: UserRole): Array<{ key: ArticleStatus | "all"; label: string }> {
  if (role === "medical") {
    return [
      { key: "pending", label: "待一审" },
      { key: "medical_approved", label: "已一审通过" },
      { key: "medical_rejected", label: "已一审拒绝" },
      { key: "all", label: "全部可见" },
    ]
  }
  if (role === "legal") {
    return [
      { key: "medical_approved", label: "待二审" },
      { key: "legal_approved", label: "已二审通过" },
      { key: "legal_rejected", label: "已二审拒绝" },
      { key: "all", label: "全部可见" },
    ]
  }
  return [
    { key: "legal_approved", label: "有效文章" },
    { key: "medical_approved", label: "一审通过" },
    { key: "all", label: "全部可见" },
  ]
}

function roleIcon(role: UserRole) {
  if (role === "medical") return <Shield className="w-4 h-4" />
  if (role === "legal") return <Scale className="w-4 h-4" />
  return <Eye className="w-4 h-4" />
}

// --- 入口 ---
export default function ReviewPage() {
  const [user, setUser] = useState<AuthUser | null>(getCurrentUser())
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    const token = getToken()
    if (!token || !user) {
      setChecking(false)
      return
    }
    fetchMe()
      .then((r) => {
        setUser(r.user)
        setCurrentUser(r.user)
      })
      .catch(() => {
        setToken(null)
        setCurrentUser(null)
        setUser(null)
      })
      .finally(() => setChecking(false))
  }, [])

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    )
  }

  if (!user) {
    return (
      <LoginView
        onLoggedIn={(u, token) => {
          setToken(token)
          setCurrentUser(u)
          setUser(u)
        }}
      />
    )
  }

  return (
    <ReviewDashboard
      user={user}
      onLogout={async () => {
        try {
          await logout()
        } catch {
          // ignore
        }
        setUser(null)
      }}
    />
  )
}

// --- 登录页 ---
function LoginView({ onLoggedIn }: { onLoggedIn: (u: AuthUser, token: string) => void }) {
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username || !password) {
      setError("请输入用户名和密码")
      return
    }
    setError(null)
    setLoading(true)
    try {
      const r = await login(username, password)
      onLoggedIn(r.user, r.token)
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-2xl">
            <Newspaper className="w-6 h-6 text-purple-600" />
            文章审核系统
          </CardTitle>
          <CardDescription>请使用医学 / 法务 / PR 账号登录</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">用户名</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg bg-background"
                autoFocus
                autoComplete="username"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">密码</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border rounded-lg bg-background"
                autoComplete="current-password"
              />
            </div>
            {error && (
              <div className="flex items-center gap-2 p-2 bg-red-50 border border-red-200 rounded text-red-600 text-sm">
                <AlertCircle className="w-4 h-4" />
                {error}
              </div>
            )}
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4 mr-2" />
              )}
              登录
            </Button>
          </form>
          <div className="mt-6 pt-4 border-t text-xs text-gray-500 leading-relaxed">
            <div className="font-medium text-gray-600 mb-1">默认账号(仅用于本地测试):</div>
            <div>doctor / doctor123 — 医学(一审)</div>
            <div>lawyer / lawyer123 — 法务(二审)</div>
            <div>pr / pr123 — PR(只读)</div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// --- 主 Dashboard ---
const PAGE_SIZE = 10

function ReviewDashboard({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [tab, setTab] = useState<ArticleStatus | "all">(defaultStatusFor(user.role))
  const [items, setItems] = useState<Article[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [openArticleId, setOpenArticleId] = useState<number | null>(null)
  // KB 逻辑删除:PR / admin 才可以点
  const [deleteArticle, setDeleteArticle] = useState<Article | null>(null)

  const tabs = useMemo(() => tabsFor(user.role), [user.role])

  const refresh = useCallback(
    async (nextPage: number = 1) => {
      setLoading(true)
      setError(null)
      try {
        const status = tab === "all" ? undefined : tab
        const r = await listArticles({ status, page: nextPage, pageSize: PAGE_SIZE })
        setItems(r.items)
        setPage(r.page)
        setTotal(r.total)
      } catch (err) {
        setError(err instanceof Error ? err.message : "加载失败")
      } finally {
        setLoading(false)
      }
    },
    [tab]
  )

  // tab 变化时,回到第 1 页并拉取
  useEffect(() => {
    refresh(1)
  }, [refresh])

  const canReview = user.role === "medical" || user.role === "legal"
  const canDeleteKb = user.role === "pr" || user.role === "admin"

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-6xl mx-auto flex items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <Newspaper className="w-6 h-6 text-purple-600" />
            <div>
              <div className="font-bold text-gray-900">文章审核系统</div>
              <div className="text-xs text-gray-500">两级审核 · 医学 → 法务 · 支持 AI 修改</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 px-3 py-1 bg-purple-50 border border-purple-200 rounded-full text-sm">
              {roleIcon(user.role)}
              <span className="font-medium text-purple-700">{user.displayName}</span>
              <span className="text-xs text-purple-500">· {ROLE_LABELS[user.role]}</span>
            </div>
            <Button variant="outline" size="sm" onClick={onLogout}>
              <LogOut className="w-4 h-4 mr-1" />
              登出
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex flex-wrap gap-2">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`px-4 py-2 rounded-lg text-sm font-medium border transition ${
                  tab === t.key
                    ? "bg-purple-600 text-white border-purple-600"
                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={() => refresh(page)} disabled={loading}>
            {loading ? (
              <Loader2 className="w-4 h-4 mr-1 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4 mr-1" />
            )}
            刷新
          </Button>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        {loading ? (
          <div className="py-16 text-center">
            <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500" />
          </div>
        ) : items.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-gray-500">
              <Newspaper className="w-12 h-12 mx-auto mb-2 opacity-40" />
              <div>当前分类下暂无文章</div>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="space-y-3">
              {items.map((a) => (
                <ArticleCard
                  key={a.id}
                  article={a}
                  onOpen={() => setOpenArticleId(a.id)}
                  onDelete={canDeleteKb ? (article) => setDeleteArticle(article) : undefined}
                />
              ))}
            </div>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              onPageChange={(p) => refresh(p)}
              className="mt-4"
            />
          </>
        )}
      </main>

      <ArticleDetailDialog
        articleId={openArticleId}
        canReview={canReview}
        canDeleteKb={canDeleteKb}
        currentRole={user.role}
        onClose={() => setOpenArticleId(null)}
        onReviewed={() => {
          setOpenArticleId(null)
          // 审核后回到第 1 页(该文章状态可能已跳变,当前页可能空掉)
          refresh(1)
        }}
        onRequestDelete={(a) => setDeleteArticle(a)}
      />

      {/* KB 逻辑删除确认 */}
      <ConfirmKbDeleteDialog
        article={deleteArticle}
        onCancel={() => setDeleteArticle(null)}
        onDone={() => {
          setDeleteArticle(null)
          setOpenArticleId(null)
          refresh(page)
        }}
      />
    </div>
  )
}

// --- 列表卡片 ---
function ArticleCard({
  article,
  onOpen,
  onDelete,
}: {
  article: Article
  onOpen: () => void
  onDelete?: (a: Article) => void
}) {
  const textN = article.contentBlocks.filter((b) => b.type === "text").length
  const imgN = article.contentBlocks.filter((b) => b.type === "image").length
  return (
    <Card
      onClick={onOpen}
      className="cursor-pointer hover:shadow-md hover:border-purple-300 transition group"
    >
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-gray-900 truncate">{article.title}</div>
            {article.summary && (
              <div className="text-sm text-gray-600 line-clamp-2 mt-1">{article.summary}</div>
            )}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <StatusBadge status={article.status} />
            {onDelete && article.kbEnabled && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onDelete(article)
                }}
                className="p-1 rounded text-gray-300 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition"
                title="从文章知识库删除(逻辑删除,可在垃圾桶恢复)"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs text-gray-500 flex-wrap">
          <span>#{article.id}</span>
          {article.style && (
            <span className="px-1.5 py-0.5 bg-purple-50 text-purple-700 rounded">
              {article.style}
            </span>
          )}
          <span>
            {textN} 文本 · {imgN} 图片
          </span>
          {article.revisionCount > 1 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-50 text-blue-700 rounded">
              <GitBranch className="w-3 h-3" />
              v{article.revisionCount}
            </span>
          )}
          {article.kbEnabled && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-green-50 text-green-700 rounded">
              <BookOpenCheck className="w-3 h-3" />
              已入知识库
            </span>
          )}
          {article.keywords && <span>关键词:{article.keywords}</span>}
          <span className="ml-auto">
            {new Date(article.createdAt).toLocaleString("zh-CN", { hour12: false })}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

function StatusBadge({ status }: { status: ArticleStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium whitespace-nowrap ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  )
}

// --- 详情 Dialog ---
type DetailTab = "content"
type RightTab = "review" | "history" | "revisions"

function ArticleDetailDialog({
  articleId,
  canReview,
  canDeleteKb,
  currentRole,
  onClose,
  onReviewed,
  onRequestDelete,
}: {
  articleId: number | null
  canReview: boolean
  canDeleteKb: boolean
  currentRole: UserRole
  onClose: () => void
  onReviewed: () => void
  onRequestDelete: (a: Article) => void
}) {
  const [detail, setDetail] = useState<ArticleDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 右栏顶部子 tab(审核 / 意见历史 / 版本);切换时不 unmount 表单,填写内容会保留
  const [rightTab, setRightTab] = useState<RightTab>("review")

  // 审核输入状态提升到这一层,tab 切换 / 打开审核历史都不会丢
  const [comment, setComment] = useState("")
  const [action, setAction] = useState<"approve" | "reject" | null>(null)

  const [openRevisionId, setOpenRevisionId] = useState<number | null>(null)
  const [timelineOpen, setTimelineOpen] = useState(false)
  // 文章知识库状态:是否已启用
  const [kbEnabled, setKbEnabled] = useState<boolean | null>(null)
  const [kbBusy, setKbBusy] = useState(false)
  const [kbError, setKbError] = useState<string | null>(null)
  const [kbConfirmOpen, setKbConfirmOpen] = useState(false)

  const reload = useCallback(async () => {
    if (articleId == null) return
    setError(null)
    setLoading(true)
    try {
      const r = await fetchArticle(articleId)
      setDetail(r)
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败")
    } finally {
      setLoading(false)
    }
  }, [articleId])

  const reloadKb = useCallback(async () => {
    if (articleId == null) return
    try {
      const r = await checkArticleKbEnabled(articleId)
      setKbEnabled(r.enabled)
    } catch {
      setKbEnabled(null)
    }
  }, [articleId])

  useEffect(() => {
    if (articleId == null) return
    setDetail(null)
    setKbEnabled(null)
    setKbError(null)
    setKbConfirmOpen(false)
    setComment("")
    setAction(null)
    setRightTab("review")
    reload()
    reloadKb()
  }, [articleId, reload, reloadKb])

  const handleEnableKb = async () => {
    if (articleId == null) return
    setKbBusy(true)
    setKbError(null)
    try {
      await enableArticleForKB(articleId)
      setKbEnabled(true)
      setKbConfirmOpen(false)
    } catch (err) {
      setKbError(err instanceof Error ? err.message : "启用失败")
    } finally {
      setKbBusy(false)
    }
  }

  const canAct = canReview && detail && detail.actions.length > 0

  return (
    <>
      <Dialog open={articleId != null} onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          className="max-w-6xl w-[95vw] max-h-[92vh] p-0 gap-0 block overflow-hidden"
          hideClose
        >
          {loading || !detail ? (
            <div className="py-16 text-center">
              <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500 mb-2" />
              <div className="text-sm text-gray-500">{error || "加载中..."}</div>
            </div>
          ) : (
            <div className="flex flex-col h-[92vh] max-h-[92vh]">
              {/* Header */}
              <div className="px-6 pt-5 pb-3 border-b flex-shrink-0">
                <div className="flex items-start gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <DialogTitle className="flex items-center gap-2 flex-wrap">
                      <span>{detail.article.title}</span>
                      <StatusBadge status={detail.article.status} />
                      {detail.article.revisionCount > 1 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-xs">
                          <GitBranch className="w-3 h-3" />
                          v{detail.article.revisionCount}
                        </span>
                      )}
                    </DialogTitle>
                    <DialogDescription>
                      #{detail.article.id} · {detail.article.style || "-"} ·{" "}
                      {new Date(detail.article.createdAt).toLocaleString("zh-CN", {
                        hour12: false,
                      })}
                    </DialogDescription>
                  </div>
                  {detail.article.isValid && (
                    kbEnabled ? (
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled
                          className="border-green-300 text-green-700 bg-green-50 disabled:opacity-100"
                          title="已在文章知识库中"
                        >
                          <BookOpenCheck className="w-4 h-4 mr-1" />
                          已入知识库
                        </Button>
                        {canDeleteKb && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onRequestDelete(detail.article)}
                            className="border-red-300 text-red-600 hover:bg-red-50"
                            title="从文章知识库删除(逻辑删除,可在垃圾桶恢复)"
                          >
                            <Trash2 className="w-4 h-4 mr-1" />
                            移出知识库
                          </Button>
                        )}
                      </div>
                    ) : currentRole === "pr" || currentRole === "admin" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setKbError(null)
                          setKbConfirmOpen(true)
                        }}
                        disabled={kbBusy || kbEnabled === null}
                        className="flex-shrink-0 border-purple-300 text-purple-700 hover:bg-purple-50"
                        title="启用后文章会加入 GEOWriter 可选的知识库"
                      >
                        {kbBusy ? (
                          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                        ) : (
                          <BookMarked className="w-4 h-4 mr-1" />
                        )}
                        启用进入文章知识库
                      </Button>
                    ) : (
                      <span
                        className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-1 text-xs bg-gray-100 text-gray-500 rounded border border-gray-200"
                        title="仅 PR 角色可将文章启用进入知识库"
                      >
                        <BookMarked className="w-3.5 h-3.5" />
                        待 PR 启用
                      </span>
                    )
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setTimelineOpen(true)}
                    className="flex-shrink-0"
                  >
                    <ClipboardList className="w-4 h-4 mr-1" />
                    完整流程日志
                  </Button>
                  <Button variant="ghost" size="sm" onClick={onClose} className="flex-shrink-0">
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                {kbError && (
                  <div className="mt-2 flex items-center gap-2 p-2 bg-red-50 border border-red-200 rounded text-red-600 text-xs">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {kbError}
                  </div>
                )}
              </div>

              {/* Body:左内容(独立滚动)+ 右审核面板 */}
              <div className="flex-1 min-h-0 grid md:grid-cols-[minmax(0,1fr)_400px] gap-0">
                {/* 左栏:只展示当前全文 */}
                <div className="flex flex-col min-w-0 border-r border-gray-200 min-h-0">
                  <div className="flex items-center gap-1 border-b px-6 py-2 flex-shrink-0 text-sm font-medium text-gray-700">
                    <FileEdit className="w-4 h-4 text-gray-500" />
                    当前全文(v{detail.article.revisionCount})
                  </div>
                  <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
                    <ArticlePreview
                      title={detail.article.title}
                      summary={detail.article.summary}
                      blocks={detail.article.contentBlocks}
                    />
                  </div>
                </div>

                {/* 右栏:审核操作 / 审核意见 / 版本 子 tab */}
                <div className="flex flex-col bg-slate-50 min-w-0 min-h-0">
                  <div className="flex gap-1 border-b bg-white flex-shrink-0 overflow-x-auto">
                    {canAct && (
                      <RightTabButton
                        active={rightTab === "review"}
                        onClick={() => setRightTab("review")}
                        label="进行审核"
                      />
                    )}
                    <RightTabButton
                      active={rightTab === "history"}
                      onClick={() => setRightTab("history")}
                      label={`审核意见 (${detail.reviews.length})`}
                    />
                    <RightTabButton
                      active={rightTab === "revisions"}
                      onClick={() => setRightTab("revisions")}
                      label={`版本 (${detail.revisions.length})`}
                    />
                  </div>

                  {/* 表单永远挂在 DOM 上,切 tab 只改 hidden,输入内容不会丢 */}
                  {canAct && (
                    <div className={`flex-1 min-h-0 flex-col ${rightTab === "review" ? "flex" : "hidden"}`}>
                      <ReviewFormWithAI
                        articleId={detail.article.id}
                        currentBlocks={detail.article.contentBlocks}
                        currentTitle={detail.article.title}
                        currentSummary={detail.article.summary}
                        currentRole={currentRole}
                        actions={detail.actions}
                        sourceFileIds={detail.article.sourceFileIds}
                        comment={comment}
                        onCommentChange={setComment}
                        action={action}
                        onActionChange={setAction}
                        onSubmitted={() => onReviewed()}
                      />
                    </div>
                  )}
                  {!canAct && rightTab === "review" && (
                    <div className="flex-1 min-h-0 flex flex-col">
                      <ReadOnlySidePanel
                        role={currentRole}
                        status={detail.article.status}
                        reviewsCount={detail.reviews.length}
                      />
                    </div>
                  )}

                  <div className={`flex-1 min-h-0 overflow-y-auto p-4 ${rightTab === "history" ? "block" : "hidden"}`}>
                    <ReviewHistory reviews={detail.reviews} />
                  </div>

                  <div className={`flex-1 min-h-0 overflow-y-auto p-4 ${rightTab === "revisions" ? "block" : "hidden"}`}>
                    <RevisionsTab
                      revisions={detail.revisions}
                      currentRevisionId={detail.article.currentRevisionId}
                      onOpenRevision={(id) => setOpenRevisionId(id)}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 版本预览 */}
      <RevisionPreviewDialog
        articleId={articleId}
        revisionId={openRevisionId}
        onClose={() => setOpenRevisionId(null)}
      />

      {/* 时间线 */}
      <TimelineDialog
        articleId={timelineOpen ? articleId : null}
        onClose={() => setTimelineOpen(false)}
        onOpenRevision={(id) => setOpenRevisionId(id)}
      />

      {/* 启用进入文章知识库 · 确认 Dialog */}
      <Dialog
        open={kbConfirmOpen}
        onOpenChange={(open) => {
          if (!kbBusy) setKbConfirmOpen(open)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookMarked className="w-5 h-5 text-purple-600" />
              启用进入文章知识库
            </DialogTitle>
            <DialogDescription>
              启用后,此文章当前版本会被复制到「文章知识库」,可在 GEOWriter 生成新文章时勾选引用。
            </DialogDescription>
          </DialogHeader>
          <div className="text-sm text-gray-700 space-y-2 py-2">
            <div className="p-3 bg-purple-50 border border-purple-200 rounded text-xs space-y-1">
              <div>
                <span className="text-gray-500">文章:</span>
                <span className="font-medium ml-1">{detail?.article?.title ?? "-"}</span>
              </div>
              <div>
                <span className="text-gray-500">版本:</span>
                v{detail?.article?.revisionCount ?? 1}
              </div>
              <div>
                <span className="text-gray-500">状态:</span>二审通过(有效)
              </div>
            </div>
            <ul className="text-xs text-gray-500 space-y-0.5 pl-4 list-disc">
              <li>启用不会改变文章审核状态,可随时在知识库停用 / 删除</li>
              <li>后续文章修订不会自动同步到知识库,需再次启用刷新快照</li>
            </ul>
            {kbError && (
              <div className="flex items-start gap-2 p-2 bg-red-50 border border-red-200 rounded text-red-600 text-xs">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span className="whitespace-pre-wrap">{kbError}</span>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setKbConfirmOpen(false)}
              disabled={kbBusy}
            >
              取消
            </Button>
            <Button
              onClick={handleEnableKb}
              disabled={kbBusy}
              className="bg-purple-600 hover:bg-purple-700 text-white"
            >
              {kbBusy ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <BookOpenCheck className="w-4 h-4 mr-2" />
              )}
              确认启用
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function TabButton({
  active,
  onClick,
  label,
}: {
  active: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-2 text-sm border-b-2 transition whitespace-nowrap ${
        active
          ? "border-purple-600 text-purple-700 font-medium"
          : "border-transparent text-gray-500 hover:text-gray-700"
      }`}
    >
      {label}
    </button>
  )
}

// 右栏小号 tab(横条紧凑样式)
function RightTabButton({
  active,
  onClick,
  label,
}: {
  active: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 px-2 py-2 text-xs border-b-2 transition whitespace-nowrap ${
        active
          ? "border-purple-600 text-purple-700 font-medium bg-purple-50/40"
          : "border-transparent text-gray-500 hover:text-gray-700"
      }`}
    >
      {label}
    </button>
  )
}

// --- 审核历史 ---
function ReviewHistory({ reviews }: { reviews: ReviewLog[] }) {
  if (reviews.length === 0) {
    return <div className="text-center text-gray-500 py-8 text-sm">暂无审核记录</div>
  }
  return (
    <ol className="relative border-l-2 border-purple-200 ml-3 space-y-4 py-2">
      {reviews.map((r) => (
        <li key={r.id} className="ml-4">
          <div className="absolute -left-[9px] w-4 h-4 rounded-full border-2 border-white shadow-sm bg-purple-500" />
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-sm font-medium">
              {r.stage === "medical" ? "医学一审" : "法务二审"}
            </span>
            {actionBadge(r.action)}
            <span className="text-xs text-gray-500">
              by {r.reviewer_name || r.reviewer_username}
            </span>
            <span className="text-xs text-gray-400 ml-auto">
              {new Date(r.created_at).toLocaleString("zh-CN", { hour12: false })}
            </span>
          </div>
          <div className="text-xs text-gray-500 mb-1">
            {STATUS_LABELS[r.from_status]} → {STATUS_LABELS[r.to_status]}
            {r.triggered_revision_id != null && (
              <span className="ml-2 text-blue-600">
                · 触发新版本 #{r.triggered_revision_id}
              </span>
            )}
          </div>
          <div className="text-sm text-gray-800 whitespace-pre-wrap p-2 bg-gray-50 rounded">
            {r.comment}
          </div>
        </li>
      ))}
    </ol>
  )
}

function actionBadge(action: "approve" | "reject" | "revise") {
  if (action === "approve") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-100 text-green-700 rounded text-xs">
        <CheckCircle2 className="w-3 h-3" />
        通过
      </span>
    )
  }
  if (action === "reject") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-100 text-red-700 rounded text-xs">
        <XCircle className="w-3 h-3" />
        拒绝
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs">
      <Sparkles className="w-3 h-3" />
      AI 修改
    </span>
  )
}

// --- 版本 Tab ---
function RevisionsTab({
  revisions,
  currentRevisionId,
  onOpenRevision,
}: {
  revisions: RevisionSummary[]
  currentRevisionId: number | null
  onOpenRevision: (id: number) => void
}) {
  if (revisions.length === 0) {
    return <div className="text-center text-gray-500 py-8 text-sm">无版本记录</div>
  }
  return (
    <div className="space-y-2 py-2">
      <div className="text-xs text-gray-500 mb-2">点击版本查看当时的完整内容</div>
      {revisions.map((r) => (
        <button
          key={r.id}
          onClick={() => onOpenRevision(r.id)}
          className={`w-full text-left border rounded-lg p-3 hover:border-purple-400 hover:bg-purple-50 transition ${
            r.id === currentRevisionId ? "border-purple-500 bg-purple-50/60" : "border-gray-200"
          }`}
        >
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs font-medium">
              <GitCommit className="w-3 h-3" />v{r.revisionNo}
            </span>
            <span className="text-xs px-1.5 py-0.5 bg-gray-100 text-gray-700 rounded">
              {r.reason === "initial"
                ? "初始"
                : r.reason === "ai_revise"
                ? "AI 修改"
                : "手动编辑"}
            </span>
            {r.id === currentRevisionId && (
              <span className="text-xs px-1.5 py-0.5 bg-green-100 text-green-700 rounded">
                当前
              </span>
            )}
            <span className="text-xs text-gray-500 ml-auto">
              {r.createdByName || r.createdBy} ·{" "}
              {new Date(r.createdAt).toLocaleString("zh-CN", { hour12: false })}
            </span>
          </div>
          {r.reasonComment && (
            <div className="text-sm text-gray-700 whitespace-pre-wrap line-clamp-3 mt-1">
              {r.reasonComment}
            </div>
          )}
        </button>
      ))}
    </div>
  )
}

// --- 审核表单(带 AI 修改按钮) ---
// --- 只读侧栏(PR 角色 / 或当前状态该用户不能操作)---
function ReadOnlySidePanel({
  role,
  status,
  reviewsCount,
}: {
  role: UserRole
  status: ArticleStatus
  reviewsCount: number
}) {
  const isPr = role === "pr"
  return (
    <div className="flex flex-col h-full w-full min-h-0">
      <div className="p-4 border-b bg-white flex-shrink-0">
        <div className="p-3 bg-slate-100 border border-slate-200 rounded-lg text-sm text-slate-700">
          <div className="font-medium mb-1 flex items-center gap-1.5">
            <Eye className="w-4 h-4" />
            只读视图
          </div>
          <div className="text-xs">
            {isPr
              ? "PR 账号只能查看已完成一/二审的文章,无审核权限"
              : `当前文章状态为 ${STATUS_LABELS[status]},你的角色暂无可执行动作`}
          </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 text-sm text-gray-600 space-y-2">
        <div>已收到 <strong>{reviewsCount}</strong> 条审核意见,请点击左侧"审核意见" tab 查看。</div>
        <div>点击顶部"完整流程日志"可查看文章的入库、每次修改、每次审核的时间线。</div>
      </div>
    </div>
  )
}

interface ReviewFormWithAIProps {
  articleId: number
  currentBlocks: ArticleBlock[]
  currentTitle: string
  currentSummary: string
  currentRole: UserRole
  actions: Array<"approve" | "reject">
  sourceFileIds: number[]
  // 意见 / 动作受控自外层,tab 切换不丢
  comment: string
  onCommentChange: (v: string) => void
  action: "approve" | "reject" | null
  onActionChange: (v: "approve" | "reject" | null) => void
  onSubmitted: () => void
}

function ReviewFormWithAI({
  articleId,
  currentBlocks,
  currentTitle,
  currentSummary,
  currentRole,
  actions,
  sourceFileIds,
  comment,
  onCommentChange,
  action,
  onActionChange,
  onSubmitted,
}: ReviewFormWithAIProps) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // AI 修改流程状态
  const [aiWorking, setAiWorking] = useState(false)
  const [aiResult, setAiResult] = useState<{
    title: string
    summary: string
    blocks: ArticleBlock[]
    keywords: string[]
    changesSummary: string
  } | null>(null)
  const [aiComment, setAiComment] = useState("")
  const [confirmingSave, setConfirmingSave] = useState(false)

  const stageLabel = currentRole === "medical" ? "医学一审" : "法务二审"
  const focusHint =
    currentRole === "medical"
      ? "重点校验:临床数据、专业术语、疗效表述是否严谨、是否存在夸大或误导"
      : "重点校验:是否触及广告法、医疗器械宣传法规,是否含未经授权的品牌名、是否包含禁用词"

  const submitReview = async () => {
    if (!action) return
    if (!comment.trim()) {
      setError("请填写审核意见")
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await reviewArticle(articleId, { action, comment: comment.trim() })
      onSubmitted()
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失败")
    } finally {
      setSubmitting(false)
    }
  }

  const runAI = async () => {
    if (!comment.trim()) {
      setError("请先在上方填写修改意见,AI 会依据这段意见改写文章")
      return
    }
    setError(null)
    setAiWorking(true)
    try {
      // 拉知识库指导(如果这篇文章有关联的知识库文件)
      let guidance = ""
      if (sourceFileIds.length > 0) {
        try {
          const r = await getKnowledgeForOptimize(sourceFileIds)
          guidance = r.combined || ""
        } catch {
          // 拿不到不阻断
        }
      }
      const revised = await reviseArticleWithAI(
        currentBlocks,
        comment.trim(),
        currentRole === "medical" ? "medical" : "legal",
        guidance
      )
      setAiResult(revised)
      setAiComment(comment.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI 修改失败")
    } finally {
      setAiWorking(false)
    }
  }

  const applyAI = async () => {
    if (!aiResult) return
    setConfirmingSave(true)
    setError(null)
    try {
      await reviseArticle(articleId, {
        title: aiResult.title,
        summary: aiResult.summary,
        contentBlocks: aiResult.blocks,
        keywords: aiResult.keywords,
        comment: aiComment,
        changesSummary: aiResult.changesSummary,
      })
      onSubmitted()
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败")
    } finally {
      setConfirmingSave(false)
    }
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* 顶部:阶段说明 + 焦点(不滚动)*/}
      <div className="p-4 border-b bg-white flex-shrink-0">
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
          <div className="font-medium mb-1 flex items-center gap-1.5">
            {currentRole === "medical" ? (
              <Shield className="w-4 h-4" />
            ) : (
              <Scale className="w-4 h-4" />
            )}
            正在进行:{stageLabel}
          </div>
          <div className="text-xs">{focusHint}</div>
        </div>
      </div>

      {/* 中部:意见输入 + 动作(可滚动)*/}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        <div>
          <label className="block text-sm font-medium mb-1">
            修改意见 / 审核评语(必填)
          </label>
          <Textarea
            value={comment}
            onChange={(e) => onCommentChange(e.target.value)}
            rows={6}
            placeholder="例如:第 3 段的'疗效显著'涉嫌广告法违规,请去除并补充'个体差异存在,不承诺特定疗效'"
          />
          <div className="mt-1 text-xs text-gray-500">
            此意见既可作为最终结论(通过/拒绝),也可用于让 AI 直接改写文章
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-gray-600 w-full">审核动作</span>
          {actions.includes("approve") && (
            <Button
              variant={action === "approve" ? "default" : "outline"}
              size="sm"
              onClick={() => onActionChange("approve")}
              className={action === "approve" ? "bg-green-600 hover:bg-green-700 text-white" : ""}
            >
              <CheckCircle2 className="w-4 h-4 mr-1" />
              通过
            </Button>
          )}
          {actions.includes("reject") && (
            <Button
              variant={action === "reject" ? "default" : "outline"}
              size="sm"
              onClick={() => onActionChange("reject")}
              className={action === "reject" ? "bg-red-600 hover:bg-red-700 text-white" : ""}
            >
              <XCircle className="w-4 h-4 mr-1" />
              拒绝
            </Button>
          )}
        </div>

        <div className="pt-2 border-t">
          <span className="text-xs text-gray-600 block mb-1.5">
            AI 辅助 — 根据上方意见改写整篇文章,产生新版本重走审核流程
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={runAI}
            disabled={aiWorking || !comment.trim()}
            className="border-purple-300 text-purple-700 hover:bg-purple-50 w-full"
          >
            {aiWorking ? (
              <Loader2 className="w-4 h-4 mr-1 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 mr-1" />
            )}
            AI 根据意见修改
          </Button>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-2 bg-red-50 border border-red-200 rounded text-red-600 text-xs">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span className="whitespace-pre-wrap break-words">{error}</span>
          </div>
        )}
      </div>

      {/* 底部:固定提交按钮 */}
      <div className="p-4 border-t bg-white flex-shrink-0">
        <Button
          onClick={submitReview}
          disabled={submitting || !action || !comment.trim()}
          className="w-full"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          ) : (
            <History className="w-4 h-4 mr-2" />
          )}
          提交审核结论
        </Button>
      </div>

      {/* AI 修改结果对比 Dialog */}
      <Dialog open={aiResult != null} onOpenChange={(open) => !open && setAiResult(null)}>
        <DialogContent className="max-w-6xl max-h-[92vh]">
          {aiResult && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-purple-600" />
                  AI 修改预览:新旧版本对比
                </DialogTitle>
                <DialogDescription>
                  确认后会创建新版本并把状态回退到"待审核",重新走一/二审。旧版本会永久保留供追溯。
                </DialogDescription>
              </DialogHeader>

              {aiResult.changesSummary && (
                <div className="p-3 bg-purple-50 border border-purple-200 rounded text-sm text-purple-800">
                  <div className="font-medium text-xs mb-1">AI 修改摘要</div>
                  {aiResult.changesSummary}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 overflow-y-auto max-h-[62vh]">
                <div className="border rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-gray-100 text-xs font-medium text-gray-600 flex items-center gap-2">
                    <FileEdit className="w-3.5 h-3.5" /> 旧版本(当前)
                  </div>
                  <div className="p-4 max-h-[55vh] overflow-y-auto">
                    <ArticlePreview
                      title={currentTitle}
                      summary={currentSummary}
                      blocks={currentBlocks}
                    />
                  </div>
                </div>
                <div className="border-2 border-purple-400 rounded-lg overflow-hidden bg-purple-50/30">
                  <div className="px-3 py-2 bg-purple-100 text-xs font-medium text-purple-700 flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5" /> 新版本(AI 生成)
                  </div>
                  <div className="p-4 max-h-[55vh] overflow-y-auto">
                    <ArticlePreview
                      title={aiResult.title}
                      summary={aiResult.summary}
                      blocks={aiResult.blocks}
                    />
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setAiResult(null)}>
                  丢弃
                </Button>
                <Button
                  variant="outline"
                  onClick={runAI}
                  disabled={aiWorking}
                  className="border-purple-300 text-purple-700"
                >
                  {aiWorking ? (
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4 mr-1" />
                  )}
                  再来一版
                </Button>
                <Button onClick={applyAI} disabled={confirmingSave}>
                  {confirmingSave ? (
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 mr-1" />
                  )}
                  确认应用为新版本
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// --- 版本预览 Dialog ---
function RevisionPreviewDialog({
  articleId,
  revisionId,
  onClose,
}: {
  articleId: number | null
  revisionId: number | null
  onClose: () => void
}) {
  const [rev, setRev] = useState<RevisionDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (articleId == null || revisionId == null) return
    setRev(null)
    setError(null)
    setLoading(true)
    fetchRevision(articleId, revisionId)
      .then((r) => setRev(r.revision))
      .catch((err) => setError(err instanceof Error ? err.message : "加载失败"))
      .finally(() => setLoading(false))
  }, [articleId, revisionId])

  const open = revisionId != null
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh]">
        {loading || !rev ? (
          <div className="py-16 text-center">
            <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500 mb-2" />
            <div className="text-sm text-gray-500">{error || "加载中..."}</div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 flex-wrap">
                <GitCommit className="w-5 h-5" />
                版本 v{rev.revisionNo}
                <span className="text-xs px-1.5 py-0.5 bg-gray-100 text-gray-700 rounded font-normal">
                  {rev.reason === "initial"
                    ? "初始"
                    : rev.reason === "ai_revise"
                    ? "AI 修改"
                    : "手动编辑"}
                </span>
              </DialogTitle>
              <DialogDescription>
                {rev.createdByName || rev.createdBy} ·{" "}
                {new Date(rev.createdAt).toLocaleString("zh-CN", { hour12: false })}
              </DialogDescription>
            </DialogHeader>
            {rev.reasonComment && (
              <div className="p-3 bg-blue-50 border-l-4 border-blue-400 text-sm text-blue-900 rounded whitespace-pre-wrap">
                {rev.reasonComment}
              </div>
            )}
            <div className="overflow-y-auto max-h-[65vh] -mx-2 px-2">
              <ArticlePreview title={rev.title} summary={rev.summary} blocks={rev.contentBlocks} />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                关闭
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

// --- 时间线 Dialog ---
function TimelineDialog({
  articleId,
  onClose,
  onOpenRevision,
}: {
  articleId: number | null
  onClose: () => void
  onOpenRevision: (id: number) => void
}) {
  const [events, setEvents] = useState<TimelineEvent[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (articleId == null) return
    setEvents(null)
    setError(null)
    setLoading(true)
    fetchTimeline(articleId)
      .then((r) => setEvents(r.events))
      .catch((err) => setError(err instanceof Error ? err.message : "加载失败"))
      .finally(() => setLoading(false))
  }, [articleId])

  return (
    <Dialog open={articleId != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5" />
            完整流程日志
          </DialogTitle>
          <DialogDescription>
            按时间顺序合并展示:入库、AI 修改、每次审核动作
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto max-h-[70vh] -mx-2 px-2 py-2">
          {loading ? (
            <div className="py-12 text-center">
              <Loader2 className="w-6 h-6 mx-auto animate-spin text-purple-500" />
            </div>
          ) : error ? (
            <div className="text-sm text-red-600">{error}</div>
          ) : !events || events.length === 0 ? (
            <div className="text-center text-gray-500 py-8 text-sm">暂无事件</div>
          ) : (
            <ol className="relative border-l-2 border-gray-200 ml-3 space-y-4">
              {events.map((ev, i) => (
                <TimelineEventItem key={i} event={ev} onOpenRevision={onOpenRevision} />
              ))}
            </ol>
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

function TimelineEventItem({
  event,
  onOpenRevision,
}: {
  event: TimelineEvent
  onOpenRevision: (id: number) => void
}) {
  const styleByKind: Record<
    TimelineEvent["kind"],
    { dot: string; icon: React.ReactNode; label: string }
  > = {
    create: {
      dot: "bg-gray-400",
      icon: <Newspaper className="w-3.5 h-3.5 text-gray-500" />,
      label: "入库",
    },
    revision: {
      dot: "bg-purple-500",
      icon: <Sparkles className="w-3.5 h-3.5 text-purple-500" />,
      label: "新版本",
    },
    review: {
      dot: "bg-blue-500",
      icon: <History className="w-3.5 h-3.5 text-blue-500" />,
      label: "审核",
    },
  }
  const s = styleByKind[event.kind]
  return (
    <li className="ml-5">
      <div className={`absolute -left-[9px] w-4 h-4 rounded-full border-2 border-white shadow-sm ${s.dot}`} />
      <div className="flex items-center gap-2 flex-wrap mb-1">
        {s.icon}
        <span className="text-sm font-medium">{event.title}</span>
        {event.detail && <span className="text-xs text-gray-500">· {event.detail}</span>}
        <span className="text-xs text-gray-400 ml-auto">
          {new Date(event.at).toLocaleString("zh-CN", { hour12: false })}
        </span>
      </div>
      {event.kind === "review" && (
        <div className="text-xs text-gray-500 mb-1 ml-1">
          {STATUS_LABELS[event.payload.fromStatus]}
          <ArrowRight className="inline-block w-3 h-3 mx-1" />
          {STATUS_LABELS[event.payload.toStatus]}
          {event.payload.triggeredRevisionId != null && (
            <button
              onClick={() => onOpenRevision(event.payload.triggeredRevisionId!)}
              className="ml-2 text-blue-600 hover:underline"
            >
              → 查看新版本
            </button>
          )}
        </div>
      )}
      {(event.kind === "review" || event.kind === "revision") && (
        <div className="text-sm text-gray-800 whitespace-pre-wrap p-2 bg-gray-50 rounded ml-1">
          {event.kind === "review" ? event.payload.comment : event.payload.reasonComment}
        </div>
      )}
      {event.kind === "revision" && (
        <button
          onClick={() => onOpenRevision(event.payload.revisionId)}
          className="mt-1 ml-1 text-xs text-blue-600 hover:underline"
        >
          → 查看 v{event.payload.revisionNo} 全文
        </button>
      )}
    </li>
  )
}

// --- 从文章知识库删除的确认 Dialog(仅 PR / admin 使用) ---
function ConfirmKbDeleteDialog({
  article,
  onCancel,
  onDone,
}: {
  article: Article | null
  onCancel: () => void
  onDone: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!article) {
      setBusy(false)
      setError(null)
    }
  }, [article])

  const submit = async () => {
    if (!article || !article.kbId) {
      setError("未找到知识库记录")
      return
    }
    setBusy(true)
    setError(null)
    try {
      await softDeleteArticleKb(article.kbId)
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={article != null}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel()
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-600">
            <Trash2 className="w-5 h-5" />
            从文章知识库删除
          </DialogTitle>
          <DialogDescription>
            逻辑删除,内容会保留在数据库,可在垃圾桶恢复。文章本身的审核状态不变。
          </DialogDescription>
        </DialogHeader>
        <div className="text-sm text-gray-700 space-y-2 py-2">
          <div className="p-3 bg-gray-50 border rounded text-xs">
            <div>
              <span className="text-gray-500">文章:</span>
              <span className="ml-1 font-medium">{article?.title ?? "-"}</span>
            </div>
            <div className="mt-0.5">
              <span className="text-gray-500">KB 记录 ID:</span>
              <span className="ml-1">#{article?.kbId ?? "-"}</span>
            </div>
          </div>
          <ul className="text-xs text-gray-500 space-y-0.5 pl-4 list-disc">
            <li>GEOWriter 之后无法再选此文章作为生成来源</li>
            <li>删除后可以在「文章知识库 → 垃圾桶」点「恢复」还原</li>
          </ul>
          {error && (
            <div className="flex items-start gap-2 p-2 bg-red-50 border border-red-200 rounded text-red-600 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span className="whitespace-pre-wrap">{error}</span>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            取消
          </Button>
          <Button
            onClick={submit}
            disabled={busy}
            className="bg-red-600 hover:bg-red-700 text-white"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4 mr-2" />
            )}
            确认删除
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
