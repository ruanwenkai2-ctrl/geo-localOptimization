// GEO Toolkit 本地后端服务
// 端口: 4000;以 /api 为统一前缀
// 数据库: MySQL geo_toolkit (root / wenkai123)
//
// 端点:
//   GET    /api/health
//   GET    /api/records?limit=&offset=        列表
//   GET    /api/records/stats                 统计(总数 / 平均提升 / 最高得分)
//   GET    /api/records/:id                   详情(含 blocks 与 feedbacks)
//   POST   /api/records                       新建一条优化记录(含 blocks)
//   PATCH  /api/records/:id                   更新评分 / 标题等概要字段
//   PUT    /api/records/:id/blocks/:kind      新增/更新一个分块(单点重生成时调用)
//   POST   /api/records/:id/feedbacks         追加一条用户效果反馈
//   GET    /api/records/:id/feedbacks         查询某记录的全部反馈
//   DELETE /api/records/:id                   软删该条(?hard=1 硬删)
//   DELETE /api/records/__all__               清空全部(软删;?hard=1 硬删)
//
// 知识库:
//   POST   /api/knowledge/parse               仅解析文件 → 返回纯文本(不入库,供前端做 AI 拆分)
//   POST   /api/knowledge/upload              上传:优先用 chunksJson,缺失则本地拆分兜底
//   GET    /api/knowledge                     文件列表(排除 is_deleted)
//   GET    /api/knowledge/active              旧接口:返回所有 is_active 的合并文本
//   POST   /api/knowledge/for-optimize        按 fileIds 返回定向合并文本
//   GET    /api/knowledge/:id                 单文件详情(含全文)
//   GET    /api/knowledge/:id/chunks          单文件分块列表
//   PATCH  /api/knowledge/:id                 更新 is_active / note
//   DELETE /api/knowledge/:id                 逻辑删除(?hard=1 强制:物理删除 + 删磁盘)

const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const express = require("express")
const cors = require("cors")
const mysql = require("mysql2/promise")
const multer = require("multer")
const mammoth = require("mammoth")

const PORT = process.env.GEO_SERVER_PORT ? Number(process.env.GEO_SERVER_PORT) : 4000

const KNOWLEDGE_DIR = path.join(__dirname, "knowledge")
if (!fs.existsSync(KNOWLEDGE_DIR)) fs.mkdirSync(KNOWLEDGE_DIR, { recursive: true })
const ALLOWED_EXTS = new Set([".md", ".markdown", ".txt", ".docx"])
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // 10 MiB

const dbConfig = {
  host: process.env.GEO_DB_HOST || "127.0.0.1",
  port: process.env.GEO_DB_PORT ? Number(process.env.GEO_DB_PORT) : 3306,
  user: process.env.GEO_DB_USER || "root",
  password: process.env.GEO_DB_PASSWORD || "wenkai123",
  database: process.env.GEO_DB_NAME || "geo_toolkit",
  charset: "utf8mb4_unicode_ci",
  connectionLimit: 10,
  decimalNumbers: true,
}

async function ensureDatabaseAndSchema() {
  // 第一次启动时,如果库不存在则创建,然后跑一遍 schema.sql(IF NOT EXISTS 安全)
  const bootstrap = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    multipleStatements: true,
  })
  try {
    const sqlPath = path.join(__dirname, "schema.sql")
    if (fs.existsSync(sqlPath)) {
      const sql = fs.readFileSync(sqlPath, "utf8")
      await bootstrap.query(sql)
    } else {
      await bootstrap.query(
        `CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
      )
    }
  } finally {
    await bootstrap.end()
  }
}

const pool = mysql.createPool(dbConfig)

// 幂等迁移:给已存在的表补列(MySQL 8 不支持 ADD COLUMN IF NOT EXISTS,手动查 information_schema)
// 新增 OSS 相关列:storage / oss_key / url。已存在则跳过,可反复执行。
async function ensureColumns() {
  const wanted = [
    ["asset_images", "storage", "VARCHAR(8) NOT NULL DEFAULT 'local'"],
    ["asset_images", "oss_key", "VARCHAR(512) NOT NULL DEFAULT ''"],
    ["asset_images", "url", "VARCHAR(1024) NOT NULL DEFAULT ''"],
    ["generated_images", "storage", "VARCHAR(8) NOT NULL DEFAULT 'local'"],
    ["generated_images", "oss_key", "VARCHAR(512) NOT NULL DEFAULT ''"],
    ["generated_images", "url", "VARCHAR(1024) NOT NULL DEFAULT ''"],
  ]
  for (const [table, col, def] of wanted) {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [dbConfig.database, table, col]
    )
    if (rows[0].n === 0) {
      await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`)
      console.log(`[migrate] ${table}.${col} 已补充`)
    }
  }
}


