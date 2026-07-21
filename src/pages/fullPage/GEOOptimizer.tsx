"use client"

import React, { useState, useEffect, useMemo, useCallback } from "react"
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
import { Textarea } from "@/components/ui/textarea"
import {
  analyzeContent,
  getScoreGrade,
  toScoreFeedback,
  type ContentAnalysisResult,
} from "@/lib/geo"
import {
  fetchUrlContent,
  generateOptimizedContent,
  getSchemaTemplate,
  generateLLMSFromContent,
  type FetchedContent,
} from "@/lib/geo/url-fetcher"
import {
  optimizeWithAI,
  regenerateTitles,
  regenerateContent,
  regenerateFAQs,
  regenerateSchema,
  regenerateLLMS,
  refineByScore,
  chunkDocumentWithAI,
  isConfigured,
  type TitleCandidate,
  type FAQPair,
  type PromptContext,
} from "@/lib/geo"
import {
  isServerReachable,
  createRecord,
  patchRecord,
  upsertBlock,
  listRecords,
  getRecord,
  getStats,
  addFeedback,
  deleteRecord,
  deleteAllRecords,
  listKnowledge,
  uploadKnowledge,
  parseKnowledgeFile,
  patchKnowledge,
  deleteKnowledge,
  listKnowledgeChunks,
  getKnowledgeForOptimize,
  type OptimizationRecordRow,
  type RecordDetail,
  type StatsResponse,
  type FeedbackRow,
  type KnowledgeFileRow,
  type KnowledgeChunkRow,
} from "@/lib/geo/db-client"
import {
  Search, Globe, Loader2, Sparkles, ArrowRight, CheckCircle,
  XCircle, AlertTriangle, RefreshCw, BarChart3, TrendingUp,
  Zap, FileText, Code, Copy, Check, Link2, AlertCircle,
  BookOpen, Cpu, RotateCw, ListChecks, Database, Save, Star, MessageSquare,
  Upload, Trash2, ChevronDown, ChevronUp, FolderOpen, Eye, ShieldAlert, Layers,
} from "lucide-react"

interface OptimizedBundle {
  originalTitle: string
  originalContent: string
  optimizedTitle: string
  optimizedContent: string
  tldr: string
  faqs: FAQPair[]
  changes: string[]
  seoSuggestions: string[]
  schema: Record<string, unknown>
  schemaType: string
  llmsText: string
}

const DIMENSION_META: Array<{ key: keyof ContentAnalysisResult; label: string }> = [
  { key: "completeness", label: "完整性" },
  { key: "richness", label: "丰富度" },
  { key: "freshness", label: "新鲜度" },
  { key: "authority", label: "权威性" },
  { key: "compatibility", label: "兼容性" },
  { key: "aiReadability", label: "AI可读性" },
]

function dimColor(score: number): string {
  if (score >= 80) return "bg-green-500"
  if (score >= 60) return "bg-yellow-500"
  if (score >= 40) return "bg-orange-500"
  return "bg-red-500"
}

function formatDate(dt: string | Date): string {
  try {
    const d = typeof dt === "string" ? new Date(dt) : dt
    return d.toLocaleString("zh-CN", { hour12: false })
  } catch {
    return String(dt)
  }
}

