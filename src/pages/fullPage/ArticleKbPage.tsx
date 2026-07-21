"use client"

// /article-kb  文章知识库列表页
// - 分页表格(每页 10 条),按 updated_at DESC
// - 每行操作:查看全文 / 日志 / 删除(逻辑)
// - 日志 Dialog 显示审核动作 + 版本历史合并的时间线
// - 删除用确认 Dialog,走软删

import React, { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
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
  BookMarked,
  BookOpen,
  Eye,
  History,
  Trash2,
  Loader2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Sparkles,
  Newspaper,
  GitCommit,
  TrashIcon as Trash,
} from "lucide-react"
import { Pagination } from "@/components/review/Pagination"
import { ArticlePreview } from "@/components/review/ArticlePreview"
import {
  listArticleKb,
  getArticleKbDetail,
  fetchArticleKbLogs,
  type ArticleKbRow,
  type ArticleKbLogEvent,
} from "@/lib/geo/db-client"

const PAGE_SIZE = 10

function fmtDate(v: string | null | undefined): string {
  if (!v) return "-"
  try {
    return new Date(v).toLocaleString("zh-CN", { hour12: false })
  } catch {
    return String(v)
  }
}

export default function ArticleKbPage() {
  const [items, setItems] = useState<ArticleKbRow[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [previewId, setPreviewId] = useState<number | null>(null)
  const [logsId, setLogsId] = useState<number | null>(null)

  const load = useCallback(async (p: number) => {
    setLoading(true)
    setError(null)
    try {
      const r = await listArticleKb(p, PAGE_SIZE)
      setItems(r.items)
      setPage(r.page)
      setTotal(r.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(1)
  }, [load])

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-6xl mx-auto flex items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <BookMarked className="w-6 h-6 text-purple-600" />
            <div>
              <div className="font-bold text-gray-900">文章知识库</div>
              <div className="text-xs text-gray-500">
                PR 已启用的文章 · 供 GEOWriter 混合注入生成新文章
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/article-kb/trash"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border text-sm text-gray-600 hover:bg-gray-50"
            >
              <Trash2 className="w-4 h-4" />
              垃圾桶
            </Link>
            <Button variant="outline" size="sm" onClick={() => load(page)} disabled={loading}>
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

      <main className="max-w-6xl mx-auto p-6 space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="py-24 text-center">
            <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500" />
          </div>
        ) : items.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center text-gray-500">
              <BookMarked className="w-12 h-12 mx-auto mb-2 opacity-40" />
              <div>知识库为空</div>
              <div className="text-xs text-gray-400 mt-1">
                请到 <Link to="/review" className="text-purple-600 hover:underline">/review</Link> 审核通过后点「启用进入文章知识库」
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">共 {total} 篇 · 按修改时间倒序</CardTitle>
              <CardDescription>点击标题查看全文 · 点行按钮查看关联审核日志(删除请在 /review 登录 PR 账号后操作)</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-gray-500 border-b">
                    <tr>
                      <th className="text-left py-2 px-2">#</th>
                      <th className="text-left py-2 px-2">标题</th>
                      <th className="text-left py-2 px-2">关键词</th>
                      <th className="text-right py-2 px-2">字数</th>
                      <th className="text-left py-2 px-2">添加人</th>
                      <th className="text-left py-2 px-2">修改时间</th>
                      <th className="text-right py-2 px-2 w-64">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((r) => (
                      <tr key={r.id} className="border-b last:border-b-0 hover:bg-gray-50">
                        <td className="py-2 px-2 text-gray-500 text-xs">#{r.id}</td>
                        <td className="py-2 px-2 max-w-[24em]">
                          <button
                            onClick={() => setPreviewId(r.id)}
                            className="text-left text-purple-700 hover:underline font-medium truncate block max-w-full"
                            title={r.title}
                          >
                            {r.title}
                          </button>
                          {r.summary && (
                            <div className="text-xs text-gray-400 truncate mt-0.5" title={r.summary}>
                              {r.summary}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-xs text-gray-500 max-w-[10em] truncate">
                          {r.keywords || "-"}
                        </td>
                        <td className="py-2 px-2 text-right text-xs text-gray-500">
                          {r.char_count.toLocaleString()}
                        </td>
                        <td className="py-2 px-2 text-xs text-gray-500 truncate max-w-[8em]">
                          {r.added_by || "-"}
                        </td>
                        <td className="py-2 px-2 text-xs text-gray-500">
                          {fmtDate(r.updated_at)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <div className="flex items-center gap-1 justify-end">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setPreviewId(r.id)}
                              title="查看全文"
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setLogsId(r.id)}
                              title="查看审核 / 修改日志"
                            >
                              <History className="w-4 h-4" />
                            </Button>
                            {/* 删除按钮已移除;请在 /review 登录 PR 账号后操作 */}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                total={total}
                onPageChange={(p) => load(p)}
                className="mt-4"
              />
            </CardContent>
          </Card>
        )}
      </main>

      <KbPreviewDialog id={previewId} onClose={() => setPreviewId(null)} />
      <KbLogsDialog id={logsId} onClose={() => setLogsId(null)} />
    </div>
  )
}

// ============================================================================
// 全文预览 Dialog(复用给垃圾桶页,export)
// ============================================================================

export function KbPreviewDialog({
  id,
  onClose,
}: {
  id: number | null
  onClose: () => void
}) {
  const [data, setData] = useState<{
    title: string
    summary: string
    blocks: Parameters<typeof ArticlePreview>[0]["blocks"]
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (id == null) return
    setData(null)
    setError(null)
    setLoading(true)
    getArticleKbDetail(id)
      .then((r) => {
        setData({
          title: r.item.title,
          summary: r.item.summary || "",
          blocks: r.item.content_blocks,
        })
      })
      .catch((err) => setError(err instanceof Error ? err.message : "加载失败"))
      .finally(() => setLoading(false))
  }, [id])

  return (
    <Dialog open={id != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-purple-600" />
            文章全文预览
          </DialogTitle>
          <DialogDescription>
            {data ? `#${id} · ${data.title}` : "加载中..."}
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto max-h-[68vh] -mx-2 px-2">
          {loading ? (
            <div className="py-16 text-center">
              <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500 mb-2" />
              <div className="text-sm text-gray-500">加载中...</div>
            </div>
          ) : error ? (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-red-600 text-sm">
              {error}
            </div>
          ) : data ? (
            <ArticlePreview title={data.title} summary={data.summary} blocks={data.blocks} />
          ) : null}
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

// ============================================================================
// 日志 Dialog:审核动作 + 版本历史 合并时间线
// ============================================================================

export function KbLogsDialog({ id, onClose }: { id: number | null; onClose: () => void }) {
  const [data, setData] = useState<{
    title: string
    events: ArticleKbLogEvent[]
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (id == null) return
    setData(null)
    setError(null)
    setLoading(true)
    fetchArticleKbLogs(id)
      .then((r) => setData({ title: r.kb.title, events: r.events }))
      .catch((err) => setError(err instanceof Error ? err.message : "加载失败"))
      .finally(() => setLoading(false))
  }, [id])

  return (
    <Dialog open={id != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="w-5 h-5 text-purple-600" />
            审核 / 修改日志
          </DialogTitle>
          <DialogDescription>
            {data ? `#${id} · ${data.title}` : "加载中..."}
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto max-h-[68vh] -mx-2 px-2 py-2">
          {loading ? (
            <div className="py-16 text-center">
              <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500 mb-2" />
            </div>
          ) : error ? (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-red-600 text-sm">
              {error}
            </div>
          ) : !data || data.events.length === 0 ? (
            <div className="py-8 text-center text-sm text-gray-500">暂无事件</div>
          ) : (
            <ol className="relative border-l-2 border-gray-200 ml-3 space-y-4">
              {data.events.map((ev, i) => (
                <LogEventItem key={i} event={ev} />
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

function LogEventItem({ event }: { event: ArticleKbLogEvent }) {
  const meta: Record<
    ArticleKbLogEvent["kind"],
    { dot: string; icon: React.ReactNode }
  > = {
    create: { dot: "bg-gray-400", icon: <Newspaper className="w-3.5 h-3.5 text-gray-500" /> },
    revision: { dot: "bg-blue-500", icon: <GitCommit className="w-3.5 h-3.5 text-blue-500" /> },
    review: { dot: "bg-purple-500", icon: <History className="w-3.5 h-3.5 text-purple-500" /> },
    kb_enable: {
      dot: "bg-green-500",
      icon: <BookMarked className="w-3.5 h-3.5 text-green-500" />,
    },
    kb_delete: {
      dot: "bg-red-500",
      icon: <Trash className="w-3.5 h-3.5 text-red-500" />,
    },
  }
  const m = meta[event.kind]
  return (
    <li className="ml-5">
      <div
        className={`absolute -left-[9px] w-4 h-4 rounded-full border-2 border-white shadow-sm ${m.dot}`}
      />
      <div className="flex items-center gap-2 flex-wrap mb-1">
        {m.icon}
        <span className="text-sm font-medium">{event.title}</span>
        {event.detail && <span className="text-xs text-gray-500">· {event.detail}</span>}
        {event.kind === "review" && (
          <ReviewActionBadge action={(event.payload as { action?: string }).action} />
        )}
        <span className="text-xs text-gray-400 ml-auto">{fmtDate(event.at)}</span>
      </div>
      {(event.kind === "review" || event.kind === "revision") && (
        <div className="ml-1 text-sm text-gray-800 whitespace-pre-wrap p-2 bg-gray-50 rounded">
          {event.kind === "review"
            ? (event.payload as { comment?: string }).comment
            : (event.payload as { reasonComment?: string }).reasonComment || "(无)"}
        </div>
      )}
    </li>
  )
}

function ReviewActionBadge({ action }: { action?: string }) {
  if (action === "approve") {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-green-100 text-green-700 rounded text-xs">
        <CheckCircle2 className="w-3 h-3" /> 通过
      </span>
    )
  }
  if (action === "reject") {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-red-100 text-red-700 rounded text-xs">
        <XCircle className="w-3 h-3" /> 拒绝
      </span>
    )
  }
  if (action === "revise") {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-xs">
        <Sparkles className="w-3 h-3" /> AI 修改
      </span>
    )
  }
  return null
}

// 删除功能已从本页移除;后端 DELETE /api/article-kb/:id 依旧存在,
// 需要通过 PR 登录后的 /review 系统调用(见 @/lib/review 的 softDeleteArticleKb)