const app = express()
app.use(cors())
// 全局 JSON:同时记录 rawBody(HMAC 验签需要原始字节)
app.use(
  express.json({
    limit: "10mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf
    },
  })
)

// 审核系统:
//   POST /api/auth/login|logout   /api/auth/me
//   GET  /api/articles                        列表(按角色过滤 status)
//   GET  /api/articles/:id                    详情(带审核历史 + 版本列表)
//   GET  /api/articles/:id/revisions/:revId   单版本详情(含全文 blocks)
//   GET  /api/articles/:id/timeline           全流程时间线(create + revise + review 合并)
//   POST /api/articles                        入库(自动写 revision#1)
//   POST /api/articles/:id/review             审核动作(approve/reject)
//   POST /api/articles/:id/revise             AI 修改产生新版本 + 回退到 pending
const { registerReviewRoutes } = require("./review")
registerReviewRoutes(app, pool)

// AI GEO Monitor 推送接口(PUSH_API.md v1)
//   GET  /api/v1/geo/ping
//   POST /api/v1/geo/batches                  主上报,幂等,body≤8MB
//   POST /api/v1/geo/batches/:batch_id/chunks 分片(501 未实现)
//   GET  /api/v1/geo/batches                  查询列表
//   GET  /api/v1/geo/batches/:batch_id        查询详情
const { registerPushRoutes } = require("./push")
registerPushRoutes(app, pool)

// 文章知识库(article_kb):审核通过的文章供 GEOWriter 混合注入
//   POST   /api/article-kb                       启用某 article_id
//   GET    /api/article-kb                       列表(分页)
//   GET    /api/article-kb/:id                   单条详情
//   POST   /api/article-kb/for-optimize          按 ids 拿合并文本
//   PATCH  /api/article-kb/:id                   更新 is_active
//   DELETE /api/article-kb/:id                   软删(?hard=1 硬删)
//   GET    /api/article-kb/by-article/:articleId 查是否已启用
const { registerArticleKbRoutes } = require("./article-kb")
registerArticleKbRoutes(app, pool)

// 图片持久化 —— GEOWriter 生成的图存本地 + 静态托管
//   POST /api/images/save
//   GET  /api/images/:filename
//   GET  /api/images
const { registerImageRoutes } = require("./images")
registerImageRoutes(app, pool)

// 图片资源库 —— 用户上传的公司图例/设备图,供 GEOWriter 挑选参与文章生成
//   POST   /api/assets              上传单张(multipart)
//   GET    /api/assets              列表(?includeDeleted=1 包含已删除)
//   GET    /api/assets/:filename    静态托管
//   DELETE /api/assets/:id          逻辑删除(?hard=1 物理删除)
//   POST   /api/assets/:id/restore  恢复
const { registerAssetRoutes } = require("./assets")
registerAssetRoutes(app, pool)

// --- 工具 ---
function toJSON(v) {
  if (v === null || v === undefined) return null
  try {
    return JSON.parse(v)
  } catch {
    return v
  }
}
function asyncRoute(fn) {
  return (req, res, next) => fn(req, res, next).catch(next)
}

// --- 健康检查 ---
app.get(
  "/api/health",
  asyncRoute(async (_req, res) => {
    const [rows] = await pool.query("SELECT 1 AS ok")
    res.json({ ok: rows[0].ok === 1, db: dbConfig.database })
  })
)

// --- 统计(排除已逻辑删除) ---
app.get(
  "/api/records/stats",
  asyncRoute(async (_req, res) => {
    const [rows] = await pool.query(`
      SELECT
        COUNT(*) AS total,
        ROUND(AVG(delta_score)) AS avg_delta,
        MAX(optimized_score) AS max_score
      FROM optimization_records
      WHERE is_deleted = 0
    `)
    const r = rows[0] || {}
    res.json({
      total: Number(r.total || 0),
      avgDelta: r.avg_delta === null ? 0 : Number(r.avg_delta),
      maxScore: r.max_score === null ? 0 : Number(r.max_score),
    })
  })
)

