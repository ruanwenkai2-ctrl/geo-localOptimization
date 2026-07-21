import { getConfig } from "./config"
import { CC_CONFIG } from "./cc-config"
import { IMAGE_GEN_CONFIG, isImageGenConfigured } from "./image-config"
import {
  SYSTEM_PROMPT,
  buildUserPrompt,
  TITLE_SYSTEM_PROMPT,
  buildTitlePrompt,
  CONTENT_SYSTEM_PROMPT,
  buildContentPrompt,
  FAQ_SYSTEM_PROMPT,
  buildFAQPrompt,
  SCHEMA_SYSTEM_PROMPT,
  buildSchemaPrompt,
  LLMS_SYSTEM_PROMPT,
  buildLLMSPrompt,
  WRITER_SYSTEM_PROMPT,
  buildWriterPrompt,
  buildRefinePrompt,
  CHUNKING_SYSTEM_PROMPT,
  buildChunkingPrompt,
  ARTICLE_BLOCKS_SYSTEM_PROMPT,
  buildArticleBlocksPrompt,
  REVISE_ARTICLE_SYSTEM_PROMPT,
  buildReviseArticlePrompt,
  MONITOR_SUMMARY_SYSTEM_PROMPT,
  buildMonitorSummaryPrompt,
  type PromptContext,
  type BlockPromptOptions,
  type ScoreFeedback,
  type WriterStyle,
  type ChunkOut,
  type ArticleBlock,
  type ArticleBlocksResult,
  type ArticleBlocksPromptOpts,
  type ArticleReviseResult,
  type MonitorSummaryResult,
} from "./prompts"

// CC 大模型调用层(OpenAI 兼容 chat/completions)
// 所有配置来自 ./cc-config.ts(并可被 localStorage 覆盖)

interface CCMessage {
  role: "system" | "user"
  content: string
}

interface CCRequest {
  model: string
  messages: CCMessage[]
  temperature?: number
  max_tokens?: number
}

interface CCChoice {
  index: number
  message: { role: string; content: string }
}

interface CCResponse {
  choices: CCChoice[]
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number }
}

export interface OptimizeResult {
  optimizedTitle: string
  optimizedContent: string
  tldr?: string
  faqs?: FAQPair[]
  changes: string[]
  seoSuggestions: string[]
}

export interface TitleCandidate {
  text: string
  angle: string
  reason: string
}

export interface FAQPair {
  q: string
  a: string
}

export interface SchemaResult {
  schema: Record<string, unknown>
  schemaType: string
  reason: string
}

export interface WriterArticleResult {
  title: string
  content: string
  summary: string
  keywords: string[]
}

function joinUrl(base: string, path: string): string {
  if (!base) return path
  return base.replace(/\/+$/, "") + (path.startsWith("/") ? path : `/${path}`)
}

function resolveCC() {
  const config = getConfig()
  const baseUrl = config.ccBaseUrl || CC_CONFIG.baseUrl
  const apiKey = config.ccApiKey || CC_CONFIG.apiKey
  const model = config.ccModel || CC_CONFIG.model
  if (!baseUrl) throw new Error("尚未配置 CC 接口地址,请在 src/lib/geo/cc-config.ts 中填写 baseUrl")
  if (!apiKey) throw new Error("尚未配置 CC API Key,请在 src/lib/geo/cc-config.ts 中填写 apiKey")
  if (!model) throw new Error("尚未配置 CC 模型 ID,请在 src/lib/geo/cc-config.ts 中填写 model")
  return { baseUrl, apiKey, model }
}

async function chat(
  systemPrompt: string,
  userPrompt: string,
  opts: { temperature?: number; maxTokens?: number; timeoutMs?: number } = {}
): Promise<string> {
  const { baseUrl, apiKey, model } = resolveCC()
  const requestBody: CCRequest = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: opts.temperature ?? CC_CONFIG.temperature,
    max_tokens: opts.maxTokens ?? CC_CONFIG.maxTokens,
  }

  const timeoutMs = opts.timeoutMs ?? CC_CONFIG.timeoutMs
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(joinUrl(baseUrl, "/chat/completions"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    })
    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`CC API 请求失败 (${response.status}): ${errorText.slice(0, 300)}`)
    }
    const data: CCResponse = await response.json()
    if (!data.choices || data.choices.length === 0) throw new Error("CC API 返回为空")
    return data.choices[0].message.content
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`CC API 调用超时(${Math.round(timeoutMs / 1000)}s),可在 src/lib/geo/cc-config.ts 提高 timeoutMs 或稍后重试`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

