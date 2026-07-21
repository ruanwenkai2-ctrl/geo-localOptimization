"use client"

// /asset-library —— 图片资源库
// 用途:上传公司图例 / 设备图 / 品牌素材,在 /geo-writer 生成文章时可挑选
// 交互:
//   - 顶部:文件选择 + 上传(支持拖入)
//   - 网格:小图 thumbnail,鼠标悬停放大到 400px,悬浮显示删除按钮
//   - 删除:确认 Dialog 走软删(逻辑删除,不占用磁盘)

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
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
  Images,
  Upload,
  Trash2,
  Loader2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  X,
  Tag as TagIcon,
} from "lucide-react"
import {
  listAssets,
  uploadAsset,
  removeAsset,
  type AssetImage,
} from "@/lib/geo/assets-client"

function fmtSize(bytes: number): string {
  if (!bytes) return "-"
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function fmtDate(v: string | null | undefined): string {
  if (!v) return "-"
  try {
    return new Date(v).toLocaleString("zh-CN", { hour12: false })
  } catch {
    return String(v)
  }
}

const ACCEPT = ".png,.jpg,.jpeg,.webp,.gif"
const ACCEPT_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"])

export default function AssetLibraryPage() {
  const [items, setItems] = useState<AssetImage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploadingCount, setUploadingCount] = useState(0)
  const [flash, setFlash] = useState<string | null>(null)
  const [tagFilter, setTagFilter] = useState<string>("")

  // 悬停放大预览:记录当前 hovered id 和鼠标位置
  const [hoverId, setHoverId] = useState<number | null>(null)
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null)

  // 删除确认
  const [pendingDelete, setPendingDelete] = useState<AssetImage | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listAssets()
      setItems(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const showFlash = useCallback((msg: string) => {
    setFlash(msg)
    setTimeout(() => setFlash(null), 2500)
  }, [])

  const handleUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      const arr = Array.from(files).filter(
        (f) => ACCEPT_MIME.has(f.type) || /\.(png|jpe?g|webp|gif)$/i.test(f.name)
      )
      if (arr.length === 0) {
        setError("请选择 PNG / JPG / WEBP / GIF 图片")
        return
      }
      setUploadingCount(arr.length)
      setError(null)
      let ok = 0
      const errs: string[] = []
      // 串行上传,避免并发把 mysql 连接吃满(用户一般也就选几张)
      for (const f of arr) {
        try {
          await uploadAsset(f, { name: f.name })
          ok++
        } catch (err) {
          errs.push(`${f.name}: ${err instanceof Error ? err.message : "失败"}`)
        }
      }
      setUploadingCount(0)
      if (errs.length > 0) setError(errs.join("\n"))
      if (ok > 0) {
        showFlash(`已上传 ${ok} 张图片`)
        await load()
      }
    },
    [load, showFlash]
  )

  const onSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleUploadFiles(e.target.files)
      e.target.value = ""
    }
  }

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleUploadFiles(e.dataTransfer.files)
    }
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await removeAsset(pendingDelete.id, false)
      setPendingDelete(null)
      showFlash("已删除")
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败")
    } finally {
      setDeleting(false)
    }
  }

  // 收集所有 tag(逗号分隔),渲染筛选按钮
  const allTags = useMemo(() => {
    const set = new Set<string>()
    for (const it of items) {
      for (const t of (it.tags || "").split(",")) {
        const s = t.trim()
        if (s) set.add(s)
      }
    }
    return Array.from(set)
  }, [items])

  const filtered = useMemo(() => {
    if (!tagFilter) return items
    return items.filter((it) => (it.tags || "").split(",").map((s) => s.trim()).includes(tagFilter))
  }, [items, tagFilter])

  const hoverItem = hoverId != null ? items.find((it) => it.id === hoverId) || null : null

  return (
    <div className="min-h-screen p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Images className="w-6 h-6 text-purple-600" />
            图片资源库
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            上传公司图例 / 设备图 / 品牌素材,在 GEO 文章生成时可挑选替换插图
          </p>
        </div>

        {flash && (
          <div className="p-3 bg-green-50 border border-green-200 rounded-md text-sm text-green-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {flash}
          </div>
        )}
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-800 flex items-start gap-2 whitespace-pre-wrap">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div className="flex-1">{error}</div>
            <button className="text-red-600 hover:text-red-800" onClick={() => setError(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 上传区 */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Upload className="w-4 h-4 text-purple-600" />
              上传图片
            </CardTitle>
            <CardDescription>
              支持 PNG / JPG / WEBP / GIF,单张 ≤ 10 MB。可多选,也可以直接拖入下方区域。
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition ${
                dragOver
                  ? "border-purple-500 bg-purple-50"
                  : "border-gray-300 hover:border-purple-400 hover:bg-gray-50"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPT}
                onChange={onSelectFiles}
                className="hidden"
              />
              {uploadingCount > 0 ? (
                <div className="flex items-center justify-center gap-2 text-purple-700">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>正在上传 {uploadingCount} 张…</span>
                </div>
              ) : (
                <div className="text-gray-600">
                  <Upload className="w-8 h-8 mx-auto text-gray-400 mb-2" />
                  <div className="text-sm">
                    点击选择文件,或拖动图片到此区域
                  </div>
                  <div className="text-xs text-gray-400 mt-1">
                    可批量选择;文件名将作为默认展示名
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 标签筛选 */}
        {allTags.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-gray-500 flex items-center gap-1">
              <TagIcon className="w-3.5 h-3.5" /> 标签:
            </span>
            <button
              onClick={() => setTagFilter("")}
              className={`px-2 py-1 rounded text-xs border ${
                tagFilter === ""
                  ? "bg-purple-100 text-purple-700 border-purple-300"
                  : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"
              }`}
            >
              全部
            </button>
            {allTags.map((t) => (
              <button
                key={t}
                onClick={() => setTagFilter(t)}
                className={`px-2 py-1 rounded text-xs border ${
                  tagFilter === t
                    ? "bg-purple-100 text-purple-700 border-purple-300"
                    : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}

        {/* 图片网格 */}
        <div className="flex items-center justify-between">
          <div className="text-sm text-gray-600">
            共 {filtered.length} 张
            {tagFilter && (
              <>
                {" "}
                · 已按标签「{tagFilter}」筛选
              </>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? "animate-spin" : ""}`} />
            刷新
          </Button>
        </div>

        {loading && filtered.length === 0 ? (
          <div className="p-12 text-center text-gray-400">
            <Loader2 className="w-6 h-6 mx-auto animate-spin" />
            <div className="mt-2 text-sm">加载中…</div>
          </div>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="p-12 text-center text-gray-400">
              <Images className="w-10 h-10 mx-auto text-gray-300 mb-2" />
              <div className="text-sm">
                {items.length === 0 ? "还没有图片,先上传吧" : "没有匹配的图片"}
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {filtered.map((it) => (
              <div
                key={it.id}
                className="relative group bg-white border rounded-lg overflow-hidden shadow-sm hover:shadow-md transition"
                onMouseEnter={(e) => {
                  setHoverId(it.id)
                  setHoverPos({ x: e.clientX, y: e.clientY })
                }}
                onMouseMove={(e) => setHoverPos({ x: e.clientX, y: e.clientY })}
                onMouseLeave={() => {
                  setHoverId(null)
                  setHoverPos(null)
                }}
              >
                {/* 缩略图 */}
                <div className="aspect-square bg-gray-100 flex items-center justify-center">
                  <img
                    src={it.url}
                    alt={it.name}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* 文本条 */}
                <div className="p-2 text-xs">
                  <div className="truncate text-gray-800 font-medium" title={it.name}>
                    {it.name}
                  </div>
                  <div className="text-gray-400 mt-0.5 flex items-center justify-between">
                    <span>{fmtSize(it.sizeBytes)}</span>
                    <span>{it.ext.replace(".", "")}</span>
                  </div>
                </div>

                {/* 删除按钮:hover 才显示 */}
                <button
                  onClick={() => setPendingDelete(it)}
                  className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition p-1 rounded bg-white/90 shadow text-red-500 hover:bg-red-50"
                  title="删除"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="text-xs text-gray-400">
          图片上传后存储到阿里云 OSS(<code className="bg-gray-100 px-1 rounded">img10.airdoc.com</code> CDN),
          仅在数据库保留地址;未配置 OSS 时回退到服务器本地目录。删除为逻辑删除,可后续在管理接口恢复。
        </div>
      </div>

      {/* 悬停放大预览:跟随鼠标 */}
      {hoverItem && hoverPos && (
        <div
          className="fixed z-50 pointer-events-none"
          style={{
            left: Math.min(hoverPos.x + 16, window.innerWidth - 420),
            top: Math.min(hoverPos.y + 16, window.innerHeight - 420),
          }}
        >
          <div className="bg-white border border-gray-200 rounded-lg shadow-2xl p-2">
            <img
              src={hoverItem.url}
              alt={hoverItem.name}
              className="max-w-[400px] max-h-[400px] object-contain rounded"
            />
            <div className="mt-1 text-xs text-gray-600 truncate max-w-[400px]">
              {hoverItem.name} · {fmtSize(hoverItem.sizeBytes)} · {fmtDate(hoverItem.createdAt)}
            </div>
          </div>
        </div>
      )}

      {/* 删除确认 */}
      <Dialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <Trash2 className="w-5 h-5" />
              确认删除图片
            </DialogTitle>
            <DialogDescription>删除后从图库中隐藏。此操作可后续恢复,不会立即清空磁盘。</DialogDescription>
          </DialogHeader>
          {pendingDelete && (
            <div className="p-3 bg-gray-50 rounded-lg text-sm flex items-start gap-3">
              <img
                src={pendingDelete.url}
                alt={pendingDelete.name}
                className="w-16 h-16 object-cover rounded border"
              />
              <div className="min-w-0 flex-1">
                <div className="font-medium truncate">{pendingDelete.name}</div>
                <div className="text-xs text-gray-500 mt-1">
                  {fmtSize(pendingDelete.sizeBytes)} · {fmtDate(pendingDelete.createdAt)}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingDelete(null)} disabled={deleting}>
              取消
            </Button>
            <Button
              onClick={confirmDelete}
              disabled={deleting}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                  删除中…
                </>
              ) : (
                "确认删除"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