// --- 列表(排除已逻辑删除) ---
app.get(
  "/api/records",
  asyncRoute(async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200)
    const offset = Math.max(Number(req.query.offset) || 0, 0)
    const [rows] = await pool.query(
      `SELECT id, source_url, input_mode, original_title, optimized_title, keywords,
              ai_provider, use_ai, original_score, optimized_score, delta_score,
              completeness, richness, freshness, authority, compatibility, ai_readability,
              created_at, updated_at
       FROM optimization_records
       WHERE is_deleted = 0
       ORDER BY id DESC
       LIMIT ? OFFSET ?`,
      [limit, offset]
    )
    res.json({ items: rows, limit, offset })
  })
)

// --- 详情(排除已逻辑删除) ---
app.get(
  "/api/records/:id",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })

    const [recordRows] = await pool.query(
      `SELECT * FROM optimization_records WHERE id = ? AND is_deleted = 0`,
      [id]
    )
    if (recordRows.length === 0) return res.status(404).json({ error: "not found" })

    const [blockRows] = await pool.query(
      `SELECT block_kind, payload, version, updated_at FROM optimization_blocks WHERE record_id = ?`,
      [id]
    )
    const [feedbackRows] = await pool.query(
      `SELECT id, effect_rating, effect_note, use_for_training, created_at
       FROM optimization_feedbacks WHERE record_id = ? ORDER BY id DESC`,
      [id]
    )

    const blocks = {}
    for (const b of blockRows) blocks[b.block_kind] = { value: toJSON(b.payload), version: b.version, updatedAt: b.updated_at }

    res.json({
      record: recordRows[0],
      blocks,
      feedbacks: feedbackRows,
    })
  })
)