// --- 鲁棒 JSON 抽取:支持 ```json fence、嵌套对象的平衡括号匹配 ---
// LLM 输出 JSON 常见毛病(观察到会真实发生):
//   1) 字符串内含裸换行(应 \n 却输出真实 LF/CR)
//   2) 全角引号 " " 混进 key/value 分隔位置
//   3) 尾随逗号 ", }" / ", ]"
//   4) 单引号包字符串
// 这里做两次尝试:先直接 parse,失败再走 sanitizeJson 修复重试

function sanitizeJson(src: string): string {
  let out = ""
  let inStr = false
  let escape = false

  // 从位置 i 向后跳过空白,返回下一个非空白字符(找不到返回 "")
  const nextMeaningful = (i: number): string => {
    for (let j = i; j < src.length; j++) {
      const c = src[j]
      if (c === " " || c === "\t" || c === "\n" || c === "\r") continue
      return c
    }
    return ""
  }

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (escape) {
      out += ch
      escape = false
      continue
    }
    if (ch === "\\") {
      out += ch
      escape = true
      continue
    }
    if (inStr) {
      if (ch === "\n") { out += "\\n"; continue }
      if (ch === "\r") { out += "\\r"; continue }
      if (ch === "\t") { out += "\\t"; continue }
      if (ch === '"') {
        // 关键改动:判断这个 " 是"真正的字符串结束",还是内层未转义的引号
        // 真正结束符后面跟的应该是 , } ] : 之一(极少数场景是 EOF)
        const nxt = nextMeaningful(i + 1)
        if (nxt === "" || nxt === "," || nxt === "}" || nxt === "]" || nxt === ":") {
          inStr = false
          out += '"'
        } else {
          // 内层未转义引号 → 补上转义
          out += '\\"'
        }
        continue
      }
      out += ch
      continue
    }
    // 结构外:全角引号归一到半角(极少见但有时模型会写 "key" 用全角)
    if (ch === "“" || ch === "”") {
      out += '"'
      inStr = !inStr
      continue
    }
    if (ch === '"') {
      inStr = true
      out += '"'
      continue
    }
    out += ch
  }
  // 去除尾随逗号 ", }" / ", ]"
  out = out.replace(/,\s*([}\]])/g, "$1")
  return out
}

function extractJSON<T = unknown>(raw: string): T {
  let text = raw.trim()
  // 去除可能的 ```json ``` 围栏
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) text = fence[1].trim()

  // 找第一个 '{' 后,用平衡括号匹配出完整的 JSON 对象
  // 内层未转义引号会让 inStr 状态错乱、depth 提前归零 → 切到错的位置
  // 这里做双策略:平衡匹配拿到的 slice 若解析失败,用"最后一个 } 的位置"重试
  const start = text.indexOf("{")
  if (start < 0) throw new Error("模型未返回 JSON")
  let depth = 0
  let end = -1
  let inStr = false
  let escape = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (escape) {
      escape = false
      continue
    }
    if (ch === "\\") {
      escape = true
      continue
    }
    if (ch === '"') {
      inStr = !inStr
      continue
    }
    if (inStr) continue
    if (ch === "{") depth++
    else if (ch === "}") {
      depth--
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  if (end < 0) {
    // 平衡失败(模型输出被截断,或内层引号让 depth 计数错) → 兜底用最后一个 }
    end = text.lastIndexOf("}")
    if (end < start) throw new Error("模型返回的 JSON 不完整")
  }
  const slice = text.slice(start, end + 1)
  // 备用 slice:如果平衡结果太短(内层 " 让 depth 提前归零),同时准备"最后一个 }"版本
  const lastBrace = text.lastIndexOf("}")
  const alt = lastBrace > end ? text.slice(start, lastBrace + 1) : ""

  // 三级 fallback:
  //   1) 直接 parse slice
  //   2) sanitize(slice) 后 parse:修裸换行、内层未转义引号、尾逗号、全角引号
  //   3) 若平衡匹配可能过早终止,用"最后一个 } 为终点"的 alt slice 再走一遍 sanitize+parse
  try {
    return JSON.parse(slice) as T
  } catch (err1) {
    try {
      const fixed = sanitizeJson(slice)
      return JSON.parse(fixed) as T
    } catch (err2) {
      if (alt) {
        try {
          const fixed2 = sanitizeJson(alt)
          return JSON.parse(fixed2) as T
        } catch {
          // 落到统一错误路径
        }
      }
      const msg1 = err1 instanceof Error ? err1.message : String(err1)
      const msg2 = err2 instanceof Error ? err2.message : String(err2)
      const posMatch = msg2.match(/position (\d+)/)
      let context = ""
      if (posMatch) {
        const p = Number(posMatch[1])
        context = ` | 出错位置附近:${JSON.stringify(slice.slice(Math.max(0, p - 30), p + 30))}`
      }
      throw new Error(`JSON 解析失败: ${msg1};修复重试仍失败: ${msg2}${context}`)
    }
  }
}

