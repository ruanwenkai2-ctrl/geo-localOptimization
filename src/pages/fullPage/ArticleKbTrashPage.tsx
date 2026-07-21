"use client"

// /article-kb/trash  垃圾桶页
// - 展示 is_deleted=1 的文章
// - 恢复按钮 → 确认 Dialog → 调 restore API → 触发跳转到 /article-kb 或就地刷新
// - 保留"查看全文 / 日志"操作,方便决定是否恢复

import React, { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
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
  Trash2,
  BookMarked,
  Loader2,
  RefreshCw,
  AlertCircle,
  RotateCcw,
  Eye,
  History,
} from "lucide-react"
import { Pagination } from "@/components/review/Pagination"
import {
  listArticleKbTrash,
  type ArticleKbTrashRow,
} from "@/lib/geo/db-client"
import { getToken, restoreArticleKb } from "@/lib/review"
import { KbPreviewDialog, KbLogsDialog } from "./ArticleKbPage"

const PAGE_SIZE = 10

function fmtDate(v: string | null | undefined): string {
  if (!v) return "-"
  try {
    return new Date(v).toLocaleString("zh-CN", { hour12: false })
  } catch {
    return String(v)
  }
}

export default function ArticleKbTrashPage() {
  const nav = useNavigate()
  const [items, setItems] = useState<ArticleKbTrashRow[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [previewId, setPreviewId] = useState<number | null>(null)
  const [logsId, setLogsId] = useState<number | null>(null)
  const [restoreId, setRestoreId] = useState<number | null>(null)

  const load = useCallback(async (p: number) => {
    setLoading(true)
    setError(null)
    try {
      const r = await listArticleKbTrash(p, PAGE_SIZE)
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

  const currentRestore = items.find((x) => x.id === restoreId) || null

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-6xl mx-auto flex items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <Trash2 className="w-6 h-6 text-red-500" />
            <div>
              <div className="font-bold text-gray-900">文章知识库 · 垃圾桶</div>
              <div className="text-xs text-gray-500">
                逻辑删除的文章都在这里 · 点「恢复」可回到主列表最上
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/article-kb"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border text-sm text-gray-600 hover:bg-gray-50"
            >
              <BookMarked className="w-4 h-4" />
              返回知识库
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
              <Trash2 className="w-12 h-12 mx-auto mb-2 opacity-40" />
              <div>垃圾桶为空</div>
              <div className="text-xs text-gray-400 mt-1">
                所有文章都在
                <Link to="/article-kb" className="text-purple-600 hover:underline mx-1">
                  文章知识库
                </Link>
                中
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                共 {total} 篇待恢复 · 按删除时间倒序
              </CardTitle>
              <CardDescription>点「恢复」把文章还原,还原后会冒到主列表最上</CardDescription>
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
                      <th className="text-left py-2 px-2">删除时间</th>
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
                            className="text-left text-gray-800 hover:text-purple-700 hover:underline font-medium truncate block max-w-full line-through decoration-gray-400"
                            title={r.title}
                          >
                            {r.title}
                          </button>
                          {r.summary && (
                            <div className="text-xs text-gray-400 truncate mt-0.5">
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
                          {fmtDate(r.deleted_at)}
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
                              title="查看日志"
                            >
                              <History className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setRestoreId(r.id)}
                              className="border-green-300 text-green-700 hover:bg-green-50"
                              title="恢复到知识库"
                            >
                              <RotateCcw className="w-4 h-4 mr-1" />
                              恢复
                            </Button>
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

      <ConfirmRestoreDialog
        row={restoreId != null ? currentRestore : null}
        onCancel={() => setRestoreId(null)}
        onDone={() => {
          setRestoreId(null)
          // 刷新当前页(如果本页空了会自动降级到 total 页,前面 useEffect 处理)
          load(page)
        }}
        onGotoKb={() => nav("/article-kb")}
      />
    </div>
  )
}

function ConfirmRestoreDialog({
  row,
  onCancel,
  onDone,
  onGotoKb,
}: {
  row: ArticleKbTrashRow | null
  onCancel: () => void
  onDone: () => void
  onGotoKb: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    if (!row) {
      setBusy(false)
      setError(null)
      setSuccess(false)
    }
  }, [row])

  const submit = async () => {
    if (!row) return
    if (!getToken()) {
      setError("请先在 /review 登录审核账号,只有登录账号可以恢复")
      return
    }
    setBusy(true)
    setError(null)
    try {
      await restoreArticleKb(row.id)
      setSuccess(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "恢复失败")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={row != null}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel()
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-green-700">
            <RotateCcw className="w-5 h-5" />
            {success ? "恢复成功" : "恢复到知识库"}
          </DialogTitle>
          <DialogDescription>
            {success
              ? "文章已还原,并冒到主列表最上"
              : "文章会回到主知识库,并按更新时间排到最上面"}
          </DialogDescription>
        </DialogHeader>
        {!success && (
          <div className="text-sm text-gray-700 space-y-2 py-2">
            <div className="p-3 bg-gray-50 border rounded text-xs">
              <div>
                <span className="text-gray-500">标题:</span>
                <span className="ml-1 font-medium">{row?.title ?? "-"}</span>
              </div>
              <div className="mt-0.5">
                <span className="text-gray-500">删除时间:</span>
                <span className="ml-1">{fmtDate(row?.deleted_at)}</span>
              </div>
            </div>
            {error && (
              <div className="flex items-start gap-2 p-2 bg-red-50 border border-red-200 rounded text-red-600 text-xs">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span className="whitespace-pre-wrap">{error}</span>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          {success ? (
            <>
              <Button variant="outline" onClick={onDone}>
                关闭
              </Button>
              <Button onClick={onGotoKb} className="bg-green-600 hover:bg-green-700 text-white">
                <BookMarked className="w-4 h-4 mr-2" />
                去看知识库
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onCancel} disabled={busy}>
                取消
              </Button>
              <Button
                onClick={submit}
                disabled={busy}
                className="bg-green-600 hover:bg-green-700 text-white"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <RotateCcw className="w-4 h-4 mr-2" />
                )}
                确认恢复
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