// --- 新建 ---
app.post(
  "/api/records",
  asyncRoute(async (req, res) => {
    const body = req.body || {}
    const conn = await pool.getConnection()
    try {
      await conn.beginTransaction()
      const delta =
        body.optimizedScore != null && body.originalScore != null
          ? body.optimizedScore - body.originalScore
          : null
      const [result] = await conn.query(
        `INSERT INTO optimization_records
         (source_url, input_mode, original_title, optimized_title, keywords,
          ai_provider, use_ai, original_score, optimized_score, delta_score,
          completeness, richness, freshness, authority, compatibility, ai_readability)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          (body.sourceUrl || "").slice(0, 1024),
          body.inputMode === "manual" ? "manual" : "url",
          (body.originalTitle || "").slice(0, 512),
          (body.optimizedTitle || "").slice(0, 512),
          (body.keywords || "").slice(0, 1024),
          (body.aiProvider || "cc").slice(0, 64),
          body.useAI ? 1 : 0,
          body.originalScore ?? null,
          body.optimizedScore ?? null,
          delta,
          body.completeness ?? null,
          body.richness ?? null,
          body.freshness ?? null,
          body.authority ?? null,
          body.compatibility ?? null,
          body.aiReadability ?? null,
        ]
      )
      const id = result.insertId

      const blocks = body.blocks || {}
      for (const kind of Object.keys(blocks)) {
        if (blocks[kind] === undefined) continue
        await conn.query(
          `INSERT INTO optimization_blocks (record_id, block_kind, payload, version)
           VALUES (?, ?, ?, 1)
           ON DUPLICATE KEY UPDATE payload = VALUES(payload), version = version + 1`,
          [id, kind, JSON.stringify(blocks[kind])]
        )
      }

      await conn.commit()
      res.json({ id })
    } catch (err) {
      await conn.rollback()
      throw err
    } finally {
      conn.release()
    }
  })
)

// --- 更新主表(评分/标题) ---
app.patch(
  "/api/records/:id",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
    const b = req.body || {}

    const fields = []
    const values = []
    const push = (col, val) => {
      if (val !== undefined) {
        fields.push(`${col} = ?`)
        values.push(val)
      }
    }
    push("optimized_title", b.optimizedTitle)
    push("optimized_score", b.optimizedScore)
    push("original_score", b.originalScore)
    push("completeness", b.completeness)
    push("richness", b.richness)
    push("freshness", b.freshness)
    push("authority", b.authority)
    push("compatibility", b.compatibility)
    push("ai_readability", b.aiReadability)

    if (b.optimizedScore !== undefined || b.originalScore !== undefined) {
      // 重新计算 delta
      fields.push(
        "delta_score = (CASE WHEN optimized_score IS NULL OR original_score IS NULL THEN NULL ELSE optimized_score - original_score END)"
      )
    }

    if (fields.length === 0) return res.json({ ok: true, unchanged: true })

    values.push(id)
    await pool.query(`UPDATE optimization_records SET ${fields.join(", ")} WHERE id = ?`, values)
    res.json({ ok: true })
  })
)

// --- upsert 一个分块 ---
app.put(
  "/api/records/:id/blocks/:kind",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    const kind = String(req.params.kind || "").slice(0, 32)
    if (!Number.isFinite(id) || !kind) return res.status(400).json({ error: "invalid params" })
    const payload = req.body?.payload
    if (payload === undefined) return res.status(400).json({ error: "payload required" })

    await pool.query(
      `INSERT INTO optimization_blocks (record_id, block_kind, payload, version)
       VALUES (?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE payload = VALUES(payload), version = version + 1`,
      [id, kind, JSON.stringify(payload)]
    )
    res.json({ ok: true })
  })
)

// --- feedbacks ---
app.post(
  "/api/records/:id/feedbacks",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
    const b = req.body || {}
    const note = (b.effectNote || "").toString()
    if (!note.trim()) return res.status(400).json({ error: "effectNote required" })

    const [result] = await pool.query(
      `INSERT INTO optimization_feedbacks (record_id, effect_rating, effect_note, use_for_training)
       VALUES (?, ?, ?, ?)`,
      [
        id,
        b.effectRating == null ? null : Math.max(1, Math.min(5, Number(b.effectRating))),
        note.slice(0, 8000),
        b.useForTraining === false ? 0 : 1,
      ]
    )
    res.json({ id: result.insertId })
  })
)

app.get(
  "/api/records/:id/feedbacks",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
    const [rows] = await pool.query(
      `SELECT id, effect_rating, effect_note, use_for_training, created_at
       FROM optimization_feedbacks WHERE record_id = ? ORDER BY id DESC`,
      [id]
    )
    res.json({ items: rows })
  })
)

// --- delete(默认软删,?hard=1 才物理删除,级联清 blocks/feedbacks) ---
// 批量清空全部:必须在 /:id 之前声明,否则会被识别为 id="__all__"
app.delete(
  "/api/records/__all__",
  asyncRoute(async (req, res) => {
    const hard = req.query.hard === "1"
    if (hard) {
      const [r] = await pool.query(`DELETE FROM optimization_records WHERE 1 = 1`)
      return res.json({ ok: true, mode: "hard", affected: r.affectedRows })
    }
    const [r] = await pool.query(
      `UPDATE optimization_records SET is_deleted = 1, deleted_at = CURRENT_TIMESTAMP WHERE is_deleted = 0`
    )
    res.json({ ok: true, mode: "soft", affected: r.affectedRows })
  })
)

app.delete(
  "/api/records/:id",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
    const hard = req.query.hard === "1"
    if (hard) {
      await pool.query(`DELETE FROM optimization_records WHERE id = ?`, [id])
      return res.json({ ok: true, mode: "hard" })
    }
    const [r] = await pool.query(
      `UPDATE optimization_records SET is_deleted = 1, deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND is_deleted = 0`,
      [id]
    )
    if (r.affectedRows === 0) return res.status(404).json({ error: "not found or already deleted" })
    res.json({ ok: true, mode: "soft" })
  })
)

// ============================================================================
// 知识库(用于 GEO 优化的方向指导文件)
//   - 上传时按标题 / 双换行段落切成 chunks(便于后续按需注入)
//   - 删除支持逻辑删除(默认)与强制删除(?hard=1 删磁盘 + 物理删除行)
//   - GET /:id/chunks 查看单文件分块
//   - POST /for-optimize 根据 fileIds 数组返回合并后的 guidance 文本
// ============================================================================

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
})

async function extractText(buffer, ext) {
  const e = ext.toLowerCase()
  if (e === ".md" || e === ".markdown" || e === ".txt") {
    return buffer.toString("utf8")
  }
  if (e === ".docx") {
    const { value } = await mammoth.extractRawText({ buffer })
    return value || ""
  }
  if (e === ".doc") {
    throw new Error(".doc 格式不受支持,请另存为 .docx 后再上传")
  }
  throw new Error(`不支持的扩展名: ${ext}`)
}

// multer 默认按 latin1 解 originalname,导致中文乱码
// 只对含高位字节 (0x80-0xFF) 的名字做纠正:那些通常是被误解的 UTF-8 字节
// 逆解后若含 U+FFFD 替换字符说明原名本就是拉丁语言,回退用原值
function fixOriginalName(name) {
  if (!name) return "upload"
  if (!/[\x80-\xFF]/.test(name)) return name
  try {
    const fixed = Buffer.from(name, "latin1").toString("utf8")
    if (!fixed || fixed.includes("�")) return name
    return fixed
  } catch {
    return name
  }
}

// 归一化前端传来的 AI 拆分结果;失败或字段缺就走本地兜底
function normalizeChunks(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const content = String(item.content || "").trim()
    if (!content) continue
    const heading = String(item.heading || "").slice(0, 512)
    const tags = Array.isArray(item.tags) ? item.tags.join(",") : String(item.tags || "")
    out.push({
      seq: 0, // 稍后重编
      heading,
      content,
      char_count: Array.from(content).length,
      tags: tags.slice(0, 255),
    })
  }
  out.forEach((c, i) => (c.seq = i))
  return out
}

// 把整段文本按 Markdown 标题 / 双换行切分成 chunk 列表(本地启发式,兜底用)
// 输出: [{ seq, heading, content, char_count, tags }]
function splitIntoChunks(fullText) {
  const CHUNK_HARD_LIMIT = 1200 // 单块字符上限,超了再按段落二次切
  const chunks = []
  let seq = 0

  // 用 markdown ATX 标题作为分节点
  const sections = []
  let currentHeading = ""
  let buf = []
  const lines = fullText.split("\n")
  for (const line of lines) {
    const m = line.match(/^#{1,6}\s+(.+?)\s*$/)
    if (m) {
      if (buf.length > 0 || currentHeading) {
        sections.push({ heading: currentHeading, body: buf.join("\n").trim() })
      }
      currentHeading = m[1].trim()
      buf = []
    } else {
      buf.push(line)
    }
  }
  if (buf.length > 0 || currentHeading) {
    sections.push({ heading: currentHeading, body: buf.join("\n").trim() })
  }

  const addChunk = (heading, content, tags) => {
    const c = content.trim()
    if (!c) return
    chunks.push({
      seq: seq++,
      heading: heading.slice(0, 512),
      content: c,
      char_count: Array.from(c).length,
      tags: (tags || "").slice(0, 255),
    })
  }

  const guessTags = (heading, body) => {
    const h = (heading || "") + " " + body.slice(0, 60)
    const tags = []
    if (/禁用词|禁止|不要用|避免/.test(h)) tags.push("禁用词")
    if (/语调|口吻|风格|tone/i.test(h)) tags.push("语调")
    if (/术语|词汇|glossary/i.test(h)) tags.push("术语")
    if (/定义|概念/.test(h)) tags.push("定义")
    if (/免责|声明|disclaimer/i.test(h)) tags.push("免责声明")
    if (/示例|例子|案例/.test(h)) tags.push("示例")
    if (/关键词|keyword/i.test(h)) tags.push("关键词")
    if (/受众|读者|人群/.test(h)) tags.push("受众")
    return tags.join(",")
  }

  for (const s of sections) {
    const body = s.body
    if (!body && !s.heading) continue
    const tags = guessTags(s.heading, body)

    if (body.length <= CHUNK_HARD_LIMIT) {
      addChunk(s.heading, body, tags)
      continue
    }
    // 太长:按空行再拆
    const paras = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    let acc = []
    let accLen = 0
    for (const p of paras) {
      if (accLen + p.length > CHUNK_HARD_LIMIT && acc.length > 0) {
        addChunk(s.heading, acc.join("\n\n"), tags)
        acc = []
        accLen = 0
      }
      acc.push(p)
      accLen += p.length
    }
    if (acc.length > 0) addChunk(s.heading, acc.join("\n\n"), tags)
  }

  // 若没有任何标题,整段作为一个 chunk
  if (chunks.length === 0 && fullText.trim()) {
    addChunk("", fullText.trim().slice(0, CHUNK_HARD_LIMIT), "")
  }
  return chunks
}

// 一次性:修复历史已入库文件名的 latin1 乱码
// 对每条记录尝试 latin1→utf8 逆解,只在解出来的字符串不含 U+FFFD 且与原值不同时才更新
app.post(
  "/api/knowledge/fix-names",
  asyncRoute(async (_req, res) => {
    const [rows] = await pool.query(
      `SELECT id, original_name FROM knowledge_files WHERE is_deleted = 0`
    )
    const changes = []
    for (const r of rows) {
      if (!/[\x80-\xFF]/.test(r.original_name)) continue
      let fixed
      try {
        fixed = Buffer.from(r.original_name, "latin1").toString("utf8")
      } catch {
        continue
      }
      if (!fixed || fixed === r.original_name || fixed.includes("�")) continue
      await pool.query(
        `UPDATE knowledge_files SET original_name = ? WHERE id = ?`,
        [fixed.slice(0, 255), r.id]
      )
      changes.push({ id: r.id, before: r.original_name, after: fixed })
    }
    res.json({ ok: true, fixed: changes.length, changes })
  })
)
// 前端拿到文本后可以直接送 LLM 做语义拆分,再走 /upload 带着 chunksJson 一起入库
app.post(
  "/api/knowledge/parse",
  upload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "缺少文件字段 file" })
    const original = fixOriginalName(req.file.originalname || "upload")
    const ext = path.extname(original).toLowerCase()
    if (!ALLOWED_EXTS.has(ext)) {
      return res.status(400).json({ error: `不支持的扩展名 ${ext}(仅支持 .md/.markdown/.txt/.docx)` })
    }
    let text = ""
    try {
      text = await extractText(req.file.buffer, ext)
    } catch (err) {
      return res.status(400).json({ error: `解析失败: ${err.message || err}` })
    }
    text = text.replace(/\r\n/g, "\n").trim()
    if (!text) return res.status(400).json({ error: "文件解析后为空" })
    res.json({
      originalName: original,
      fileExt: ext,
      mimeType: req.file.mimetype || "",
      sizeBytes: req.file.size,
      text,
      charCount: Array.from(text).length,
    })
  })
)

// 上传:字段名 file;可选表单字段:
//   note — 备注
//   chunksJson — 前端已用 LLM 拆好的分块 JSON 数组(优先使用);缺失则本地启发式兜底
app.post(
  "/api/knowledge/upload",
  upload.single("file"),
  asyncRoute(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "缺少文件字段 file" })
    const original = fixOriginalName(req.file.originalname || "upload")
    const ext = path.extname(original).toLowerCase()
    if (!ALLOWED_EXTS.has(ext)) {
      return res.status(400).json({ error: `不支持的扩展名 ${ext}(仅支持 .md/.markdown/.txt/.docx)` })
    }

    let text = ""
    try {
      text = await extractText(req.file.buffer, ext)
    } catch (err) {
      return res.status(400).json({ error: `解析失败: ${err.message || err}` })
    }
    text = text.replace(/\r\n/g, "\n").trim()
    if (!text) return res.status(400).json({ error: "文件解析后为空" })

    // 优先使用前端传入的 AI 语义分块;失败/缺就用本地启发式
    let chunks = []
    let chunkSource = "local"
    if (req.body?.chunksJson) {
      try {
        const parsed = JSON.parse(req.body.chunksJson)
        chunks = normalizeChunks(parsed)
        if (chunks.length > 0) chunkSource = "ai"
      } catch (err) {
        console.warn("[knowledge] chunksJson 解析失败,退回本地拆分:", err.message)
      }
    }
    if (chunks.length === 0) {
      chunks = splitIntoChunks(text)
    }

    // 存磁盘(用带时间戳的唯一文件名,防止覆盖)
    const uniq = crypto.randomBytes(8).toString("hex")
    const safeBase = original.replace(/[^\w\-一-龥.]/g, "_").slice(0, 120)
    const stored = `${Date.now()}_${uniq}_${safeBase}`
    const storagePath = path.join(KNOWLEDGE_DIR, stored)
    fs.writeFileSync(storagePath, req.file.buffer)

    const conn = await pool.getConnection()
    try {
      await conn.beginTransaction()
      const [result] = await conn.query(
        `INSERT INTO knowledge_files
         (filename, original_name, mime_type, file_ext, size_bytes, storage_path, extracted_text, char_count, chunk_count, is_active, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          stored,
          original.slice(0, 255),
          (req.file.mimetype || "").slice(0, 128),
          ext,
          req.file.size,
          storagePath,
          text,
          Array.from(text).length,
          chunks.length,
          (req.body?.note || "").slice(0, 512),
        ]
      )
      const fileId = result.insertId

      if (chunks.length > 0) {
        const values = chunks.map((c) => [fileId, c.seq, c.heading, c.content, c.char_count, c.tags])
        await conn.query(
          `INSERT INTO knowledge_chunks (file_id, seq, heading, content, char_count, tags) VALUES ?`,
          [values]
        )
      }
      await conn.commit()
      res.json({ id: fileId, chunkCount: chunks.length, chunkSource })
    } catch (err) {
      await conn.rollback()
      try {
        if (fs.existsSync(storagePath)) fs.unlinkSync(storagePath)
      } catch {}
      throw err
    } finally {
      conn.release()
    }
  })
)

// 列表(默认不返回全文,过滤逻辑删除)
app.get(
  "/api/knowledge",
  asyncRoute(async (_req, res) => {
    const [rows] = await pool.query(
      `SELECT id, original_name, file_ext, size_bytes, char_count, chunk_count,
              is_active, is_deleted, note, created_at, updated_at
       FROM knowledge_files
       WHERE is_deleted = 0
       ORDER BY id DESC`
    )
    res.json({ items: rows })
  })
)

// 拿"当前启用文件"的合并文本(旧版兼容;新前端建议改用 /for-optimize)
// ⚠️ 必须在 /knowledge/:id 之前声明,否则会被 :id 路由捕获
app.get(
  "/api/knowledge/active",
  asyncRoute(async (_req, res) => {
    const [rows] = await pool.query(
      `SELECT id, original_name, extracted_text FROM knowledge_files
       WHERE is_active = 1 AND is_deleted = 0 ORDER BY id ASC`
    )
    const parts = rows.map(
      (r) => `## 文件 ${r.id}: ${r.original_name}\n\n${r.extracted_text}`.trim()
    )
    res.json({
      count: rows.length,
      files: rows.map((r) => ({ id: r.id, name: r.original_name })),
      combined: parts.join("\n\n---\n\n"),
    })
  })
)

// 按 fileIds 拿定向注入的 guidance 文本(优化时使用)
// body: { fileIds: number[] }
app.post(
  "/api/knowledge/for-optimize",
  asyncRoute(async (req, res) => {
    const ids = Array.isArray(req.body?.fileIds) ? req.body.fileIds.map(Number).filter((n) => Number.isFinite(n)) : []
    if (ids.length === 0) return res.json({ count: 0, files: [], combined: "" })
    const placeholders = ids.map(() => "?").join(",")
    const [rows] = await pool.query(
      `SELECT id, original_name, extracted_text FROM knowledge_files
       WHERE id IN (${placeholders}) AND is_deleted = 0
       ORDER BY FIELD(id, ${placeholders})`,
      [...ids, ...ids]
    )
    const parts = rows.map(
      (r) => `## 文件 ${r.id}: ${r.original_name}\n\n${r.extracted_text}`.trim()
    )
    res.json({
      count: rows.length,
      files: rows.map((r) => ({ id: r.id, name: r.original_name })),
      combined: parts.join("\n\n---\n\n"),
    })
  })
)

// 单文件详情(带全文,不含分块)
app.get(
  "/api/knowledge/:id",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
    const [rows] = await pool.query(
      `SELECT * FROM knowledge_files WHERE id = ? AND is_deleted = 0`,
      [id]
    )
    if (rows.length === 0) return res.status(404).json({ error: "not found" })
    const r = rows[0]
    delete r.storage_path
    res.json({ file: r })
  })
)