// --- 各业务 API ---

export async function optimizeWithAI(context: PromptContext): Promise<OptimizeResult> {
  const content = await chat(SYSTEM_PROMPT, buildUserPrompt(context))
  const parsed = extractJSON<Partial<OptimizeResult>>(content)
  return {
    optimizedTitle: parsed.optimizedTitle || "",
    optimizedContent: parsed.optimizedContent || "",
    tldr: parsed.tldr || "",
    faqs: Array.isArray(parsed.faqs) ? parsed.faqs : [],
    changes: Array.isArray(parsed.changes) ? parsed.changes : [],
    seoSuggestions: Array.isArray(parsed.seoSuggestions) ? parsed.seoSuggestions : [],
  }
}

export async function regenerateTitles(
  context: PromptContext,
  opts: BlockPromptOptions = {}
): Promise<TitleCandidate[]> {
  const content = await chat(TITLE_SYSTEM_PROMPT, buildTitlePrompt(context, opts), { temperature: 0.9 })
  const parsed = extractJSON<{ titles?: TitleCandidate[] }>(content)
  return Array.isArray(parsed.titles) ? parsed.titles : []
}

export async function regenerateContent(
  context: PromptContext,
  opts: BlockPromptOptions = {}
): Promise<{ optimizedContent: string; tldr: string; changes: string[] }> {
  const content = await chat(CONTENT_SYSTEM_PROMPT, buildContentPrompt(context, opts))
  const parsed = extractJSON<{ optimizedContent?: string; tldr?: string; changes?: string[] }>(content)
  return {
    optimizedContent: parsed.optimizedContent || "",
    tldr: parsed.tldr || "",
    changes: Array.isArray(parsed.changes) ? parsed.changes : [],
  }
}

export async function regenerateFAQs(
  context: PromptContext,
  opts: BlockPromptOptions = {}
): Promise<FAQPair[]> {
  const content = await chat(FAQ_SYSTEM_PROMPT, buildFAQPrompt(context, opts), { temperature: 0.8 })
  const parsed = extractJSON<{ faqs?: FAQPair[] }>(content)
  return Array.isArray(parsed.faqs) ? parsed.faqs : []
}

export async function regenerateSchema(
  context: PromptContext,
  opts: BlockPromptOptions = {}
): Promise<SchemaResult> {
  const content = await chat(SCHEMA_SYSTEM_PROMPT, buildSchemaPrompt(context, opts), { temperature: 0.3 })
  const parsed = extractJSON<{ schema?: Record<string, unknown>; schemaType?: string; reason?: string }>(content)
  return {
    schema: parsed.schema || {},
    schemaType: parsed.schemaType || "Article",
    reason: parsed.reason || "",
  }
}

export async function regenerateLLMS(
  context: PromptContext,
  opts: BlockPromptOptions = {}
): Promise<string> {
  const content = await chat(LLMS_SYSTEM_PROMPT, buildLLMSPrompt(context, opts))
  const parsed = extractJSON<{ llmsText?: string }>(content)
  return parsed.llmsText || ""
}

export async function refineByScore(
  context: PromptContext,
  feedback: ScoreFeedback
): Promise<OptimizeResult> {
  const content = await chat(SYSTEM_PROMPT, buildRefinePrompt(context, feedback))
  const parsed = extractJSON<Partial<OptimizeResult>>(content)
  return {
    optimizedTitle: parsed.optimizedTitle || "",
    optimizedContent: parsed.optimizedContent || "",
    tldr: parsed.tldr || "",
    faqs: Array.isArray(parsed.faqs) ? parsed.faqs : [],
    changes: Array.isArray(parsed.changes) ? parsed.changes : [],
    seoSuggestions: Array.isArray(parsed.seoSuggestions) ? parsed.seoSuggestions : [],
  }
}

