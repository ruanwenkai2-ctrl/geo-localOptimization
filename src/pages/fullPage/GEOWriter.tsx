"use client"

import React, { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { NeonButton } from "@/components/ui/neon-button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  generateArticleBlocks,
  isConfigured,
  type ArticleBlock,
} from "@/lib/geo"
import {
  isServerReachable,
  listKnowledge,
  getKnowledgeForOptimize,
  listArticleKb,
  getArticleKbForOptimize,
  type KnowledgeFileRow,
  type ArticleKbRow,
} from "@/lib/geo/db-client"
import { listAssets, type AssetImage } from "@/lib/geo/assets-client"
import { createArticle } from "@/lib/review"
import { ArticlePreview } from "@/components/review/ArticlePreview"
import { Pagination } from "@/components/review/Pagination"
import type { ArticleBlock as ReviewArticleBlock } from "@/lib/review/types"
import {
  Loader2, Copy, Check, Sparkles, FileText, Wand2, Cpu, AlertCircle,
  RefreshCw, RotateCw, Eye, Save, Database, FolderOpen, Layers,
  BookOpen, Images, ExternalLink,
} from "lucide-react"

interface GeneratedArticle {
  id: number
  title: string
  summary: string
  blocks: ArticleBlock[]
  keywords: string[]
  style: string
  angle: string
  styleId: string
  // 入库状态:未入库 / 入库中 / 已入库并返回 id
  storedId: number | null
  storing: boolean
}

const ARTICLE_STYLES = [
  { id: "professional", label: "专业分析型", angle: "行业专家视角,深度分析" },
  { id: "news", label: "新闻资讯型", angle: "新闻报道视角,客观陈述事实" },
  { id: "guide", label: "指南教程型", angle: "实用视角,提供步骤和操作指南" },
  { id: "review", label: "评测对比型", angle: "消费者视角,产品评测和对比" },
  { id: "story", label: "故事案例型", angle: "用户体验视角,讲述真实案例" },
  { id: "qa", label: "问答解疑型", angle: "用户痛点视角,解决常见问题" },
] as const