// 单文件的分块列表
app.get(
  "/api/knowledge/:id/chunks",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
    // 也校验一下文件本身没被逻辑删
    const [fileRows] = await pool.query(
      `SELECT id, original_name, is_deleted FROM knowledge_files WHERE id = ?`,
      [id]
    )
    if (fileRows.length === 0) return res.status(404).json({ error: "file not found" })
    if (fileRows[0].is_deleted === 1)
      return res.status(410).json({ error: "file has been logically deleted" })

    const [rows] = await pool.query(
      `SELECT id, seq, heading, content, char_count, tags, created_at
       FROM knowledge_chunks WHERE file_id = ? ORDER BY seq ASC`,
      [id]
    )
    res.json({ file: { id, original_name: fileRows[0].original_name }, chunks: rows })
  })
)

// 更新 is_active / note
app.patch(
  "/api/knowledge/:id",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
    const b = req.body || {}
    const fields = []
    const values = []
    if (b.isActive !== undefined) {
      fields.push("is_active = ?")
      values.push(b.isActive ? 1 : 0)
    }
    if (b.note !== undefined) {
      fields.push("note = ?")
      values.push(String(b.note).slice(0, 512))
    }
    if (fields.length === 0) return res.json({ ok: true, unchanged: true })
    values.push(id)
    await pool.query(
      `UPDATE knowledge_files SET ${fields.join(", ")} WHERE id = ? AND is_deleted = 0`,
      values
    )
    res.json({ ok: true })
  })
)