// 用 LLM 对知识库文档做"语义拆分",返回 chunks 数组
// 上传时前端调它;失败(超时 / 密钥缺 / 响应格式错)会抛出,由前端捕获后退回后端本地兜底
export async function chunkDocumentWithAI(text: string, fileName?: string): Promise<ChunkOut[]> {
  const raw = await chat(CHUNKING_SYSTEM_PROMPT, buildChunkingPrompt(text, fileName), {
    temperature: 0.2, // 低温追求稳定
    maxTokens: 6000,
    timeoutMs: 8 * 60 * 1000, // 8 分钟:长文档拆分
  })
  const parsed = extractJSON<{ chunks?: ChunkOut[] }>(raw)
  if (!parsed?.chunks || !Array.isArray(parsed.chunks)) throw new Error("模型未返回 chunks 数组")
  return parsed.chunks
    .filter((c) => c && typeof c === "object" && String(c.content || "").trim())
    .map((c) => ({
      heading: String(c.heading || "").trim().slice(0, 512),
      content: String(c.content).trim(),
      tags: Array.isArray(c.tags)
        ? c.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 5)
        : [],
    }))
}

// 把已生成的图片(b64 / url)交给后端持久化,拿到本地可访问 URL
// 后端在 server/generated-images/ 存磁盘,通过 GET /api/images/:filename 提供
async function persistImage(input: { b64?: string; url?: string; note?: string }): Promise<string | null> {
  try {
    const res = await fetch("/api/images/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
    if (!res.ok) {
      const t = await res.text().catch(() => "")
      console.warn("[image-persist] 失败", res.status, t.slice(0, 200))
      return null
    }
    const j = (await res.json()) as { url?: string }
    return j.url || null
  } catch (err) {
    console.warn("[image-persist] 异常:", err)
    return null
  }
}

// 图片生成 + 落盘 → 返回本地 URL(如 "/api/images/xxx.png")
// 流程:
//   1. image-config 未填 → 直接返回 null,前端保留 imagePrompt 占位
//   2. 有 refImageUrls → 走 /v1/images/edits(multipart,把参考图作为 image 上传),让模型基于公司图例产出符合场景的图
//      没有 → 走 baseUrl+path(/v1/images/generations,pure text-to-image)
//   3. 拿到 b64 / url,调后端 /api/images/save 换成本地 URL
//   4. 任一环节失败,静默返回 null,前端保留占位
export async function generateImageForPrompt(
  prompt: string,
  refImageUrls: string[] = []
): Promise<string | null> {
  if (!isImageGenConfigured()) return null
  const trimmed = prompt.trim()
  if (!trimmed) return null

  const c = IMAGE_GEN_CONFIG
  const fullPrompt = c.style ? `${c.style};${trimmed}` : trimmed
  const refs = refImageUrls.filter((u) => typeof u === "string" && u.trim())

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), c.timeoutMs)
  try {
    let res: Response
    if (refs.length > 0) {
      // 有公司图例:走 edits,把参考图作为 image 字段上传(gpt-image-2 支持多张)
      const editsUrl = c.baseUrl.replace(/\/+$/, "") + "/v1/images/edits"
      const form = new FormData()
      form.append("model", c.model)
      form.append("prompt", fullPrompt)
      form.append("size", c.size)
      form.append("n", "1")
      // 参考图从本地 URL 拉回 blob,塞进 form
      // 拉不下来的图直接跳过,至少还能保证走 text-only 的兜底
      const blobs = await Promise.all(
        refs.map(async (u) => {
          try {
            const r = await fetch(u)
            if (!r.ok) return null
            const b = await r.blob()
            return b
          } catch {
            return null
          }
        })
      )
      const okBlobs = blobs.filter((b): b is Blob => !!b)
      if (okBlobs.length === 0) {
        console.warn("[image-gen] 参考图全部下载失败,回退到 text-to-image")
        return await generateImageForPrompt(prompt, []) // 递归但 refs 为空 → 走 generations
      }
      okBlobs.forEach((b, i) => {
        // 用扩展名兜底,不然某些服务端会拒
        const ext =
          b.type === "image/jpeg" ? "jpg" :
          b.type === "image/webp" ? "webp" :
          b.type === "image/gif" ? "gif" : "png"
        form.append("image", b, `ref_${i}.${ext}`)
      })
      res = await fetch(editsUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${c.apiKey}` }, // 不设 Content-Type,由 FormData 自带 boundary
        body: form,
        signal: controller.signal,
      })
    } else {
      // 无参考图:走 generations(text-to-image)
      const genUrl = c.baseUrl.replace(/\/+$/, "") + (c.path.startsWith("/") ? c.path : `/${c.path}`)
      res = await fetch(genUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${c.apiKey}`,
        },
        body: JSON.stringify({
          model: c.model,
          prompt: fullPrompt,
          size: c.size,
          n: 1,
        }),
        signal: controller.signal,
      })
    }

    if (!res.ok) {
      const t = await res.text().catch(() => "")
      console.warn(`[image-gen] 请求失败 ${res.status}`, t.slice(0, 300))
      return null
    }
    const data = (await res.json().catch(() => null)) as {
      data?: Array<{ url?: string; b64_json?: string }>
    } | null
    if (!data?.data || data.data.length === 0) return null
    const first = data.data[0]

    if (first.b64_json) {
      return await persistImage({
        b64: first.b64_json,
        note: fullPrompt.slice(0, 200),
      })
    }
    if (first.url) {
      return await persistImage({ url: first.url, note: fullPrompt.slice(0, 200) })
    }
    return null
  } catch (err) {
    console.warn("[image-gen] 异常,保留 prompt 占位:", err)
    return null
  } finally {
    clearTimeout(timer)
  }
}