function GEOWriter() {
  const [articleCount, setArticleCount] = useState(3)
  const [loading, setLoading] = useState(false)
  const [loadingText, setLoadingText] = useState("")
  const [step, setStep] = useState<"input" | "generating" | "result">("input")
  const [articles, setArticles] = useState<GeneratedArticle[]>([])
  const [activeTab, setActiveTab] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [useAI, setUseAI] = useState(false)
  const [regeneratingId, setRegeneratingId] = useState<number | null>(null)

  const [dbReachable, setDbReachable] = useState<boolean | null>(null)
  const [knowledgeFiles, setKnowledgeFiles] = useState<KnowledgeFileRow[]>([])
  const [selectedFileIds, setSelectedFileIds] = useState<number[]>([])
  // 文章知识库
  const [kbArticles, setKbArticles] = useState<ArticleKbRow[]>([])
  const [selectedArticleIds, setSelectedArticleIds] = useState<number[]>([])
  // 图片资源库(公司图例):默认不选,用户勾选后作为文章插图直接注入
  const [assets, setAssets] = useState<AssetImage[]>([])
  const [selectedAssetIds, setSelectedAssetIds] = useState<number[]>([])
  const [assetHover, setAssetHover] = useState<{ url: string; name: string; x: number; y: number } | null>(null)
  const [assetPage, setAssetPage] = useState(1)
  const ASSET_PAGE_SIZE = 12
  // 数据源 tab
  const [sourceTab, setSourceTab] = useState<"files" | "articles">("files")
  // 分页(默认 5 条/页,超过 5 才显示分页控件)
  const SOURCE_PAGE_SIZE = 5
  const [filePage, setFilePage] = useState(1)
  const [articlePage, setArticlePage] = useState(1)
  // 文章全文预览:点击标题触发
  const [previewArticle, setPreviewArticle] = useState<{
    id: number
    title: string
    summary: string
    blocks: ReviewArticleBlock[]
  } | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)

  // 预览 Dialog(生成后的文章)
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  // 入库确认 Dialog
  const [confirmSaveIndex, setConfirmSaveIndex] = useState<number | null>(null)

  useEffect(() => {
    setUseAI(isConfigured())
    isServerReachable().then(async (ok) => {
      setDbReachable(ok)
      if (ok) {
        try {
          const [files, kb, assetList] = await Promise.all([
            listKnowledge(),
            listArticleKb(1, 200),
            listAssets(),
          ])
          setKnowledgeFiles(files.items)
          setSelectedFileIds(files.items.filter((f) => f.is_active === 1).map((f) => f.id))
          setKbArticles(kb.items)
          setSelectedArticleIds(kb.items.filter((a) => a.is_active === 1).map((a) => a.id))
          setAssets(assetList)
          // 图库默认全部不选;用户按需勾选
        } catch {
          // 静默
        }
      }
    })
  }, [])

  const activeFileCount = knowledgeFiles.filter((f) => f.is_active === 1).length
  const activeArticleCount = kbArticles.filter((a) => a.is_active === 1).length
  const totalSelectedFileChars = knowledgeFiles
    .filter((f) => selectedFileIds.includes(f.id))
    .reduce((s, f) => s + f.char_count, 0)
  const totalSelectedArticleChars = kbArticles
    .filter((a) => selectedArticleIds.includes(a.id))
    .reduce((s, a) => s + a.char_count, 0)
  const totalSelectedChars = totalSelectedFileChars + totalSelectedArticleChars
  const hasAnySelection = selectedFileIds.length + selectedArticleIds.length > 0

  // 列表变短时,若当前页超出范围回退到最后一页
  useEffect(() => {
    const maxFilePage = Math.max(1, Math.ceil(knowledgeFiles.length / SOURCE_PAGE_SIZE))
    if (filePage > maxFilePage) setFilePage(maxFilePage)
  }, [knowledgeFiles.length, filePage])
  useEffect(() => {
    const maxArticlePage = Math.max(1, Math.ceil(kbArticles.length / SOURCE_PAGE_SIZE))
    if (articlePage > maxArticlePage) setArticlePage(maxArticlePage)
  }, [kbArticles.length, articlePage])
  useEffect(() => {
    const maxAssetPage = Math.max(1, Math.ceil(assets.length / ASSET_PAGE_SIZE))
    if (assetPage > maxAssetPage) setAssetPage(maxAssetPage)
  }, [assets.length, assetPage])

  const buildStyles = (count: number) => {
    const base = ARTICLE_STYLES.slice(0, Math.min(count, ARTICLE_STYLES.length))
    const result = [...base] as Array<{ id: string; label: string; angle: string }>
    while (result.length < count) {
      const src = ARTICLE_STYLES[result.length % ARTICLE_STYLES.length]
      result.push({
        ...src,
        id: `${src.id}_${result.length}`,
        label: `${src.label} (${Math.floor(result.length / ARTICLE_STYLES.length) + 1})`,
      })
    }
    return result
  }

  const fetchGuidance = useCallback(async (): Promise<string> => {
    const parts: string[] = []
    if (selectedFileIds.length > 0) {
      try {
        const r = await getKnowledgeForOptimize(selectedFileIds)
        if (r.combined) parts.push(`# 参考文件资料\n\n${r.combined}`)
      } catch {
        // 拿不到不阻断
      }
    }
    if (selectedArticleIds.length > 0) {
      try {
        const r = await getArticleKbForOptimize(selectedArticleIds)
        if (r.combined) parts.push(`# 参考已通过审核的文章\n\n${r.combined}`)
      } catch {
        // 拿不到不阻断
      }
    }
    return parts.join("\n\n---\n\n")
  }, [selectedFileIds, selectedArticleIds])

  const generateOne = async (
    guidance: string,
    style: { id: string; label: string; angle: string },
    index: number,
    seedOffset = 0,
    presetImages: string[] = []
  ): Promise<GeneratedArticle> => {
    const r = await generateArticleBlocks(guidance, {
      style: style.label,
      angle: style.angle,
      variantSeed: index * 7 + seedOffset,
      presetImages,
    })
    return {
      id: index,
      title: r.title,
      summary: r.summary,
      blocks: r.blocks,
      keywords: r.keywords,
      style: style.label,
      angle: style.angle,
      styleId: style.id,
      storedId: null,
      storing: false,
    }
  }

  const handleGenerate = async () => {
    if (!hasAnySelection) {
      setError("请至少勾选一个文件或一篇文章作为生成来源")
      return
    }
    if (!useAI || !isConfigured()) {
      setError("CC 未配置,GEOWriter 需要 AI 才能生成结构化文章。请编辑 src/lib/geo/cc-config.ts")
      return
    }
    setError(null)
    setLoading(true)
    setStep("generating")
    setActiveTab(0)
    setArticles([])
    try {
      setLoadingText("加载知识库内容...")
      const guidance = await fetchGuidance()
      if (!guidance.trim()) {
        throw new Error("选中的文件内容为空,无法生成")
      }
      const styles = buildStyles(articleCount)
      const presetImages = assets
        .filter((a) => selectedAssetIds.includes(a.id))
        .map((a) => a.url)

      // 并发生成:相比串行,3 篇文章总耗时接近单篇耗时
      // 用共享计数器实时更新进度文案,即使乱序完成也友好
      let done = 0
      setLoadingText(`AI 并行生成中 0/${styles.length}...`)
      const results = await Promise.allSettled(
        styles.map(async (style, i) => {
          try {
            const article = await generateOne(guidance, style, i, 0, presetImages)
            return article
          } finally {
            done++
            setLoadingText(`AI 并行生成中 ${done}/${styles.length}...`)
          }
        })
      )

      const list: GeneratedArticle[] = []
      const failures: string[] = []
      results.forEach((r, i) => {
        if (r.status === "fulfilled") {
          list.push(r.value)
        } else {
          const err = r.reason
          const msg = err instanceof Error ? err.message : String(err)
          console.warn(`第 ${i + 1} 篇生成失败:`, err)
          failures.push(`第 ${i + 1} 篇失败:${msg}`)
        }
      })
      // 按原风格顺序排回
      list.sort((a, b) => a.id - b.id)

      if (failures.length > 0) {
        setError(failures.join("\n"))
      }
      if (list.length === 0) throw new Error("所有文章都生成失败")
      setArticles(list)
      setStep("result")
    } catch (err) {
      setError((prev) => {
        const msg = err instanceof Error ? err.message : "生成失败"
        return prev ? `${prev}\n${msg}` : msg
      })
      setStep("input")
    } finally {
      setLoading(false)
    }
  }

  const handleRegenerate = async (index: number) => {
    if (!useAI || !isConfigured()) {
      setError("CC 未配置,无法重新生成")
      return
    }
    const target = articles[index]
    if (!target) return
    setRegeneratingId(index)
    setError(null)
    try {
      const guidance = await fetchGuidance()
      const style = { id: target.styleId, label: target.style, angle: target.angle }
      const seedOffset = Math.floor((index + 1) * 13 + articles.length * 3 + Math.random() * 100)
      const presetImages = assets
        .filter((a) => selectedAssetIds.includes(a.id))
        .map((a) => a.url)
      const fresh = await generateOne(guidance, style, index, seedOffset, presetImages)
      // 重生成后重置入库状态
      fresh.storedId = null
      setArticles((prev) => prev.map((a, i) => (i === index ? fresh : a)))
    } catch (err) {
      setError(`第 ${index + 1} 篇重生成失败:${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setRegeneratingId(null)
    }
  }

  // 把 blocks 序列化为纯文本(复制用)
  const serializeToText = (a: GeneratedArticle): string => {
    const parts: string[] = [`# ${a.title}`, ""]
    if (a.summary) parts.push(`> ${a.summary}`, "")
    for (const b of a.blocks) {
      if (b.type === "text") {
        if (b.heading) parts.push(`## ${b.heading}`, "")
        parts.push(b.content, "")
      } else if (b.imageUrl) {
        parts.push(`![${b.alt || "配图"}](${b.imageUrl})`, "")
        if (b.caption) parts.push(`> ${b.caption}`, "")
      } else {
        parts.push(`[配图占位: ${b.alt || b.imagePrompt.slice(0, 30)}]`, `> 提示:${b.imagePrompt}`, "")
      }
    }
    if (a.keywords.length > 0) parts.push(`---`, `关键词:${a.keywords.join(", ")}`)
    return parts.join("\n")
  }

  const handleCopy = (article: GeneratedArticle) => {
    navigator.clipboard.writeText(serializeToText(article))
    setCopiedIndex(article.id)
    setTimeout(() => setCopiedIndex(null), 2000)
  }

  const performSave = async (index: number) => {
    const a = articles[index]
    if (!a || a.storedId != null) return
    setArticles((prev) => prev.map((x, i) => (i === index ? { ...x, storing: true } : x)))
    try {
      const { id } = await createArticle({
        title: a.title,
        summary: a.summary,
        contentBlocks: a.blocks,
        keywords: a.keywords.join(", "),
        style: a.style,
        angle: a.angle,
        sourceFileIds: selectedFileIds,
        createdBy: "geo-writer",
      })
      setArticles((prev) =>
        prev.map((x, i) => (i === index ? { ...x, storedId: id, storing: false } : x))
      )
    } catch (err) {
      setArticles((prev) => prev.map((x, i) => (i === index ? { ...x, storing: false } : x)))
      setError(`入库失败:${err instanceof Error ? err.message : "未知错误"}`)
    }
  }

  const toggleFileSelection = (id: number) => {
    setSelectedFileIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const toggleArticleSelection = (id: number) => {
    setSelectedArticleIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  // 点击文章标题 → 拉取全文并弹预览
  const openArticlePreview = async (id: number, titleFallback: string) => {
    setPreviewError(null)
    setPreviewLoading(true)
    setPreviewArticle({ id, title: titleFallback, summary: "", blocks: [] })
    try {
      const r = await fetch(`/api/article-kb/${id}`)
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const j = (await r.json()) as {
        item: {
          id: number
          title: string
          summary: string
          content_blocks: ReviewArticleBlock[]
        }
      }
      setPreviewArticle({
        id: j.item.id,
        title: j.item.title,
        summary: j.item.summary || "",
        blocks: Array.isArray(j.item.content_blocks) ? j.item.content_blocks : [],
      })
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "加载失败")
    } finally {
      setPreviewLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <h1 className="text-3xl font-bold text-gray-900">✍️ GEO 文章生成器</h1>
              <span className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-sm">
                知识库驱动
              </span>
            </div>
            <p className="text-gray-600">
              基于知识库文件生成多风格图文文章,预览确认后入库,进入医学→法务两级审核
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${
                useAI ? "bg-green-100 text-green-700" : "bg-yellow-100 text-yellow-700"
              }`}
              title="修改 CC 配置请编辑 src/lib/geo/cc-config.ts"
            >
              <Cpu className="w-4 h-4" />
              {useAI ? "CC 已就绪" : "CC 未配置"}
            </div>
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${
                dbReachable
                  ? "bg-green-100 text-green-700"
                  : dbReachable === false
                  ? "bg-red-100 text-red-700"
                  : "bg-gray-100 text-gray-700"
              }`}
            >
              <Database className="w-4 h-4" />
              {dbReachable
                ? `DB 已连接 · ${activeFileCount} 文件 · ${activeArticleCount} 文章`
                : dbReachable === false
                ? "DB 未连接"
                : "检测中..."}
            </div>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 p-4 bg-red-50 border border-red-200 rounded-lg text-red-600">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <span className="whitespace-pre-line">{error}</span>
          </div>
        )}

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1">
            {step === "input" && (
              <Card className="sticky top-8">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <FolderOpen className="w-5 h-5" />
                    选择数据源
                  </CardTitle>
                  <CardDescription>
                    从"知识库文件"与"文章知识库"混合多选,AI 将以其内容为唯一事实来源生成文章
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* 合计信息 */}
                  <div className="text-xs text-gray-600 p-2 bg-purple-50 border border-purple-200 rounded">
                    共选 <strong>{selectedFileIds.length}</strong> 文件 +{" "}
                    <strong>{selectedArticleIds.length}</strong> 文章 ·{" "}
                    <strong>{totalSelectedChars.toLocaleString()}</strong> 字将拼入提示词
                  </div>

                  {/* Tab 切换 */}
                  <div className="flex text-xs border rounded overflow-hidden">
                    <button
                      onClick={() => setSourceTab("files")}
                      className={`flex-1 px-2 py-1.5 flex items-center justify-center gap-1 ${
                        sourceTab === "files"
                          ? "bg-purple-600 text-white"
                          : "bg-white text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      文件 ({selectedFileIds.length}/{activeFileCount})
                    </button>
                    <button
                      onClick={() => setSourceTab("articles")}
                      className={`flex-1 px-2 py-1.5 flex items-center justify-center gap-1 ${
                        sourceTab === "articles"
                          ? "bg-purple-600 text-white"
                          : "bg-white text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      文章 ({selectedArticleIds.length}/{activeArticleCount})
                    </button>
                  </div>

                  {sourceTab === "files" ? (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-500">
                          文件字数 {totalSelectedFileChars.toLocaleString()}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setSelectedFileIds(knowledgeFiles.map((f) => f.id))}
                            className="text-purple-600 hover:underline"
                          >
                            全选
                          </button>
                          <span className="text-gray-300">·</span>
                          <button
                            onClick={() => setSelectedFileIds([])}
                            className="text-gray-500 hover:underline"
                          >
                            清空
                          </button>
                        </div>
                      </div>

                      <div className="max-h-64 overflow-y-auto space-y-1 border rounded-lg p-2">
                        {knowledgeFiles.length === 0 ? (
                          <div className="text-center text-gray-400 py-6 text-sm">
                            暂无文件,请先在 GEO 优化器上传知识库
                          </div>
                        ) : (
                          knowledgeFiles
                            .slice(
                              (filePage - 1) * SOURCE_PAGE_SIZE,
                              filePage * SOURCE_PAGE_SIZE
                            )
                            .map((f) => (
                            <label
                              key={f.id}
                              className={`flex items-center gap-2 p-2 rounded cursor-pointer text-sm transition-colors ${
                                selectedFileIds.includes(f.id)
                                  ? "bg-purple-50 border border-purple-200"
                                  : "hover:bg-gray-50"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selectedFileIds.includes(f.id)}
                                onChange={() => toggleFileSelection(f.id)}
                              />
                              <FileText className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                              <div className="flex-1 min-w-0">
                                <div className="truncate font-medium">{f.original_name}</div>
                                <div className="text-xs text-gray-500 flex items-center gap-2">
                                  <span>{f.char_count.toLocaleString()} 字</span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <Layers className="w-3 h-3" />
                                    {f.chunk_count}
                                  </span>
                                </div>
                              </div>
                            </label>
                          ))
                        )}
                      </div>
                      {knowledgeFiles.length > SOURCE_PAGE_SIZE && (
                        <Pagination
                          page={filePage}
                          pageSize={SOURCE_PAGE_SIZE}
                          total={knowledgeFiles.length}
                          onPageChange={setFilePage}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-500">
                          文章字数 {totalSelectedArticleChars.toLocaleString()}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setSelectedArticleIds(kbArticles.map((a) => a.id))}
                            className="text-purple-600 hover:underline"
                          >
                            全选
                          </button>
                          <span className="text-gray-300">·</span>
                          <button
                            onClick={() => setSelectedArticleIds([])}
                            className="text-gray-500 hover:underline"
                          >
                            清空
                          </button>
                        </div>
                      </div>

                      <div className="max-h-64 overflow-y-auto space-y-1 border rounded-lg p-2">
                        {kbArticles.length === 0 ? (
                          <div className="text-center text-gray-400 py-6 text-sm">
                            文章知识库为空。请到 /review 审核通过后点「启用进入文章知识库」
                          </div>
                        ) : (
                          kbArticles
                            .slice(
                              (articlePage - 1) * SOURCE_PAGE_SIZE,
                              articlePage * SOURCE_PAGE_SIZE
                            )
                            .map((a) => (
                            <label
                              key={a.id}
                              className={`flex items-center gap-2 p-2 rounded cursor-pointer text-sm transition-colors ${
                                selectedArticleIds.includes(a.id)
                                  ? "bg-purple-50 border border-purple-200"
                                  : "hover:bg-gray-50"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selectedArticleIds.includes(a.id)}
                                onChange={() => toggleArticleSelection(a.id)}
                              />
                              <BookOpen className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                              <div className="flex-1 min-w-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                    openArticlePreview(a.id, a.title)
                                  }}
                                  className="block truncate font-medium text-left text-purple-700 hover:text-purple-900 hover:underline w-full"
                                  title="点击查看全文"
                                >
                                  {a.title}
                                </button>
                                <div className="text-xs text-gray-500 flex items-center gap-2">
                                  <span>{a.char_count.toLocaleString()} 字</span>
                                  {a.keywords && (
                                    <span className="truncate">· {a.keywords}</span>
                                  )}
                                </div>
                              </div>
                            </label>
                          ))
                        )}
                      </div>
                      {kbArticles.length > SOURCE_PAGE_SIZE && (
                        <Pagination
                          page={articlePage}
                          pageSize={SOURCE_PAGE_SIZE}
                          total={kbArticles.length}
                          onPageChange={setArticlePage}
                        />
                      )}
                    </>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-sm font-medium flex items-center gap-1.5">
                        <Images className="w-4 h-4 text-purple-600" />
                        公司图例(可选)
                      </label>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="text-gray-500">
                          已选 {selectedAssetIds.length}/{assets.length}
                        </span>
                        {assets.length > 0 && (
                          <>
                            <button
                              onClick={() => setSelectedAssetIds(assets.map((a) => a.id))}
                              className="text-purple-600 hover:underline"
                            >
                              全选
                            </button>
                            <button
                              onClick={() => setSelectedAssetIds([])}
                              className="text-gray-500 hover:underline"
                            >
                              清空
                            </button>
                          </>
                        )}
                        <a
                          href="/asset-library"
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline inline-flex items-center gap-0.5"
                        >
                          管理
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                    <p className="text-xs text-gray-400 mb-2">
                      勾选的图片会作为**参考图**传给生图模型,结合每张图的场景提示词生成符合公司形象的插图。未勾选时,仅按提示词纯文生图。
                    </p>
                    {assets.length === 0 ? (
                      <div className="text-xs text-gray-400 p-3 bg-gray-50 rounded border">
                        资源库为空。到{" "}
                        <a href="/asset-library" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">
                          图片资源库
                        </a>{" "}
                        上传公司图例 / 设备图。
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 p-2 border rounded bg-gray-50">
                          {assets
                            .slice((assetPage - 1) * ASSET_PAGE_SIZE, assetPage * ASSET_PAGE_SIZE)
                            .map((a) => {
                              const active = selectedAssetIds.includes(a.id)
                              return (
                                <button
                                  key={a.id}
                                  type="button"
                                  onClick={() =>
                                    setSelectedAssetIds((prev) =>
                                      prev.includes(a.id)
                                        ? prev.filter((x) => x !== a.id)
                                        : [...prev, a.id]
                                    )
                                  }
                                  onMouseEnter={(e) =>
                                    setAssetHover({
                                      url: a.url,
                                      name: a.name,
                                      x: e.clientX,
                                      y: e.clientY,
                                    })
                                  }
                                  onMouseMove={(e) =>
                                    setAssetHover((h) =>
                                      h && h.url === a.url ? { ...h, x: e.clientX, y: e.clientY } : h
                                    )
                                  }
                                  onMouseLeave={() => setAssetHover(null)}
                                  title={a.name}
                                  className={`relative block w-full aspect-square rounded-md overflow-hidden border-2 bg-white transition p-0 ${
                                    active
                                      ? "border-purple-500 ring-2 ring-purple-200"
                                      : "border-gray-200 hover:border-purple-300"
                                  }`}
                                >
                                  <img
                                    src={a.url}
                                    alt={a.name}
                                    className="absolute inset-0 w-full h-full object-contain p-1.5"
                                    loading="lazy"
                                  />
                                  {active && (
                                    <div className="absolute top-1 right-1 z-10 bg-purple-500 text-white rounded-full w-5 h-5 flex items-center justify-center shadow">
                                      <Check className="w-3.5 h-3.5" />
                                    </div>
                                  )}
                                </button>
                              )
                            })}
                        </div>
                        {assets.length > ASSET_PAGE_SIZE && (
                          <div className="mt-2">
                            <Pagination
                              page={assetPage}
                              pageSize={ASSET_PAGE_SIZE}
                              total={assets.length}
                              onPageChange={setAssetPage}
                            />
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div>
                    <label className="text-sm font-medium mb-1 block">生成篇数(1-6)</label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={articleCount}
                      onChange={(e) =>
                        setArticleCount(Math.max(1, Math.min(6, parseInt(e.target.value) || 1)))
                      }
                      className="w-24 px-3 py-2 border rounded-lg bg-background text-center"
                    />
                    <p className="text-xs text-gray-400 mt-1">
                      不同篇会使用不同风格:专业分析 / 新闻资讯 / 指南教程 / 评测对比 / 故事案例 / 问答解疑
                    </p>
                  </div>

                  <NeonButton
                    color="blue"
                    onClick={handleGenerate}
                    disabled={loading || !hasAnySelection}
                    className="w-full"
                  >
                    <Wand2 className="w-4 h-4 mr-2" />
                    生成 {articleCount} 篇文章
                  </NeonButton>
                </CardContent>
              </Card>
            )}

            {step === "generating" && (
              <Card>
                <CardContent className="py-16 text-center">
                  <Loader2 className="w-16 h-16 mx-auto mb-4 text-purple-500 animate-spin" />
                  <h3 className="text-xl font-medium mb-2">{loadingText || "生成中..."}</h3>
                  <p className="text-gray-500">AI 正在基于知识库产出图文内容...</p>
                </CardContent>
              </Card>
            )}

            {step === "result" && articles.length > 0 && (
              <Card className="sticky top-8">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5" />
                    生成完成
                  </CardTitle>
                  <CardDescription>共 {articles.length} 篇,可预览 / 复制 / 入库</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="text-xs text-gray-500 leading-relaxed p-2 bg-gray-50 rounded">
                    入库后文章状态为
                    <strong className="text-yellow-700 mx-1">待审核</strong>,需通过医学一审 + 法务二审后才会置为
                    <strong className="text-green-700 mx-1">有效</strong>。PR 可查看已进入任一审的文章。
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setStep("input")
                      setArticles([])
                      setError(null)
                    }}
                    className="w-full"
                  >
                    <RefreshCw className="w-4 h-4 mr-2" />
                    重新生成
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>

          <div className="lg:col-span-2">
            {step === "input" && (
              <Card>
                <CardContent className="py-16 text-center">
                  <FileText className="w-16 h-16 mx-auto mb-4 text-gray-300" />
                  <h3 className="text-xl font-medium text-gray-600 mb-2">等待生成</h3>
                  <p className="text-gray-400">左侧选择知识库文件与生成篇数,点击"生成文章"</p>
                </CardContent>
              </Card>
            )}

            {step === "generating" && (
              <Card>
                <CardContent className="py-16 text-center">
                  <Loader2 className="w-16 h-16 mx-auto mb-4 text-purple-500 animate-spin" />
                  <h3 className="text-xl font-medium mb-2">{loadingText || "AI 生成中..."}</h3>
                </CardContent>
              </Card>
            )}

            {step === "result" && articles.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {articles.map((a, i) => (
                    <button
                      key={a.id}
                      onClick={() => setActiveTab(i)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        activeTab === i
                          ? "bg-purple-600 text-white"
                          : "bg-white text-gray-600 hover:bg-gray-100 border"
                      }`}
                    >
                      {a.style}
                      {a.storedId != null && (
                        <span className="ml-1 text-xs">✓</span>
                      )}
                    </button>
                  ))}
                </div>

                {articles[activeTab] && (
                  <ArticleCard
                    article={articles[activeTab]}
                    onPreview={() => setPreviewIndex(activeTab)}
                    onCopy={() => handleCopy(articles[activeTab])}
                    copied={copiedIndex === articles[activeTab].id}
                    onRegenerate={() => handleRegenerate(activeTab)}
                    regenerating={regeneratingId === activeTab}
                    onSave={() => setConfirmSaveIndex(activeTab)}
                  />
                )}

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">全部文章一键操作</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {articles.map((a, i) => (
                        <div key={a.id} className="flex items-center gap-2 p-3 border rounded-lg">
                          <div className="flex-1 min-w-0 mr-2">
                            <div className="text-sm font-medium truncate">{a.style}</div>
                            <div className="text-xs text-gray-500 truncate">{a.title}</div>
                            {a.storedId != null && (
                              <div className="text-xs text-green-600 mt-0.5">
                                已入库 #{a.storedId} · 待审核
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setPreviewIndex(i)}
                              title="预览"
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRegenerate(i)}
                              disabled={regeneratingId === i}
                              title="重新生成"
                            >
                              {regeneratingId === i ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <RotateCw className="w-4 h-4" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleCopy(a)}
                              title="复制"
                            >
                              {copiedIndex === a.id ? (
                                <Check className="w-4 h-4 text-green-600" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </Button>
                            <Button
                              variant={a.storedId != null ? "outline" : "default"}
                              size="sm"
                              onClick={() => setConfirmSaveIndex(i)}
                              disabled={a.storing || a.storedId != null}
                              title={a.storedId != null ? "已入库" : "入库到文章知识库"}
                            >
                              {a.storing ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : a.storedId != null ? (
                                <Check className="w-4 h-4 text-green-600" />
                              ) : (
                                <Save className="w-4 h-4" />
                              )}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 预览 Dialog */}
      <Dialog
        open={previewIndex !== null}
        onOpenChange={(open) => !open && setPreviewIndex(null)}
      >
        <DialogContent className="max-w-4xl max-h-[90vh]">
          {previewIndex !== null && articles[previewIndex] && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 flex-wrap">
                  <Sparkles className="w-5 h-5" />
                  文章预览
                  <span className="text-xs px-2 py-0.5 bg-purple-100 text-purple-700 rounded font-normal">
                    {articles[previewIndex].style}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  {articles[previewIndex].blocks.length} 个 block(
                  {articles[previewIndex].blocks.filter((b) => b.type === "text").length} 文本 +{" "}
                  {articles[previewIndex].blocks.filter((b) => b.type === "image").length} 图片)
                </DialogDescription>
              </DialogHeader>
              <div className="overflow-y-auto max-h-[65vh] -mx-2 px-2">
                <ArticlePreview
                  title={articles[previewIndex].title}
                  summary={articles[previewIndex].summary}
                  blocks={articles[previewIndex].blocks}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPreviewIndex(null)}>
                  关闭
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 入库确认 Dialog */}
      <Dialog
        open={confirmSaveIndex !== null}
        onOpenChange={(open) => !open && setConfirmSaveIndex(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Save className="w-5 h-5 text-blue-600" />
              确认入库
            </DialogTitle>
            <DialogDescription>
              入库后文章会进入
              <strong className="mx-1 text-yellow-700">待审核</strong>
              状态,由医学审核员先做一审、法务审核员再做二审。审核通过前不会对外发布。
            </DialogDescription>
          </DialogHeader>
          {confirmSaveIndex !== null && articles[confirmSaveIndex] && (
            <div className="p-3 bg-gray-50 rounded-lg text-sm space-y-1">
              <div>
                <span className="text-gray-500">标题:</span>
                <span className="font-medium">{articles[confirmSaveIndex].title}</span>
              </div>
              <div>
                <span className="text-gray-500">风格:</span>
                {articles[confirmSaveIndex].style}
              </div>
              <div>
                <span className="text-gray-500">来源文件:</span>
                {selectedFileIds.length} 个
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmSaveIndex(null)}>
              取消
            </Button>
            <Button
              onClick={async () => {
                if (confirmSaveIndex != null) {
                  const idx = confirmSaveIndex
                  setConfirmSaveIndex(null)
                  await performSave(idx)
                }
              }}
            >
              确认入库
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 文章知识库 - 全文预览 Dialog */}
      <Dialog
        open={previewArticle !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewArticle(null)
            setPreviewError(null)
          }
        }}
      >
        <DialogContent className="max-w-4xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-purple-600" />
              文章全文预览
            </DialogTitle>
            <DialogDescription>
              {previewArticle
                ? `#${previewArticle.id} · ${previewArticle.title}`
                : "加载中..."}
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-y-auto max-h-[68vh] -mx-2 px-2">
            {previewLoading ? (
              <div className="py-16 text-center">
                <Loader2 className="w-8 h-8 mx-auto animate-spin text-purple-500 mb-2" />
                <div className="text-sm text-gray-500">加载中...</div>
              </div>
            ) : previewError ? (
              <div className="p-3 bg-red-50 border border-red-200 rounded text-red-600 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                {previewError}
              </div>
            ) : previewArticle ? (
              <ArticlePreview
                title={previewArticle.title}
                summary={previewArticle.summary}
                blocks={previewArticle.blocks}
              />
            ) : null}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setPreviewArticle(null)
                setPreviewError(null)
              }}
            >
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 图库缩略图鼠标悬停放大预览(浮层跟随鼠标) */}
      {assetHover && (
        <div
          className="fixed z-[100] pointer-events-none"
          style={{
            left: Math.min(assetHover.x + 16, window.innerWidth - 320),
            top: Math.min(assetHover.y + 16, window.innerHeight - 320),
          }}
        >
          <div className="bg-white border border-gray-200 rounded-lg shadow-2xl p-2">
            <img
              src={assetHover.url}
              alt={assetHover.name}
              className="max-w-[300px] max-h-[300px] object-contain rounded"
            />
            <div className="mt-1 text-xs text-gray-600 truncate max-w-[300px]">
              {assetHover.name}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// --- 单篇文章卡片 ---
interface ArticleCardProps {
  article: GeneratedArticle
  copied: boolean
  regenerating: boolean
  onPreview: () => void
  onCopy: () => void
  onRegenerate: () => void
  onSave: () => void
}

function ArticleCard({
  article,
  copied,
  regenerating,
  onPreview,
  onCopy,
  onRegenerate,
  onSave,
}: ArticleCardProps) {
  const textBlocks = article.blocks.filter((b) => b.type === "text").length
  const imgBlocks = article.blocks.filter((b) => b.type === "image").length

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex-1 min-w-0">
            <CardTitle className="text-lg truncate">{article.title}</CardTitle>
            <CardDescription className="mt-1">
              <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded text-xs mr-2">
                {article.style}
              </span>
              {textBlocks} 文本 · {imgBlocks} 图片
              {article.storedId != null && (
                <span className="ml-2 text-green-700 text-xs">
                  · 已入库 #{article.storedId} · 待审核
                </span>
              )}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <Button variant="outline" size="sm" onClick={onPreview}>
              <Eye className="w-4 h-4 mr-1" />
              全文预览
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onRegenerate}
              disabled={regenerating}
            >
              {regenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RotateCw className="w-4 h-4" />
              )}
              <span className="ml-1">重新生成</span>
            </Button>
            <Button variant="outline" size="sm" onClick={onCopy}>
              {copied ? (
                <Check className="w-4 h-4 text-green-600" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </Button>
            <Button
              variant={article.storedId != null ? "outline" : "default"}
              size="sm"
              onClick={onSave}
              disabled={article.storing || article.storedId != null}
            >
              {article.storing ? (
                <Loader2 className="w-4 h-4 mr-1 animate-spin" />
              ) : article.storedId != null ? (
                <Check className="w-4 h-4 mr-1 text-green-600" />
              ) : (
                <Save className="w-4 h-4 mr-1" />
              )}
              {article.storedId != null ? "已入库" : "入库"}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="max-h-96 overflow-y-auto border rounded-lg p-4 bg-white">
          <ArticlePreview
            title={article.title}
            summary={article.summary}
            blocks={article.blocks}
          />
        </div>
      </CardContent>
    </Card>
  )
}

export default GEOWriter