function GEOOptimizer() {
  const [url, setUrl] = useState("")
  const [loading, setLoading] = useState(false)
  const [loadingText, setLoadingText] = useState("")
  const [currentStep, setCurrentStep] = useState<"input" | "analyzing" | "optimize" | "result">("input")
  const [bundle, setBundle] = useState<OptimizedBundle | null>(null)
  const [currentRecordId, setCurrentRecordId] = useState<number | null>(null)
  const [analysisResult, setAnalysisResult] = useState<ContentAnalysisResult | null>(null)
  const [optimizedScore, setOptimizedScore] = useState<ContentAnalysisResult | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [fetchedContent, setFetchedContent] = useState<FetchedContent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [inputMode, setInputMode] = useState<"url" | "manual">("url")
  const [manualContent, setManualContent] = useState({ title: "", content: "", keywords: "" })
  const [useAI, setUseAI] = useState(false)

  // 服务端连通性 + 历史列表 + 统计
  const [dbReachable, setDbReachable] = useState<boolean | null>(null)
  const [historyRows, setHistoryRows] = useState<OptimizationRecordRow[]>([])
  const [stats, setStats] = useState<StatsResponse>({ total: 0, avgDelta: 0, maxScore: 0 })

  // 知识库
  const [knowledgeFiles, setKnowledgeFiles] = useState<KnowledgeFileRow[]>([])
  const [knowledgePanelOpen, setKnowledgePanelOpen] = useState(true)
  const [knowledgeUploading, setKnowledgeUploading] = useState(false)
  const [knowledgeError, setKnowledgeError] = useState<string | null>(null)
  // 上传阶段的实时进度提示("1/3 · 解析中...")
  const [knowledgeProgress, setKnowledgeProgress] = useState<string>("")
  // 优化时勾选的文件 id;分析阶段允许用户选,优化/精修/重生成时会用这些 id 拉合并文本
  const [selectedKnowledgeIds, setSelectedKnowledgeIds] = useState<number[]>([])
  // 查看单文件分块的 Dialog 状态
  const [chunksDialog, setChunksDialog] = useState<{
    file: { id: number; original_name: string } | null
    chunks: KnowledgeChunkRow[]
    loading: boolean
  }>({ file: null, chunks: [], loading: false })

  // 历史/详情 Dialog 状态
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false)
  const [detailRecord, setDetailRecord] = useState<RecordDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  // 子区块状态
  const [titleCandidates, setTitleCandidates] = useState<TitleCandidate[]>([])
  const [titleVariant, setTitleVariant] = useState(0)
  const [regenerating, setRegenerating] = useState<string | null>(null)

  // 当前记录的"实际效果反馈"输入
  const [feedbackNote, setFeedbackNote] = useState("")
  const [feedbackRating, setFeedbackRating] = useState<number | null>(null)
  const [feedbackUseForTraining, setFeedbackUseForTraining] = useState(true)
  const [feedbackSaving, setFeedbackSaving] = useState(false)
  const [feedbackSavedAt, setFeedbackSavedAt] = useState<number | null>(null)

  const refreshHistoryAndStats = useCallback(async () => {
    try {
      const [list, s] = await Promise.all([listRecords(20, 0), getStats()])
      setHistoryRows(list.items)
      setStats(s)
    } catch (err) {
      // 服务挂掉就静默,不打扰主流程
      console.warn("refresh history failed", err)
    }
  }, [])

  const refreshKnowledge = useCallback(async () => {
    try {
      const { items } = await listKnowledge()
      setKnowledgeFiles(items)
    } catch (err) {
      console.warn("refresh knowledge failed", err)
    }
  }, [])

  const handleDeleteRecord = useCallback(
    async (id: number) => {
      if (!window.confirm(`确定删除记录 #${id}?(逻辑删除,数据仍在库中)`)) return
      try {
        await deleteRecord(id)
        // 若删的是当前正在展示的记录,把 UI 相关状态清掉
        setCurrentRecordId((cur) => (cur === id ? null : cur))
        setDetailRecord((cur) => (cur?.record.id === id ? null : cur))
        await refreshHistoryAndStats()
      } catch (err) {
        setError(`删除失败: ${err instanceof Error ? err.message : "未知错误"}`)
      }
    },
    [refreshHistoryAndStats]
  )

  const handleDeleteAllRecords = useCallback(async () => {
    if (
      !window.confirm(
        "确定清空全部优化历史?\n\n所有记录会被逻辑删除(is_deleted=1,数据仍保留在数据库中,便于回滚)。"
      )
    ) {
      return
    }
    try {
      const r = await deleteAllRecords()
      // 清空正在展示的记录相关状态
      setCurrentRecordId(null)
      setDetailRecord(null)
      await refreshHistoryAndStats()
      setError(null)
      console.log(`[清空] 已软删 ${r.affected} 条`)
    } catch (err) {
      setError(`清空失败: ${err instanceof Error ? err.message : "未知错误"}`)
    }
  }, [refreshHistoryAndStats])

  useEffect(() => {
    setUseAI(isConfigured())
    isServerReachable().then(async (ok) => {
      setDbReachable(ok)
      if (ok) {
        await Promise.all([refreshHistoryAndStats(), refreshKnowledge()])
      }
    })
  }, [refreshHistoryAndStats, refreshKnowledge])

  // 阻止浏览器默认的"拖文件到窗口就打开"行为
  // 否则如果用户没拖准到虚线框上,页面会被文件内容替换掉
  useEffect(() => {
    const preventDefault = (e: DragEvent) => {
      e.preventDefault()
    }
    window.addEventListener("dragover", preventDefault)
    window.addEventListener("drop", preventDefault)
    return () => {
      window.removeEventListener("dragover", preventDefault)
      window.removeEventListener("drop", preventDefault)
    }
  }, [])

  const promptContext: PromptContext | null = useMemo(() => {
    if (!fetchedContent) return null
    return {
      originalTitle: fetchedContent.title || manualContent.title,
      originalContent: fetchedContent.content || manualContent.content,
      keywords: fetchedContent.keywords.length > 0
        ? fetchedContent.keywords
        : manualContent.keywords.split(",").map((k) => k.trim()).filter(Boolean),
      url: fetchedContent.url,
    }
  }, [fetchedContent, manualContent])

  // 每次调用 LLM 前拉一次"当前选中文件"的合并文本,拼进 promptContext.guidance
  // 未选中文件则不注入 guidance,行为完全等同于纯提示词优化
  const withGuidance = useCallback(async (ctx: PromptContext): Promise<PromptContext> => {
    if (!dbReachable || selectedKnowledgeIds.length === 0) return ctx
    try {
      const active = await getKnowledgeForOptimize(selectedKnowledgeIds)
      if (!active.combined) return ctx
      return { ...ctx, guidance: active.combined }
    } catch (err) {
      console.warn("加载知识库失败,跳过指导注入", err)
      return ctx
    }
  }, [dbReachable, selectedKnowledgeIds])

  // 用优化后的内容重新评分(把生成的 schema/llms 都算上)
  const scoreOptimized = (b: OptimizedBundle): ContentAnalysisResult => {
    return analyzeContent({
      title: b.optimizedTitle,
      content:
        b.optimizedContent +
        (b.faqs.length
          ? "\n\n## 常见问题\n" + b.faqs.map((f) => `**Q: ${f.q}**\nA: ${f.a}`).join("\n\n")
          : ""),
      keywords: promptContext?.keywords || [],
      publishedAt: fetchedContent?.publishedAt,
      hasSchema: Object.keys(b.schema || {}).length > 0,
      hasStructuredData: Boolean(b.llmsText),
    })
  }

  // --- 分析阶段 ---
  const handleAnalyze = async () => {
    setError(null)
    if (inputMode === "manual") {
      if (!manualContent.content) {
        setError("请输入内容")
        return
      }
      setLoading(true)
      setCurrentStep("analyzing")
      const content: FetchedContent = {
        url: url || "manual-input",
        title: manualContent.title,
        description: "",
        content: manualContent.content,
        keywords: manualContent.keywords.split(",").map((k) => k.trim()).filter(Boolean),
        h1: [], h2: [], links: [], images: [],
      }
      setFetchedContent(content)
      setLoadingText("正在分析内容...")
      await new Promise((r) => setTimeout(r, 300))
      const result = analyzeContent({
        title: content.title,
        content: content.content,
        keywords: content.keywords,
        hasSchema: false,
        hasStructuredData: false,
      })
      setAnalysisResult(result)
      setLoading(false)
      // 分析完毕:预选所有 is_active 文件,用户可在优化前再调整
      setSelectedKnowledgeIds(knowledgeFiles.filter((f) => f.is_active === 1).map((f) => f.id))
      setCurrentStep("optimize")
      return
    }

    if (!url) return
    setLoading(true)
    setLoadingText("正在获取网页内容...")
    setCurrentStep("analyzing")
    try {
      const content = await fetchUrlContent(url)
      setFetchedContent(content)
      setLoadingText("正在分析内容...")
      const result = analyzeContent({
        title: content.title,
        content: content.content,
        keywords: content.keywords,
        publishedAt: content.publishedAt,
        hasSchema: false,
        hasStructuredData: false,
      })
      setAnalysisResult(result)
      setLoading(false)
      setSelectedKnowledgeIds(knowledgeFiles.filter((f) => f.is_active === 1).map((f) => f.id))
      setCurrentStep("optimize")
    } catch (err) {
      setLoading(false)
      setError(err instanceof Error ? err.message : "获取失败,请尝试手动输入模式")
      setCurrentStep("input")
    }
  }

  // 把 bundle + 评分写入 DB,返回 record id
  const persistInitial = async (b: OptimizedBundle, scoreBefore: number, scoreAfter: ContentAnalysisResult) => {
    if (!dbReachable || !promptContext) return null
    try {
      const { id } = await createRecord({
        sourceUrl: fetchedContent?.url || url || "manual-input",
        inputMode,
        originalTitle: b.originalTitle,
        optimizedTitle: b.optimizedTitle,
        keywords: promptContext.keywords.join(", "),
        aiProvider: "cc",
        useAI,
        originalScore: scoreBefore,
        optimizedScore: scoreAfter.score,
        completeness: scoreAfter.completeness,
        richness: scoreAfter.richness,
        freshness: scoreAfter.freshness,
        authority: scoreAfter.authority,
        compatibility: scoreAfter.compatibility,
        aiReadability: scoreAfter.aiReadability,
        blocks: {
          originalContent: b.originalContent,
          title: b.optimizedTitle,
          content: b.optimizedContent,
          tldr: b.tldr,
          faqs: b.faqs,
          schema: b.schema,
          schemaType: b.schemaType,
          llms: b.llmsText,
          changes: b.changes,
          suggestions: b.seoSuggestions,
          // 追溯:本次优化用到了哪些知识库文件
          knowledgeFileIds: selectedKnowledgeIds,
          knowledgeFiles: knowledgeFiles
            .filter((f) => selectedKnowledgeIds.includes(f.id))
            .map((f) => ({ id: f.id, name: f.original_name, chunkCount: f.chunk_count })),
        },
      })
      await refreshHistoryAndStats()
      return id
    } catch (err) {
      setError(`持久化失败: ${err instanceof Error ? err.message : "未知错误"}`)
      return null
    }
  }

  // 单块更新后同步到 DB
  const persistBlock = async (kind: string, payload: unknown, scoreAfter: ContentAnalysisResult, title?: string) => {
    if (!dbReachable || currentRecordId == null) return
    try {
      await upsertBlock(currentRecordId, kind, payload)
      await patchRecord(currentRecordId, {
        optimizedTitle: title,
        optimizedScore: scoreAfter.score,
        completeness: scoreAfter.completeness,
        richness: scoreAfter.richness,
        freshness: scoreAfter.freshness,
        authority: scoreAfter.authority,
        compatibility: scoreAfter.compatibility,
        aiReadability: scoreAfter.aiReadability,
      })
      await refreshHistoryAndStats()
    } catch (err) {
      console.warn("[persistBlock]", err)
    }
  }

  // --- 全量优化 ---
  const handleOptimize = async () => {
    if (!fetchedContent || !promptContext) return
    setLoading(true)
    setError(null)
    setFeedbackNote("")
    setFeedbackRating(null)
    setFeedbackSavedAt(null)
    try {
      let next: OptimizedBundle
      if (useAI && isConfigured()) {
        setLoadingText("正在调用 CC 大模型优化...")
        const aiResult = await optimizeWithAI(await withGuidance(promptContext))
        next = {
          originalTitle: promptContext.originalTitle,
          originalContent: promptContext.originalContent.substring(0, 2000),
          optimizedTitle: aiResult.optimizedTitle,
          optimizedContent: aiResult.optimizedContent,
          tldr: aiResult.tldr || "",
          faqs: aiResult.faqs || [],
          changes: aiResult.changes,
          seoSuggestions: aiResult.seoSuggestions,
          schema: {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: aiResult.optimizedTitle,
            description: fetchedContent.description,
            keywords: promptContext.keywords.join(", "),
            author: { "@type": "Organization", name: fetchedContent.author || "Your Brand" },
            datePublished: fetchedContent.publishedAt,
          },
          schemaType: "Article",
          llmsText: generateLLMSFromContent(fetchedContent),
        }
      } else {
        setLoadingText("正在生成优化内容...")
        await new Promise((r) => setTimeout(r, 500))
        const local = generateOptimizedContent(fetchedContent)
        next = {
          originalTitle: local.originalTitle,
          originalContent: local.originalContent,
          optimizedTitle: local.optimizedTitle,
          optimizedContent: local.optimizedContent,
          tldr: "",
          faqs: [],
          changes: local.changes,
          seoSuggestions: [],
          schema: {
            "@context": "https://schema.org",
            "@type": "Article",
            headline: local.optimizedTitle,
            description: fetchedContent.description,
            keywords: promptContext.keywords.join(", "),
          },
          schemaType: "Article",
          llmsText: generateLLMSFromContent(fetchedContent),
        }
      }

      setBundle(next)
      const optimized = scoreOptimized(next)
      setOptimizedScore(optimized)

      const id = await persistInitial(next, analysisResult?.score || 0, optimized)
      setCurrentRecordId(id)
      setCurrentStep("result")
    } catch (err) {
      setError(`AI 优化失败: ${err instanceof Error ? err.message : "未知错误"},可点击各模块的'重新生成'重试`)
    } finally {
      setLoading(false)
    }
  }

  // --- 各模块独立重新生成 ---
  const requireAI = (): boolean => {
    if (!useAI || !isConfigured()) {
      setError("CC 未配置,无法使用 AI 重新生成。请编辑 src/lib/geo/cc-config.ts")
      return false
    }
    return true
  }

  const handleRegenTitle = async () => {
    if (!promptContext || !requireAI()) return
    setRegenerating("title")
    setError(null)
    try {
      const candidates = await regenerateTitles(await withGuidance(promptContext), { variant: titleVariant })
      setTitleCandidates(candidates)
      setTitleVariant((v) => v + 1)
    } catch (err) {
      setError(`标题重生成失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setRegenerating(null)
    }
  }

  const applyTitle = (text: string) => {
    if (!bundle) return
    const next = { ...bundle, optimizedTitle: text, schema: { ...bundle.schema, headline: text } }
    setBundle(next)
    const score = scoreOptimized(next)
    setOptimizedScore(score)
    persistBlock("title", text, score, text)
    persistBlock("schema", next.schema, score, text)
  }

  const handleRegenContent = async () => {
    if (!promptContext || !bundle || !requireAI()) return
    setRegenerating("content")
    setError(null)
    try {
      const r = await regenerateContent(await withGuidance(promptContext))
      const next = {
        ...bundle,
        optimizedContent: r.optimizedContent,
        tldr: r.tldr || bundle.tldr,
        changes: r.changes.length ? r.changes : bundle.changes,
      }
      setBundle(next)
      const score = scoreOptimized(next)
      setOptimizedScore(score)
      await persistBlock("content", next.optimizedContent, score)
      if (next.tldr !== bundle.tldr) await persistBlock("tldr", next.tldr, score)
      if (next.changes !== bundle.changes) await persistBlock("changes", next.changes, score)
    } catch (err) {
      setError(`正文重生成失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setRegenerating(null)
    }
  }

  const handleRegenFAQ = async () => {
    if (!promptContext || !bundle || !requireAI()) return
    setRegenerating("faq")
    setError(null)
    try {
      const faqs = await regenerateFAQs(await withGuidance(promptContext))
      const next = { ...bundle, faqs }
      setBundle(next)
      const score = scoreOptimized(next)
      setOptimizedScore(score)
      await persistBlock("faqs", faqs, score)
    } catch (err) {
      setError(`FAQ 重生成失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setRegenerating(null)
    }
  }

  const handleRegenSchema = async () => {
    if (!promptContext || !bundle || !requireAI()) return
    setRegenerating("schema")
    setError(null)
    try {
      const r = await regenerateSchema(await withGuidance(promptContext))
      const next = { ...bundle, schema: r.schema, schemaType: r.schemaType }
      setBundle(next)
      const score = scoreOptimized(next)
      setOptimizedScore(score)
      await persistBlock("schema", r.schema, score)
      await persistBlock("schemaType", r.schemaType, score)
    } catch (err) {
      setError(`Schema 重生成失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setRegenerating(null)
    }
  }

  const handleRegenLLMS = async () => {
    if (!promptContext || !bundle || !requireAI()) return
    setRegenerating("llms")
    setError(null)
    try {
      const llmsText = await regenerateLLMS(await withGuidance(promptContext))
      const next = { ...bundle, llmsText }
      setBundle(next)
      if (optimizedScore) await persistBlock("llms", llmsText, optimizedScore)
    } catch (err) {
      setError(`llms.txt 重生成失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setRegenerating(null)
    }
  }

  const handleRefineByScore = async () => {
    if (!promptContext || !bundle || !optimizedScore || !requireAI()) return
    setRegenerating("refine")
    setError(null)
    try {
      const feedback = toScoreFeedback(optimizedScore)
      const refineCtx = await withGuidance({
        ...promptContext,
        originalTitle: bundle.optimizedTitle,
        originalContent: bundle.optimizedContent,
      })
      const r = await refineByScore(refineCtx, feedback)
      const next: OptimizedBundle = {
        ...bundle,
        optimizedTitle: r.optimizedTitle || bundle.optimizedTitle,
        optimizedContent: r.optimizedContent || bundle.optimizedContent,
        tldr: r.tldr || bundle.tldr,
        faqs: r.faqs?.length ? r.faqs : bundle.faqs,
        changes: r.changes?.length ? r.changes : bundle.changes,
        seoSuggestions: r.seoSuggestions?.length ? r.seoSuggestions : bundle.seoSuggestions,
      }
      setBundle(next)
      const score = scoreOptimized(next)
      setOptimizedScore(score)
      if (currentRecordId != null) {
        await Promise.all([
          persistBlock("title", next.optimizedTitle, score, next.optimizedTitle),
          persistBlock("content", next.optimizedContent, score),
          persistBlock("tldr", next.tldr, score),
          persistBlock("faqs", next.faqs, score),
          persistBlock("changes", next.changes, score),
          persistBlock("suggestions", next.seoSuggestions, score),
        ])
      }
    } catch (err) {
      setError(`精修失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setRegenerating(null)
    }
  }

  const handleSaveFeedback = async () => {
    if (currentRecordId == null) {
      setError("当前未持久化,无法保存反馈")
      return
    }
    if (!feedbackNote.trim()) {
      setError("请填写实际效果")
      return
    }
    setFeedbackSaving(true)
    setError(null)
    try {
      await addFeedback(currentRecordId, {
        effectNote: feedbackNote.trim(),
        effectRating: feedbackRating,
        useForTraining: feedbackUseForTraining,
      })
      setFeedbackSavedAt(Date.now())
      setFeedbackNote("")
      setFeedbackRating(null)
    } catch (err) {
      setError(`保存反馈失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setFeedbackSaving(false)
    }
  }

  // 读取本地 md/txt 的文本(浏览器端);.docx 走后端 parse 接口
  const readFileText = async (f: File): Promise<string> => {
    const ext = f.name.slice(f.name.lastIndexOf(".")).toLowerCase()
    if (ext === ".md" || ext === ".markdown" || ext === ".txt") {
      return await f.text()
    }
    if (ext === ".docx") {
      const r = await parseKnowledgeFile(f)
      return r.text
    }
    throw new Error(`不支持的扩展名 ${ext}`)
  }

  const handleUploadKnowledge = async (files: File[]) => {
    if (!files || files.length === 0) return
    setKnowledgeError(null)
    setKnowledgeUploading(true)
    setKnowledgeProgress("")
    const failed: string[] = []
    const summary: string[] = []
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i]
        const label = `${i + 1}/${files.length} · ${f.name}`
        // 1. 拿文本
        let text = ""
        try {
          setKnowledgeProgress(`${label} · 解析中...`)
          text = await readFileText(f)
        } catch (err) {
          failed.push(`${f.name}(解析失败): ${err instanceof Error ? err.message : "未知错误"}`)
          continue
        }
        if (!text.trim()) {
          failed.push(`${f.name}(解析失败): 文件内容为空`)
          continue
        }

        // 2. 尝试 AI 语义拆分;失败不阻断,让后端本地兜底
        let chunks: Array<{ heading: string; content: string; tags: string[] }> | undefined
        let chunkSource = "local"
        if (useAI && isConfigured()) {
          try {
            setKnowledgeProgress(`${label} · AI 语义拆分中...`)
            chunks = await chunkDocumentWithAI(text, f.name)
            if (chunks.length === 0) {
              chunks = undefined
            } else {
              chunkSource = "ai"
            }
          } catch (err) {
            console.warn(`[${f.name}] AI 拆分失败,退回后端本地拆分:`, err)
          }
        }

        // 3. 上传(带或不带 chunks)
        try {
          setKnowledgeProgress(`${label} · 入库中...`)
          const r = await uploadKnowledge(f, { chunks })
          summary.push(
            `${f.name}: ${r.chunkCount} 个分块(${r.chunkSource === "ai" ? "AI 拆分" : "本地拆分"})`
          )
        } catch (err) {
          failed.push(`${f.name}(入库失败): ${err instanceof Error ? err.message : "未知错误"}`)
        }
      }
      await refreshKnowledge()
      const parts: string[] = []
      if (summary.length > 0) parts.push(`✓ 已完成:\n${summary.join("\n")}`)
      if (failed.length > 0) parts.push(`⚠ 失败:\n${failed.join("\n")}`)
      setKnowledgeError(parts.length > 0 ? parts.join("\n\n") : null)
    } finally {
      setKnowledgeUploading(false)
      setKnowledgeProgress("")
    }
  }

  const handleToggleKnowledge = async (id: number, active: boolean) => {
    try {
      await patchKnowledge(id, { isActive: active })
      await refreshKnowledge()
    } catch (err) {
      setKnowledgeError(err instanceof Error ? err.message : "更新失败")
    }
  }

  const handleDeleteKnowledgeSoft = async (id: number) => {
    if (!window.confirm(`逻辑删除文件 #${id}?\n\n(记录会被标记为已删,但磁盘文件和分块数据仍保留,可回滚。)`)) return
    try {
      await deleteKnowledge(id, { hard: false })
      // 同时把它从当前选中的 id 列表里剔除
      setSelectedKnowledgeIds((prev) => prev.filter((x) => x !== id))
      await refreshKnowledge()
    } catch (err) {
      setKnowledgeError(err instanceof Error ? err.message : "删除失败")
    }
  }

  const handleDeleteKnowledgeHard = async (id: number) => {
    if (
      !window.confirm(
        `⚠ 强制删除文件 #${id}\n\n这会:\n  1. 从数据库彻底删除该文件行\n  2. 级联删除所有分块数据\n  3. 从磁盘 server/knowledge/ 删除原始文件\n\n此操作不可恢复,确定继续?`
      )
    ) {
      return
    }
    try {
      await deleteKnowledge(id, { hard: true })
      setSelectedKnowledgeIds((prev) => prev.filter((x) => x !== id))
      await refreshKnowledge()
    } catch (err) {
      setKnowledgeError(err instanceof Error ? err.message : "强制删除失败")
    }
  }

  const handleViewChunks = async (id: number, name: string) => {
    setChunksDialog({ file: { id, original_name: name }, chunks: [], loading: true })
    try {
      const r = await listKnowledgeChunks(id)
      setChunksDialog({ file: r.file, chunks: r.chunks, loading: false })
    } catch (err) {
      setKnowledgeError(err instanceof Error ? err.message : "加载分块失败")
      setChunksDialog({ file: null, chunks: [], loading: false })
    }
  }

  const toggleKnowledgeSelection = (id: number) => {
    setSelectedKnowledgeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const activeKnowledgeCount = knowledgeFiles.filter((f) => f.is_active === 1).length
  const activeKnowledgeChars = knowledgeFiles
    .filter((f) => f.is_active === 1)
    .reduce((sum, f) => sum + f.char_count, 0)

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 1500)
  }

  const resetAll = () => {
    setCurrentStep("input")
    setUrl("")
    setFetchedContent(null)
    setAnalysisResult(null)
    setOptimizedScore(null)
    setBundle(null)
    setCurrentRecordId(null)
    setTitleCandidates([])
    setTitleVariant(0)
    setError(null)
    setFeedbackNote("")
    setFeedbackRating(null)
    setFeedbackSavedAt(null)
  }

  const openDetail = async (id: number) => {
    setDetailLoading(true)
    try {
      const detail = await getRecord(id)
      setDetailRecord(detail)
    } catch (err) {
      setError(`读取详情失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setDetailLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-white mb-4">🌐 GEO 智能优化器</h1>
            <p className="text-purple-200">每个区块都可独立重新生成,评分基于真实分析,所有结果持久化到 MySQL</p>
          </div>
          <div className="flex items-center gap-2">
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${
                useAI ? "bg-green-500/20 text-green-200" : "bg-yellow-500/20 text-yellow-100"
              }`}
              title="如需修改大模型地址 / Key / 模型,请编辑 src/lib/geo/cc-config.ts"
            >
              <Cpu className="w-4 h-4" />
              {useAI ? "CC 已就绪" : "CC 未配置"}
            </div>
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${
                dbReachable
                  ? "bg-green-500/20 text-green-200"
                  : dbReachable === false
                  ? "bg-red-500/20 text-red-200"
                  : "bg-gray-500/20 text-gray-200"
              }`}
              title="本地后端: npm run server"
            >
              <Database className="w-4 h-4" />
              {dbReachable
                ? "DB 已连接"
                : dbReachable === false
                ? "DB 未连接 (npm run server)"
                : "检测中..."}
            </div>
          </div>
        </div>

        <KnowledgePanel
          open={knowledgePanelOpen}
          onToggle={() => setKnowledgePanelOpen((v) => !v)}
          files={knowledgeFiles}
          uploading={knowledgeUploading}
          progress={knowledgeProgress}
          error={knowledgeError}
          activeCount={activeKnowledgeCount}
          activeChars={activeKnowledgeChars}
          disabled={!dbReachable}
          onUpload={handleUploadKnowledge}
          onToggleActive={handleToggleKnowledge}
          onView={handleViewChunks}
          onDeleteSoft={handleDeleteKnowledgeSoft}
          onDeleteHard={handleDeleteKnowledgeHard}
        />

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {currentStep === "input" && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Globe className="w-5 h-5" />
                    输入网址 / 手动内容
                  </CardTitle>
                  <CardDescription>选择输入方式,然后进行分析</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {error && (
                    <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600">
                      <AlertCircle className="w-5 h-5 flex-shrink-0" />
                      <span className="text-sm">{error}</span>
                    </div>
                  )}

                  <div className="flex gap-2 mb-4">
                    <Button
                      variant={inputMode === "url" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setInputMode("url")}
                    >
                      <Globe className="w-4 h-4 mr-2" />
                      URL 模式
                    </Button>
                    <Button
                      variant={inputMode === "manual" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setInputMode("manual")}
                    >
                      <FileText className="w-4 h-4 mr-2" />
                      手动输入
                    </Button>
                  </div>

                  {inputMode === "url" ? (
                    <div className="space-y-4">
                      <div className="flex gap-4">
                        <div className="flex-1 relative">
                          <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                          <input
                            type="url"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            placeholder="https://example.com"
                            className="w-full pl-10 pr-4 py-3 border rounded-lg bg-background"
                          />
                        </div>
                        <NeonButton color="blue" onClick={handleAnalyze} disabled={!url || loading}>
                          <Search className="w-4 h-4 mr-2" />
                          分析
                        </NeonButton>
                      </div>
                      <p className="text-xs text-gray-500 text-center">
                        若 CORS 拉取失败,请改用手动输入模式
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div>
                        <label className="text-sm font-medium mb-1 block">标题</label>
                        <input
                          type="text"
                          value={manualContent.title}
                          onChange={(e) => setManualContent({ ...manualContent, title: e.target.value })}
                          placeholder="页面标题"
                          className="w-full px-3 py-2 border rounded-lg bg-background"
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">内容 *</label>
                        <textarea
                          value={manualContent.content}
                          onChange={(e) => setManualContent({ ...manualContent, content: e.target.value })}
                          placeholder="输入要优化的内容..."
                          className="w-full px-3 py-2 border rounded-lg bg-background"
                          rows={6}
                        />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">关键词(逗号分隔)</label>
                        <input
                          type="text"
                          value={manualContent.keywords}
                          onChange={(e) => setManualContent({ ...manualContent, keywords: e.target.value })}
                          placeholder="GEO, AI搜索, 结构化数据"
                          className="w-full px-3 py-2 border rounded-lg bg-background"
                        />
                      </div>
                      <NeonButton color="blue" onClick={handleAnalyze} disabled={!manualContent.content || loading}>
                        <Search className="w-4 h-4 mr-2" />
                        分析
                      </NeonButton>
                    </div>
                  )}

                  <div className="text-center text-gray-500 text-sm">或选择示例快速体验</div>

                  <NeonButton
                    color="purple"
                    onClick={() => {
                      setInputMode("manual")
                      setManualContent({
                        title: "我们的服务",
                        content: "我们是一家提供专业服务的公司。我们的服务包括网站设计、开发、推广。我们有多年经验,技术过硬,服务好。价格合理,欢迎咨询。",
                        keywords: "服务, 网站设计, 开发",
                      })
                      setTimeout(() => handleAnalyze(), 100)
                    }}
                    variant="outline"
                    className="w-full"
                  >
                    <Sparkles className="w-4 h-4 mr-2" />
                    使用示例体验
                  </NeonButton>
                </CardContent>
              </Card>
            )}

            {currentStep === "analyzing" && (
              <Card>
                <CardContent className="py-16 text-center">
                  <Loader2 className="w-12 h-12 mx-auto mb-4 text-purple-500 animate-spin" />
                  <h3 className="text-xl font-medium mb-2">{loadingText}</h3>
                  <p className="text-gray-500">请稍候...</p>
                </CardContent>
              </Card>
            )}

            {currentStep === "optimize" && analysisResult && fetchedContent && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="w-5 h-5" />
                    GEO 评分诊断
                  </CardTitle>
                  <CardDescription>得分 {analysisResult.score} / 100 ({getScoreGrade(analysisResult.score).grade})</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {DIMENSION_META.map((dim) => {
                      const val = analysisResult[dim.key] as number
                      return (
                        <div key={dim.key} className="p-3 border rounded-lg">
                          <div className="text-xs text-gray-500 mb-1">{dim.label}</div>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                              <div className={`h-full rounded-full ${dimColor(val)}`} style={{ width: `${val}%` }} />
                            </div>
                            <span className="text-sm font-medium">{val}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <div className="grid md:grid-cols-2 gap-3 text-xs">
                    <SignalChip ok={analysisResult.geoSignals.hasTLDR} label="TL;DR 摘要" />
                    <SignalChip ok={analysisResult.geoSignals.hasFAQ} label="FAQ 区块" />
                    <SignalChip ok={analysisResult.geoSignals.hasHeadings} label="标题层级" />
                    <SignalChip ok={analysisResult.geoSignals.hasLists} label="列表" />
                    <SignalChip ok={analysisResult.geoSignals.hasDefinition} label="定义段" />
                    <SignalChip ok={analysisResult.geoSignals.hasSteps} label="步骤" />
                    <SignalChip ok={analysisResult.geoSignals.hasProsCons} label="优缺点对比" />
                    <SignalChip ok={analysisResult.geoSignals.hasCitation} label="引用/来源" />
                    <SignalChip ok={analysisResult.geoSignals.hasNumbers} label="数据/数字证据" />
                    <SignalChip ok={analysisResult.geoSignals.hasTable} label="表格" />
                  </div>

                  {analysisResult.issues.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-medium">发现的问题</h4>
                      {analysisResult.issues.slice(0, 6).map((issue, i) => (
                        <div key={i} className="flex items-start gap-2 text-sm">
                          {issue.type === "error" ? (
                            <XCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                          ) : issue.type === "warning" ? (
                            <AlertTriangle className="w-4 h-4 text-yellow-500 flex-shrink-0 mt-0.5" />
                          ) : (
                            <CheckCircle className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                          )}
                          <span>
                            <span className="text-gray-500 mr-1">[{issue.category}]</span>
                            {issue.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {knowledgeFiles.length > 0 && (
                    <div className="p-3 border rounded-lg bg-purple-50/50 border-purple-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-medium flex items-center gap-1.5">
                          <FolderOpen className="w-4 h-4 text-purple-600" />
                          关联知识库文件({selectedKnowledgeIds.length}/{knowledgeFiles.length})
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() =>
                              setSelectedKnowledgeIds(knowledgeFiles.map((f) => f.id))
                            }
                            className="text-xs text-purple-600 hover:underline"
                          >
                            全选
                          </button>
                          <span className="text-gray-300">·</span>
                          <button
                            onClick={() => setSelectedKnowledgeIds([])}
                            className="text-xs text-gray-500 hover:underline"
                          >
                            全不选
                          </button>
                        </div>
                      </div>
                      <div className="text-xs text-gray-500">
                        勾选的文件将作为"优化方向指导"拼入本次优化及后续每次重生成/精修的提示词
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {knowledgeFiles.map((f) => (
                          <label
                            key={f.id}
                            className={`flex items-center gap-2 p-2 rounded border text-sm cursor-pointer transition-colors ${
                              selectedKnowledgeIds.includes(f.id)
                                ? "bg-white border-purple-400"
                                : "bg-white/60 border-gray-200 hover:bg-white"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selectedKnowledgeIds.includes(f.id)}
                              onChange={() => toggleKnowledgeSelection(f.id)}
                            />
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
                        ))}
                      </div>
                    </div>
                  )}

                  <NeonButton color="green" onClick={handleOptimize} loading={loading} className="w-full">
                    <Zap className="w-4 h-4 mr-2" />
                    生成优化内容
                  </NeonButton>
                </CardContent>
              </Card>
            )}

            {currentStep === "result" && bundle && analysisResult && optimizedScore && (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5" />
                      优化完成
                      {currentRecordId && (
                        <span className="ml-2 text-xs px-2 py-0.5 bg-green-100 text-green-700 rounded font-normal">
                          已入库 #{currentRecordId}
                        </span>
                      )}
                    </CardTitle>
                    <CardDescription>
                      得分从 {analysisResult.score} → {optimizedScore.score}
                      <span className={optimizedScore.score >= analysisResult.score ? "text-green-500 ml-2" : "text-red-500 ml-2"}>
                        ({optimizedScore.score >= analysisResult.score ? "+" : ""}
                        {optimizedScore.score - analysisResult.score})
                      </span>
                      {selectedKnowledgeIds.length > 0 && (
                        <div className="mt-1.5 text-xs text-purple-600 flex items-center gap-1 flex-wrap">
                          <FolderOpen className="w-3 h-3 flex-shrink-0" />
                          已关联 {selectedKnowledgeIds.length} 个知识库文件:
                          {knowledgeFiles
                            .filter((f) => selectedKnowledgeIds.includes(f.id))
                            .map((f) => (
                              <span key={f.id} className="px-1.5 py-0.5 bg-purple-100 rounded">
                                {f.original_name}
                              </span>
                            ))}
                        </div>
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="flex items-center justify-center gap-8 p-6 bg-gradient-to-r from-red-500 via-yellow-500 to-green-500 rounded-xl">
                      <div className="text-center">
                        <div className="text-4xl font-bold text-white">{analysisResult.score}</div>
                        <div className="text-white/80 text-sm">优化前</div>
                      </div>
                      <ArrowRight className="w-8 h-8 text-white" />
                      <div className="text-center">
                        <div className="text-4xl font-bold text-white">{optimizedScore.score}</div>
                        <div className="text-white/80 text-sm">优化后</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {DIMENSION_META.map((dim) => {
                        const before = analysisResult[dim.key] as number
                        const after = optimizedScore[dim.key] as number
                        const diff = after - before
                        return (
                          <div key={dim.key} className="p-3 border rounded-lg">
                            <div className="text-xs text-gray-500 mb-1">{dim.label}</div>
                            <div className="flex items-baseline gap-2">
                              <span className="text-lg font-bold">{after}</span>
                              <span className={`text-xs ${diff > 0 ? "text-green-500" : diff < 0 ? "text-red-500" : "text-gray-400"}`}>
                                ({diff >= 0 ? "+" : ""}{diff})
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    <NeonButton color="purple" onClick={handleRefineByScore} loading={regenerating === "refine"} className="w-full">
                      <ListChecks className="w-4 h-4 mr-2" />
                      根据评分薄弱项一键精修
                    </NeonButton>
                  </CardContent>
                </Card>

                <BlockCard
                  icon={<FileText className="w-4 h-4" />}
                  title="优化后的标题"
                  onRegenerate={handleRegenTitle}
                  regenerating={regenerating === "title"}
                >
                  <div className="p-3 bg-green-50 border border-green-200 rounded-lg flex items-center justify-between">
                    <span className="font-medium text-green-700">{bundle.optimizedTitle}</span>
                    <Button variant="ghost" size="sm" onClick={() => handleCopy(bundle.optimizedTitle, "title")}>
                      {copiedKey === "title" ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  </div>
                  {titleCandidates.length > 0 && (
                    <div className="space-y-2 mt-3">
                      <div className="text-xs text-gray-500">候选标题(点击应用):</div>
                      {titleCandidates.map((c, i) => (
                        <button
                          key={i}
                          onClick={() => applyTitle(c.text)}
                          className="block w-full text-left p-2 border rounded hover:bg-purple-50"
                        >
                          <div className="text-sm font-medium">{c.text}</div>
                          <div className="text-xs text-gray-500 mt-1">
                            <span className="mr-2 px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded">{c.angle}</span>
                            {c.reason}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </BlockCard>

                <BlockCard
                  icon={<FileText className="w-4 h-4" />}
                  title="优化后的正文"
                  onRegenerate={handleRegenContent}
                  regenerating={regenerating === "content"}
                  extraAction={
                    <Button variant="ghost" size="sm" onClick={() => handleCopy(bundle.optimizedContent, "content")}>
                      {copiedKey === "content" ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  }
                >
                  {bundle.tldr && (
                    <div className="p-3 mb-3 bg-blue-50 border-l-4 border-blue-400 text-sm text-blue-900">
                      <strong>TL;DR: </strong>
                      {bundle.tldr}
                    </div>
                  )}
                  <div className="p-3 bg-green-50 border border-green-200 rounded-lg max-h-80 overflow-y-auto text-sm whitespace-pre-line">
                    {bundle.optimizedContent}
                  </div>
                  {bundle.changes.length > 0 && (
                    <div className="mt-3 space-y-1">
                      <div className="text-xs text-gray-500">改进点:</div>
                      {bundle.changes.slice(0, 6).map((change, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs text-green-600">
                          <CheckCircle className="w-3 h-3" />
                          {change}
                        </div>
                      ))}
                    </div>
                  )}
                </BlockCard>

                <BlockCard
                  icon={<ListChecks className="w-4 h-4" />}
                  title="FAQ"
                  onRegenerate={handleRegenFAQ}
                  regenerating={regenerating === "faq"}
                  extraAction={
                    bundle.faqs.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          handleCopy(bundle.faqs.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n\n"), "faq")
                        }
                      >
                        {copiedKey === "faq" ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                      </Button>
                    )
                  }
                >
                  {bundle.faqs.length === 0 ? (
                    <div className="text-sm text-gray-500 italic">尚未生成 FAQ,点击右上角"重新生成"</div>
                  ) : (
                    <div className="space-y-3">
                      {bundle.faqs.map((f, i) => (
                        <div key={i} className="p-3 bg-gray-50 rounded-lg">
                          <div className="font-medium text-sm">Q: {f.q}</div>
                          <div className="text-sm text-gray-700 mt-1">A: {f.a}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </BlockCard>

                <BlockCard
                  icon={<Code className="w-4 h-4" />}
                  title={`JSON-LD Schema (${bundle.schemaType})`}
                  onRegenerate={handleRegenSchema}
                  regenerating={regenerating === "schema"}
                  extraAction={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        handleCopy(
                          getSchemaTemplate(
                            (bundle.schemaType.toLowerCase() as "article" | "organization" | "faq" | "website") || "article",
                            bundle.schema
                          ),
                          "schema"
                        )
                      }
                    >
                      {copiedKey === "schema" ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  }
                >
                  <div className="p-3 bg-gray-900 rounded-lg">
                    <pre className="text-gray-100 text-xs overflow-x-auto max-h-64">
                      {JSON.stringify(bundle.schema, null, 2)}
                    </pre>
                  </div>
                </BlockCard>

                <BlockCard
                  icon={<FileText className="w-4 h-4" />}
                  title="llms.txt"
                  onRegenerate={handleRegenLLMS}
                  regenerating={regenerating === "llms"}
                  extraAction={
                    <Button variant="ghost" size="sm" onClick={() => handleCopy(bundle.llmsText, "llms")}>
                      {copiedKey === "llms" ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  }
                >
                  <div className="p-3 bg-gray-900 rounded-lg">
                    <pre className="text-gray-100 text-xs overflow-x-auto max-h-64 whitespace-pre-wrap">
                      {bundle.llmsText || "尚未生成,点击右上角重新生成"}
                    </pre>
                  </div>
                </BlockCard>

                {/* 实际效果反馈 */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <MessageSquare className="w-4 h-4" />
                      实际效果反馈
                      {feedbackSavedAt && (
                        <span className="ml-2 text-xs text-green-600 font-normal">
                          已保存 ✓
                        </span>
                      )}
                    </CardTitle>
                    <CardDescription>
                      记录这次优化的真实效果(被 AI 引用、流量变化、客户反馈等),供后续大模型读取学习
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {currentRecordId == null && (
                      <div className="text-xs text-yellow-600 bg-yellow-50 border border-yellow-200 p-2 rounded">
                        当前未持久化(DB 未连接),无法保存反馈
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <span className="text-sm text-gray-600">评分:</span>
                      {[1, 2, 3, 4, 5].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setFeedbackRating(feedbackRating === v ? null : v)}
                          className="p-1"
                          title={`${v} 星`}
                        >
                          <Star
                            className={`w-5 h-5 ${
                              feedbackRating != null && v <= feedbackRating
                                ? "fill-yellow-400 text-yellow-400"
                                : "text-gray-300"
                            }`}
                          />
                        </button>
                      ))}
                      {feedbackRating != null && (
                        <button
                          type="button"
                          onClick={() => setFeedbackRating(null)}
                          className="text-xs text-gray-400 hover:text-gray-600 ml-1"
                        >
                          清除
                        </button>
                      )}
                    </div>

                    <Textarea
                      value={feedbackNote}
                      onChange={(e) => setFeedbackNote(e.target.value)}
                      placeholder="例如:发布 2 周后被 Perplexity 引用 3 次;百度搜索 XX 关键词排名从第 8 升到第 3;客户反馈页面停留时间提升 40% ..."
                      rows={4}
                    />

                    <label className="flex items-center gap-2 text-sm text-gray-600">
                      <input
                        type="checkbox"
                        checked={feedbackUseForTraining}
                        onChange={(e) => setFeedbackUseForTraining(e.target.checked)}
                      />
                      允许此反馈作为后续大模型的学习样本
                    </label>

                    <Button
                      onClick={handleSaveFeedback}
                      disabled={feedbackSaving || !feedbackNote.trim() || currentRecordId == null}
                      className="w-full"
                    >
                      {feedbackSaving ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4 mr-2" />
                      )}
                      保存反馈到库
                    </Button>
                  </CardContent>
                </Card>

                {bundle.seoSuggestions.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <BookOpen className="w-4 h-4" />
                        部署 / SEO 建议
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ul className="space-y-2 text-sm">
                        {bundle.seoSuggestions.map((s, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                )}

                <div className="flex gap-4">
                  <NeonButton color="blue" onClick={resetAll} className="flex-1">
                    <RefreshCw className="w-4 h-4 mr-2" />
                    重新开始
                  </NeonButton>
                </div>
              </>
            )}

            {error && currentStep === "result" && (
              <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <span className="text-sm">{error}</span>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="w-5 h-5" />
                    优化历史
                  </CardTitle>
                  {historyRows.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleDeleteAllRecords}
                      className="text-red-500 hover:text-red-700 hover:bg-red-50 h-7 px-2"
                      title="清空全部记录(逻辑删除)"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" />
                      <span className="text-xs">清空</span>
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {historyRows.length === 0 ? (
                  <div className="text-center text-gray-500 py-8">
                    <BarChart3 className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">暂无优化记录</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {historyRows.slice(0, 5).map((record) => (
                      <div
                        key={record.id}
                        onClick={() => openDetail(record.id)}
                        className="p-3 border rounded-lg w-full text-left hover:bg-purple-50 transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center justify-between mb-1 gap-2">
                          <span className="text-sm font-medium truncate flex-1">
                            {record.source_url || "manual"}
                          </span>
                          <span className="text-xs text-gray-500">
                            {formatDate(record.created_at).slice(5, 16)}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteRecord(record.id)
                            }}
                            className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                            title="删除此记录"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="text-red-500">{record.original_score ?? "-"}</span>
                          <ArrowRight className="w-3 h-3" />
                          <span className="text-green-500 font-medium">{record.optimized_score ?? "-"}</span>
                          {record.delta_score != null && (
                            <span
                              className={
                                record.delta_score >= 0
                                  ? "text-green-500 text-xs"
                                  : "text-red-500 text-xs"
                              }
                            >
                              ({record.delta_score >= 0 ? "+" : ""}
                              {record.delta_score})
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    {historyRows.length > 5 && (
                      <button
                        onClick={() => setHistoryDialogOpen(true)}
                        className="block w-full text-center text-xs text-purple-600 hover:underline pt-2"
                      >
                        查看全部 {historyRows.length} 条 →
                      </button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  快速统计
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <button
                    onClick={() => setHistoryDialogOpen(true)}
                    className="flex items-center justify-between w-full hover:bg-purple-50 rounded p-2 -m-2 transition-colors group"
                    title="点击查看所有优化记录"
                    disabled={!dbReachable}
                  >
                    <span className="text-gray-500 group-hover:text-purple-600">
                      总优化次数 {dbReachable && <span className="text-xs">(点击查看)</span>}
                    </span>
                    <span className="font-bold group-hover:text-purple-600">{stats.total}</span>
                  </button>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">平均得分提升</span>
                    <span className="font-bold text-green-500">
                      {stats.avgDelta >= 0 ? "+" : ""}
                      {stats.avgDelta}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-gray-500">最高得分</span>
                    <span className="font-bold text-green-500">{stats.maxScore}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <HistoryListDialog
        open={historyDialogOpen}
        onOpenChange={setHistoryDialogOpen}
        rows={historyRows}
        onSelect={(id) => openDetail(id)}
        onDelete={handleDeleteRecord}
        onDeleteAll={handleDeleteAllRecords}
      />

      <RecordDetailDialog
        detail={detailRecord}
        loading={detailLoading}
        onOpenChange={(open) => !open && setDetailRecord(null)}
        onFeedbackSaved={refreshHistoryAndStats}
      />

      <ChunksDialog
        file={chunksDialog.file}
        chunks={chunksDialog.chunks}
        loading={chunksDialog.loading}
        onOpenChange={(open) => !open && setChunksDialog({ file: null, chunks: [], loading: false })}
      />
    </div>
  )
}

function SignalChip({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div
      className={`flex items-center gap-1.5 px-2 py-1 rounded ${
        ok ? "bg-green-50 text-green-700 border border-green-200" : "bg-gray-50 text-gray-500 border border-gray-200"
      }`}
    >
      {ok ? <Check className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
      {label}
    </div>
  )
}

interface BlockCardProps {
  icon: React.ReactNode
  title: string
  children: React.ReactNode
  onRegenerate: () => void
  regenerating: boolean
  extraAction?: React.ReactNode
}

function BlockCard({ icon, title, children, onRegenerate, regenerating, extraAction }: BlockCardProps) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            {icon}
            {title}
          </CardTitle>
          <div className="flex items-center gap-1">
            {extraAction}
            <Button
              variant="ghost"
              size="sm"
              onClick={onRegenerate}
              disabled={regenerating}
              title="独立重新生成本区块"
            >
              {regenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RotateCw className="w-4 h-4" />
              )}
              <span className="ml-1 text-xs">重新生成</span>
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

// --- 全部历史 Dialog ---
interface HistoryListDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rows: OptimizationRecordRow[]
  onSelect: (id: number) => void
  onDelete: (id: number) => void
  onDeleteAll: () => void
}

function HistoryListDialog({ open, onOpenChange, rows, onSelect, onDelete, onDeleteAll }: HistoryListDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <div className="flex items-start justify-between gap-4">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <Database className="w-5 h-5" />
                全部优化记录 ({rows.length})
              </DialogTitle>
              <DialogDescription>点击任一条目查看完整快照与历史反馈</DialogDescription>
            </div>
            {rows.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={onDeleteAll}
                className="text-red-500 hover:text-red-700 border-red-200 hover:bg-red-50 flex-shrink-0"
              >
                <Trash2 className="w-4 h-4 mr-1" />
                清空全部
              </Button>
            )}
          </div>
        </DialogHeader>
        <div className="overflow-y-auto max-h-[60vh] -mx-2 px-2">
          {rows.length === 0 ? (
            <div className="text-center text-gray-500 py-12">暂无记录</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-gray-500 border-b">
                <tr>
                  <th className="text-left py-2 px-2">#ID</th>
                  <th className="text-left py-2 px-2">时间</th>
                  <th className="text-left py-2 px-2">来源</th>
                  <th className="text-left py-2 px-2">优化标题</th>
                  <th className="text-right py-2 px-2">前 → 后</th>
                  <th className="text-right py-2 px-2">Δ</th>
                  <th className="text-right py-2 px-2 w-12"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => {
                      onSelect(r.id)
                      onOpenChange(false)
                    }}
                    className="border-b hover:bg-purple-50 cursor-pointer group"
                  >
                    <td className="py-2 px-2 text-gray-500">#{r.id}</td>
                    <td className="py-2 px-2 text-xs text-gray-500">{formatDate(r.created_at)}</td>
                    <td className="py-2 px-2 max-w-xs truncate">{r.source_url || "(手动)"}</td>
                    <td className="py-2 px-2 max-w-xs truncate">{r.optimized_title}</td>
                    <td className="py-2 px-2 text-right">
                      <span className="text-red-500">{r.original_score ?? "-"}</span>
                      <span className="mx-1 text-gray-400">→</span>
                      <span className="text-green-600 font-medium">{r.optimized_score ?? "-"}</span>
                    </td>
                    <td className="py-2 px-2 text-right">
                      {r.delta_score != null && (
                        <span className={r.delta_score >= 0 ? "text-green-500" : "text-red-500"}>
                          {r.delta_score >= 0 ? "+" : ""}
                          {r.delta_score}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onDelete(r.id)
                        }}
                        className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                        title="删除此记录"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// --- 详情 Dialog (含完整快照 + 反馈区) ---
interface RecordDetailDialogProps {
  detail: RecordDetail | null
  loading: boolean
  onOpenChange: (open: boolean) => void
  onFeedbackSaved: () => Promise<void>
}

function RecordDetailDialog({ detail, loading, onOpenChange, onFeedbackSaved }: RecordDetailDialogProps) {
  const [tab, setTab] = useState<"content" | "schema" | "llms" | "feedback">("content")
  const [note, setNote] = useState("")
  const [rating, setRating] = useState<number | null>(null)
  const [useForTraining, setUseForTraining] = useState(true)
  const [saving, setSaving] = useState(false)
  const [localFeedbacks, setLocalFeedbacks] = useState<FeedbackRow[] | null>(null)

  useEffect(() => {
    setLocalFeedbacks(null)
    setTab("content")
    setNote("")
    setRating(null)
  }, [detail?.record?.id])

  if (!detail && !loading) return null

  const open = Boolean(detail || loading)
  const record = detail?.record
  const blocks = detail?.blocks || {}
  const feedbacks = localFeedbacks ?? detail?.feedbacks ?? []

  const blockValue = (k: string): unknown => blocks[k]?.value

  const submit = async () => {
    if (!record || !note.trim()) return
    setSaving(true)
    try {
      const { id } = await addFeedback(record.id, {
        effectNote: note.trim(),
        effectRating: rating,
        useForTraining,
      })
      // 直接前端累加避免再请求
      const newRow: FeedbackRow = {
        id,
        effect_rating: rating,
        effect_note: note.trim(),
        use_for_training: useForTraining ? 1 : 0,
        created_at: new Date().toISOString(),
      }
      setLocalFeedbacks([newRow, ...feedbacks])
      setNote("")
      setRating(null)
      await onFeedbackSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        {loading || !record ? (
          <div className="py-16 text-center">
            <Loader2 className="w-8 h-8 mx-auto mb-2 animate-spin text-purple-500" />
            <div className="text-sm text-gray-500">加载中...</div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5" />
                记录 #{record.id} - {record.optimized_title}
              </DialogTitle>
              <DialogDescription className="space-y-1">
                <div>
                  <span className="text-gray-500">来源:</span>{" "}
                  {record.source_url ? (
                    <a
                      href={record.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-purple-600 hover:underline break-all"
                    >
                      {record.source_url}
                    </a>
                  ) : (
                    "(手动)"
                  )}
                </div>
                <div>
                  <span className="text-gray-500">时间:</span> {formatDate(record.created_at)}
                </div>
                <div className="flex items-center gap-3">
                  <span>
                    评分:{" "}
                    <span className="text-red-500">{record.original_score ?? "-"}</span>
                    <span className="mx-1 text-gray-400">→</span>
                    <span className="text-green-600 font-medium">{record.optimized_score ?? "-"}</span>
                  </span>
                  {record.delta_score != null && (
                    <span className={record.delta_score >= 0 ? "text-green-500 text-xs" : "text-red-500 text-xs"}>
                      ({record.delta_score >= 0 ? "+" : ""}
                      {record.delta_score})
                    </span>
                  )}
                </div>
              </DialogDescription>
            </DialogHeader>

            <div className="flex gap-1 border-b">
              {[
                { id: "content", label: "正文 / FAQ" },
                { id: "schema", label: "Schema" },
                { id: "llms", label: "llms.txt" },
                { id: "feedback", label: `效果反馈 (${feedbacks.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`px-3 py-2 text-sm border-b-2 transition-colors ${
                    tab === t.id
                      ? "border-purple-600 text-purple-700 font-medium"
                      : "border-transparent text-gray-500 hover:text-gray-700"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="overflow-y-auto max-h-[55vh] -mx-2 px-2 space-y-4">
              {tab === "content" && (
                <>
                  {typeof blockValue("tldr") === "string" && (blockValue("tldr") as string) && (
                    <div className="p-3 bg-blue-50 border-l-4 border-blue-400 text-sm text-blue-900">
                      <strong>TL;DR: </strong>
                      {blockValue("tldr") as string}
                    </div>
                  )}
                  <div>
                    <div className="text-xs text-gray-500 mb-1">优化后正文</div>
                    <div className="p-3 bg-gray-50 border rounded-lg max-h-72 overflow-y-auto text-sm whitespace-pre-wrap">
                      {(blockValue("content") as string) || "(空)"}
                    </div>
                  </div>
                  {Array.isArray(blockValue("faqs")) && (blockValue("faqs") as FAQPair[]).length > 0 && (
                    <div>
                      <div className="text-xs text-gray-500 mb-1">FAQ</div>
                      <div className="space-y-2">
                        {(blockValue("faqs") as FAQPair[]).map((f, i) => (
                          <div key={i} className="p-2 bg-gray-50 rounded text-sm">
                            <div className="font-medium">Q: {f.q}</div>
                            <div className="text-gray-700 mt-1">A: {f.a}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {Array.isArray(blockValue("changes")) && (blockValue("changes") as string[]).length > 0 && (
                    <div>
                      <div className="text-xs text-gray-500 mb-1">改进点</div>
                      <ul className="text-sm space-y-1">
                        {(blockValue("changes") as string[]).map((c, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle className="w-3.5 h-3.5 text-green-500 flex-shrink-0 mt-0.5" />
                            {c}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}

              {tab === "schema" && (
                <div className="p-3 bg-gray-900 rounded-lg">
                  <pre className="text-gray-100 text-xs overflow-x-auto">
                    {JSON.stringify(blockValue("schema") ?? {}, null, 2)}
                  </pre>
                </div>
              )}

              {tab === "llms" && (
                <div className="p-3 bg-gray-900 rounded-lg">
                  <pre className="text-gray-100 text-xs overflow-x-auto whitespace-pre-wrap">
                    {(blockValue("llms") as string) || "(空)"}
                  </pre>
                </div>
              )}

              {tab === "feedback" && (
                <div className="space-y-4">
                  <div className="border rounded-lg p-3 space-y-2 bg-purple-50/40">
                    <div className="text-sm font-medium flex items-center gap-2">
                      <MessageSquare className="w-4 h-4" />
                      追加效果反馈
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-600">评分:</span>
                      {[1, 2, 3, 4, 5].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setRating(rating === v ? null : v)}
                          className="p-0.5"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              rating != null && v <= rating
                                ? "fill-yellow-400 text-yellow-400"
                                : "text-gray-300"
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <Textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="例如:发布后第 8 天在 ChatGPT 中被引用一次..."
                      rows={3}
                    />
                    <label className="flex items-center gap-2 text-xs text-gray-600">
                      <input
                        type="checkbox"
                        checked={useForTraining}
                        onChange={(e) => setUseForTraining(e.target.checked)}
                      />
                      允许此反馈作为后续大模型的学习样本
                    </label>
                    <Button onClick={submit} disabled={saving || !note.trim()} size="sm">
                      {saving ? (
                        <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5 mr-2" />
                      )}
                      保存
                    </Button>
                  </div>

                  {feedbacks.length === 0 ? (
                    <div className="text-center text-gray-500 py-6 text-sm">暂无反馈</div>
                  ) : (
                    <div className="space-y-2">
                      {feedbacks.map((f) => (
                        <div key={f.id} className="border rounded-lg p-3">
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-1">
                              {f.effect_rating
                                ? [1, 2, 3, 4, 5].map((v) => (
                                    <Star
                                      key={v}
                                      className={`w-3.5 h-3.5 ${
                                        v <= (f.effect_rating || 0)
                                          ? "fill-yellow-400 text-yellow-400"
                                          : "text-gray-300"
                                      }`}
                                    />
                                  ))
                                : <span className="text-xs text-gray-400">未评分</span>}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-gray-500">
                              {f.use_for_training ? (
                                <span className="px-1.5 py-0.5 bg-green-100 text-green-700 rounded">可训练</span>
                              ) : (
                                <span className="px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded">仅记录</span>
                              )}
                              {formatDate(f.created_at)}
                            </div>
                          </div>
                          <div className="text-sm text-gray-700 whitespace-pre-wrap">{f.effect_note}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <DialogFooter className="mt-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                关闭
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default GEOOptimizer

// --- 知识库面板 ---
interface KnowledgePanelProps {
  open: boolean
  onToggle: () => void
  files: KnowledgeFileRow[]
  uploading: boolean
  progress?: string
  error: string | null
  activeCount: number
  activeChars: number
  disabled: boolean
  onUpload: (files: File[]) => Promise<void>
  onToggleActive: (id: number, active: boolean) => Promise<void>
  onView: (id: number, name: string) => Promise<void>
  onDeleteSoft: (id: number) => Promise<void>
  onDeleteHard: (id: number) => Promise<void>
}

// 前端侧的扩展名快速过滤;真正的校验仍在后端做
const ACCEPTED_EXT = new Set([".md", ".markdown", ".txt", ".docx"])

function filterAcceptedFiles(list: FileList | File[]): { ok: File[]; rejected: string[] } {
  const arr = Array.from(list)
  const ok: File[] = []
  const rejected: string[] = []
  for (const f of arr) {
    const dot = f.name.lastIndexOf(".")
    const ext = dot >= 0 ? f.name.slice(dot).toLowerCase() : ""
    if (ACCEPTED_EXT.has(ext)) ok.push(f)
    else rejected.push(f.name)
  }
  return { ok, rejected }
}

function KnowledgePanel({
  open,
  onToggle,
  files,
  uploading,
  progress,
  error,
  activeCount,
  activeChars,
  disabled,
  onUpload,
  onToggleActive,
  onView,
  onDeleteSoft,
  onDeleteHard,
}: KnowledgePanelProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const [expanded, setExpanded] = React.useState(false)
  const [dragOver, setDragOver] = React.useState(false)
  const dragCounter = React.useRef(0)
  // 拖入了不支持类型时,给用户一个短暂的提示
  const [localWarn, setLocalWarn] = React.useState<string | null>(null)

  const onPick = () => inputRef.current?.click()

  const handleFiles = async (list: FileList | File[] | null) => {
    if (!list || (list as FileList).length === 0) return
    if (disabled) {
      setLocalWarn("DB 未连接,请先启动后端 (npm run server)")
      return
    }
    const { ok, rejected } = filterAcceptedFiles(list)
    if (rejected.length > 0) {
      setLocalWarn(`已跳过不支持的文件:${rejected.join(", ")}(仅支持 .md/.markdown/.txt/.docx)`)
    } else {
      setLocalWarn(null)
    }
    if (ok.length > 0) await onUpload(ok)
  }

  const onChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    await handleFiles(e.target.files)
    if (inputRef.current) inputRef.current.value = ""
  }

  // 拖拽事件:dragCounter 避免子元素冒泡时"闪烁"高亮
  // 注:不在 dragEnter 里检查 dataTransfer.types.includes("Files"),
  // 部分浏览器 / 从系统文件管理器某些子路径拖出来时 types 是 DOMStringList 或含前缀字符串,
  // includes 会漏判导致高亮不上;真正的过滤放到 drop 里(handleFiles 会再筛)
  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current += 1
    setDragOver(true)
  }
  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current -= 1
    if (dragCounter.current <= 0) {
      dragCounter.current = 0
      setDragOver(false)
    }
  }
  const onDragOver = (e: React.DragEvent) => {
    // 必须 preventDefault 才能触发 drop
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer) e.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current = 0
    setDragOver(false)
    if (disabled) {
      setLocalWarn("DB 未连接,请先启动后端 (npm run server)")
      return
    }
    const files = e.dataTransfer?.files
    if (!files || files.length === 0) return
    await handleFiles(files)
  }

  const displayed = expanded ? files : files.slice(0, 3)

  return (
    <Card className="bg-white/95 backdrop-blur">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <button
            onClick={onToggle}
            className="flex items-center gap-2 text-left flex-1 hover:text-purple-600 transition-colors"
          >
            {open ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
            <FolderOpen className="w-5 h-5" />
            <div>
              <CardTitle className="text-base">知识库(优化方向指导)</CardTitle>
              <CardDescription className="mt-0.5">
                共 {files.length} 个文件 · 启用 {activeCount} 个 · {activeChars.toLocaleString()} 字
                {disabled && " · DB 未连接"}
              </CardDescription>
            </div>
          </button>
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept=".md,.markdown,.txt,.docx"
              multiple
              className="hidden"
              onChange={onChange}
            />
            <Button variant="outline" size="sm" onClick={onPick} disabled={uploading || disabled}>
              {uploading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Upload className="w-4 h-4 mr-2" />
              )}
              上传文件
            </Button>
          </div>
        </div>
      </CardHeader>
      {open && (
        <CardContent className="space-y-3">
          {error && (
            <div className="flex items-start gap-2 p-2 bg-red-50 border border-red-200 rounded text-red-600 text-sm">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span className="whitespace-pre-line">{error}</span>
            </div>
          )}
          {localWarn && (
            <div className="flex items-center gap-2 p-2 bg-yellow-50 border border-yellow-200 rounded text-yellow-700 text-sm">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              {localWarn}
            </div>
          )}

          {/* 拖拽 / 点击 上传区(始终展示) */}
          <div
            onClick={disabled || uploading ? undefined : onPick}
            onDragEnter={onDragEnter}
            onDragLeave={onDragLeave}
            onDragOver={onDragOver}
            onDrop={onDrop}
            className={[
              "relative border-2 border-dashed rounded-lg p-6 text-center transition-colors",
              disabled || uploading ? "cursor-not-allowed opacity-60" : "cursor-pointer",
              dragOver
                ? "border-purple-500 bg-purple-50"
                : "border-gray-300 hover:border-purple-400 hover:bg-purple-50/40",
            ].join(" ")}
            role="button"
            aria-label="拖拽文件到此处或点击选择"
          >
            {uploading ? (
              <Loader2 className="w-8 h-8 mx-auto mb-2 text-purple-500 animate-spin" />
            ) : (
              <Upload
                className={`w-8 h-8 mx-auto mb-2 ${
                  dragOver ? "text-purple-600" : "text-gray-400"
                }`}
              />
            )}
            <div className="text-sm">
              {uploading && progress ? (
                <span className="text-purple-700 font-medium">{progress}</span>
              ) : dragOver ? (
                <span className="text-purple-700 font-medium">松开鼠标以上传</span>
              ) : (
                <>
                  <span className="text-gray-700 font-medium">拖拽文件到此处</span>
                  <span className="text-gray-500"> 或 </span>
                  <span className="text-purple-600 font-medium">点击选择</span>
                </>
              )}
            </div>
            <div className="text-xs text-gray-500 mt-1">
              支持 .md / .markdown / .txt / .docx(单文件 ≤ 10 MiB,可批量)
            </div>
          </div>

          <div className="text-xs text-gray-500">
            上传后自动按标题拆分为分块存入
            <code className="mx-1 px-1 bg-gray-100 rounded">knowledge_chunks</code>
            表。启用后可在优化前选择哪些文件作为
            <strong> "优化方向指导" </strong>
            拼入提示词。
          </div>

          {files.length === 0 ? (
            <div className="text-center text-gray-400 py-4 text-xs">
              暂无文件,拖拽或点击上方区域上传品牌手册 / 术语表 / 优化偏好
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {displayed.map((f) => (
                  <div
                    key={f.id}
                    className={`flex flex-wrap items-center gap-3 p-3 border rounded-lg ${
                      f.is_active ? "bg-green-50 border-green-200" : "bg-gray-50"
                    }`}
                  >
                    <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm truncate">{f.original_name}</span>
                        <span className="text-xs px-1.5 py-0.5 bg-gray-200 text-gray-600 rounded">
                          {f.file_ext.replace(".", "")}
                        </span>
                        <span
                          className="text-xs px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded inline-flex items-center gap-1"
                          title="分块数量(knowledge_chunks)"
                        >
                          <Layers className="w-3 h-3" />
                          {f.chunk_count}
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        {f.char_count.toLocaleString()} 字 · {(f.size_bytes / 1024).toFixed(1)} KB · #{f.id}
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={f.is_active === 1}
                        onChange={(e) => onToggleActive(f.id, e.target.checked)}
                      />
                      启用
                    </label>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onView(f.id, f.original_name)}
                      title="查看文件解析后的分块数据"
                    >
                      <Eye className="w-4 h-4 mr-1" />
                      <span className="text-xs">查看数据</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDeleteSoft(f.id)}
                      className="text-orange-500 hover:text-orange-700 hover:bg-orange-50"
                      title="逻辑删除(保留磁盘和分块数据,可回滚)"
                    >
                      <Trash2 className="w-4 h-4 mr-1" />
                      <span className="text-xs">逻辑删除</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDeleteHard(f.id)}
                      className="text-red-500 hover:text-red-700 hover:bg-red-50"
                      title="强制删除:同时清除数据库行、分块、磁盘文件"
                    >
                      <ShieldAlert className="w-4 h-4 mr-1" />
                      <span className="text-xs">强制删除</span>
                    </Button>
                  </div>
                ))}
              </div>
              {files.length > 3 && (
                <button
                  onClick={() => setExpanded((v) => !v)}
                  className="text-xs text-purple-600 hover:underline"
                >
                  {expanded ? "收起" : `展开全部 ${files.length} 个 →`}
                </button>
              )}
            </>
          )}
        </CardContent>
      )}
    </Card>
  )
}

// --- 单文件分块查看 Dialog ---
interface ChunksDialogProps {
  file: { id: number; original_name: string } | null
  chunks: KnowledgeChunkRow[]
  loading: boolean
  onOpenChange: (open: boolean) => void
}

function ChunksDialog({ file, chunks, loading, onOpenChange }: ChunksDialogProps) {
  const open = Boolean(file || loading)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        {loading || !file ? (
          <div className="py-16 text-center">
            <Loader2 className="w-8 h-8 mx-auto mb-2 animate-spin text-purple-500" />
            <div className="text-sm text-gray-500">加载分块中...</div>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Layers className="w-5 h-5" />
                {file.original_name}
              </DialogTitle>
              <DialogDescription>
                文件 #{file.id} · {chunks.length} 个分块 · 每个分块可作为独立知识片段被后续大模型引用
              </DialogDescription>
            </DialogHeader>
            <div className="overflow-y-auto max-h-[65vh] -mx-2 px-2 space-y-2">
              {chunks.length === 0 ? (
                <div className="text-center text-gray-500 py-12 text-sm">该文件没有分块数据</div>
              ) : (
                chunks.map((c) => (
                  <div key={c.id} className="border rounded-lg p-3 bg-gray-50">
                    <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs px-2 py-0.5 bg-purple-100 text-purple-700 rounded font-medium">
                          #{c.seq}
                        </span>
                        {c.heading && (
                          <span className="font-medium text-sm truncate">{c.heading}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        {c.tags &&
                          c.tags.split(",").filter(Boolean).map((t) => (
                            <span
                              key={t}
                              className="text-xs px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded"
                            >
                              {t}
                            </span>
                          ))}
                        <span className="text-xs text-gray-400 ml-1">{c.char_count} 字</span>
                      </div>
                    </div>
                    <div className="text-sm text-gray-700 whitespace-pre-wrap">{c.content}</div>
                  </div>
                ))
              )}
            </div>
            <DialogFooter className="mt-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                关闭
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