// 基于知识库合并文本,生成"文本 + 图片" blocks 结构文章(GEOWriter 用)
// opts.presetImages:公司图例 URL 列表。**不再直接把图 URL 塞进 imageUrl**,而是作为参考图
// 传给 image API 的 /edits 端点,让模型基于图例风格 + 当前 block 的 imagePrompt 产出符合场景的图。
export async function generateArticleBlocks(
  guidance: string,
  opts: ArticleBlocksPromptOpts & { presetImages?: string[] }
): Promise<ArticleBlocksResult> {
  if (!guidance || !guidance.trim()) {
    throw new Error("知识库内容为空,无法生成文章")
  }
  const raw = await chat(ARTICLE_BLOCKS_SYSTEM_PROMPT, buildArticleBlocksPrompt(guidance, opts), {
    temperature: 0.85,
    maxTokens: 6000,
    // 单篇文章生成留 10 分钟;后续多文章关联可以在 opts 里再上探
    timeoutMs: 10 * 60 * 1000,
  })
  const parsed = extractJSON<Partial<ArticleBlocksResult>>(raw)
  const title = String(parsed.title || "").trim()
  const summary = String(parsed.summary || "").trim()
  const rawBlocks = Array.isArray(parsed.blocks) ? parsed.blocks : []
  const blocks: ArticleBlock[] = []
  for (const b of rawBlocks) {
    if (!b || typeof b !== "object") continue
    if ((b as { type?: string }).type === "text") {
      const content = String((b as { content?: string }).content || "").trim()
      if (!content) continue
      const heading = String((b as { heading?: string }).heading || "").trim()
      blocks.push({ type: "text", content, ...(heading ? { heading } : {}) })
    } else if ((b as { type?: string }).type === "image") {
      const imagePrompt = String((b as { imagePrompt?: string }).imagePrompt || "").trim()
      if (!imagePrompt) continue
      blocks.push({
        type: "image",
        imagePrompt,
        alt: String((b as { alt?: string }).alt || "").trim().slice(0, 60),
        caption: String((b as { caption?: string }).caption || "").trim().slice(0, 80),
      })
    }
  }
  if (blocks.length === 0) throw new Error("模型未产出有效的 blocks")

  // 生图:每个 image block 各自基于 (imagePrompt + 公司图例参考) 出图
  // 参考图整批复用(用户勾选的那批 URL),模型会按提示词把公司图元素融合进新场景
  const refs = (opts.presetImages || []).filter((u) => typeof u === "string" && u.trim())
  if (isImageGenConfigured()) {
    await Promise.all(
      blocks.map(async (b) => {
        if (b.type !== "image") return
        try {
          const url = await generateImageForPrompt(b.imagePrompt, refs)
          if (url) b.imageUrl = url
        } catch {
          // 保留 prompt 占位
        }
      })
    )
  }

  return {
    title: title || "未命名文章",
    summary,
    blocks,
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String).filter(Boolean) : [],
  }
}