// 删除:
//   默认 = 逻辑删除(只置 is_deleted=1,保留行 + 磁盘文件 + 分块)
//   ?hard=1 = 强制删除(物理 DELETE + 删磁盘文件;chunks 通过 FK 级联)
app.delete(
  "/api/knowledge/:id",
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
    const hard = req.query.hard === "1"

    if (!hard) {
      const [r] = await pool.query(
        `UPDATE knowledge_files SET is_deleted = 1, deleted_at = CURRENT_TIMESTAMP, is_active = 0
         WHERE id = ? AND is_deleted = 0`,
        [id]
      )
      if (r.affectedRows === 0) return res.status(404).json({ error: "not found or already deleted" })
      return res.json({ ok: true, mode: "soft" })
    }

    // 硬删:先拿 storage_path,再 DELETE,最后清磁盘
    const [rows] = await pool.query(`SELECT storage_path FROM knowledge_files WHERE id = ?`, [id])
    if (rows.length === 0) return res.status(404).json({ error: "not found" })
    await pool.query(`DELETE FROM knowledge_files WHERE id = ?`, [id])
    const p = rows[0].storage_path
    try {
      if (p && fs.existsSync(p)) fs.unlinkSync(p)
    } catch (e) {
      console.warn("[knowledge] 删磁盘文件失败:", e.message)
    }
    res.json({ ok: true, mode: "hard" })
  })
)