// GEO Monitor 数据 → AI 结构化洞察报告
export async function summarizeGeoMonitor(dashboard: unknown): Promise<MonitorSummaryResult> {
  const raw = await chat(MONITOR_SUMMARY_SYSTEM_PROMPT, buildMonitorSummaryPrompt(dashboard), {
    temperature: 0.35,
    maxTokens: 2500,
    timeoutMs: 5 * 60 * 1000,
  })
  const parsed = extractJSON<Partial<MonitorSummaryResult>>(raw)
  const toArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.map((x) => String(x || "").trim()).filter(Boolean) : []
  return {
    executive_summary: String(parsed.executive_summary || "").trim(),
    key_findings: toArr(parsed.key_findings),
    opportunities: toArr(parsed.opportunities),
    risks: toArr(parsed.risks),
    next_steps: toArr(parsed.next_steps),
  }
}

// AI 根据审核意见修改文章;返回结构与 generateArticleBlocks 相同,多一个 changesSummary
export async function reviseArticleWithAI(
  oldBlocks: ArticleBlock[],
  reviewComment: string,
  reviewerRole: "medical" | "legal",
  guidance: string
): Promise<ArticleReviseResult> {
  if (!oldBlocks || oldBlocks.length === 0) throw new Error("旧文章内容为空")
  if (!reviewComment.trim()) throw new Error("审核意见不能为空")
  const raw = await chat(
    REVISE_ARTICLE_SYSTEM_PROMPT,
    buildReviseArticlePrompt(oldBlocks, reviewComment, reviewerRole, guidance || ""),
    { temperature: 0.55, maxTokens: 6000, timeoutMs: 10 * 60 * 1000 } // 10 分钟:整篇改稿
  )
  const parsed = extractJSON<Partial<ArticleReviseResult>>(raw)
  const rawBlocks = Array.isArray(parsed.blocks) ? parsed.blocks : []
  const blocks: ArticleBlock[] = []
  for (const b of rawBlocks) {
    if (!b || typeof b !== "object") continue
    if ((b as { type?: string }).type === "text") {
      const content = String((b as { content?: string }).content || "").trim()
      if (!content) continue
      const heading = String((b as { heading?: string }).heading || "").trim()
      blocks.push({ type: "text", content, ...(heading ? { heading } : {}) })
    } else if ((b as { type?: string }).type === "image") {
      const imagePrompt = String((b as { imagePrompt?: string }).imagePrompt || "").trim()
      if (!imagePrompt) continue
      blocks.push({
        type: "image",
        imagePrompt,
        alt: String((b as { alt?: string }).alt || "").trim().slice(0, 60),
        caption: String((b as { caption?: string }).caption || "").trim().slice(0, 80),
      })
    }
  }
  if (blocks.length === 0) throw new Error("模型未返回有效的 blocks")

  // 同 generateArticleBlocks:补图不阻断
  if (isImageGenConfigured()) {
    await Promise.all(
      blocks.map(async (b) => {
        if (b.type !== "image") return
        try {
          const url = await generateImageForPrompt(b.imagePrompt)
          if (url) b.imageUrl = url
        } catch {
          // ignore
        }
      })
    )
  }

  return {
    title: String(parsed.title || "").trim() || "未命名文章",
    summary: String(parsed.summary || "").trim(),
    blocks,
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String).filter(Boolean) : [],
    changesSummary: String(parsed.changesSummary || "").trim(),
  }
}

export async function generateArticle(
  context: PromptContext,
  style: WriterStyle,
  opts: { variantSeed?: number; minWords?: number; maxWords?: number } = {}
): Promise<WriterArticleResult> {
  const content = await chat(WRITER_SYSTEM_PROMPT, buildWriterPrompt(context, style, opts), { temperature: 0.85 })
  const parsed = extractJSON<Partial<WriterArticleResult>>(content)
  return {
    title: parsed.title || "",
    content: parsed.content || "",
    summary: parsed.summary || "",
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
  }
}

export async function testApiConnection(): Promise<{ success: boolean; message: string }> {
  try {
    const { baseUrl, apiKey, model } = resolveCC()
    const response = await fetch(joinUrl(baseUrl, "/chat/completions"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 10,
      }),
    })
    if (response.ok) return { success: true, message: "连接成功" }
    const errorText = await response.text()
    return { success: false, message: `连接失败 (${response.status}): ${errorText.slice(0, 200)}` }
  } catch (err) {
    return { success: false, message: err instanceof Error ? err.message : "未知错误" }
  }
}