// --- 生产:托管前端构建产物(SPA) ---
// Docker/K8s 单容器部署时,rspack build 的产物挂到 server/public,由 Express 直接托管:
//   - 静态资源按文件返回
//   - 其余路径(非 /api)回退 index.html,交给前端 BrowserRouter 处理
// 本地开发不受影响:dev 用 rspack serve + /api 代理,不会走到这里(public 不存在)。
const PUBLIC_DIR = process.env.GEO_PUBLIC_DIR || path.join(__dirname, "public")
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR))
  // SPA fallback:非 /api 的 GET 一律回 index.html
  app.get(/^\/(?!api\/).*/, (req, res, next) => {
    if (req.method !== "GET") return next()
    res.sendFile(path.join(PUBLIC_DIR, "index.html"))
  })
  console.log(`[static] 托管前端产物: ${PUBLIC_DIR}`)
}

// --- 错误兜底 ---
app.use((err, _req, res, _next) => {
  console.error("[server-error]", err)
  res.status(500).json({ error: err.message || "internal server error" })
})

async function main() {
  await ensureDatabaseAndSchema()
  await ensureColumns()
  app.listen(PORT, () => {
    console.log(`[geo-toolkit-server] listening on http://127.0.0.1:${PORT}`)
    console.log(`[db] ${dbConfig.user}@${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`)
  })
}

main().catch((err) => {
  console.error("[fatal]", err)
  process.exit(1)
})
