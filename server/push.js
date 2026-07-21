// AI GEO Monitor 推送接口(PUSH_API.md v1)
// Endpoints:
//   GET  /api/v1/geo/ping                                健康检查
//   POST /api/v1/geo/batches                             主上报(幂等,body ≤ 8MB)
//   POST /api/v1/geo/batches/:batch_id/chunks            分片(MVP 未实现 → 501)
//   GET  /api/v1/geo/batches                             列表(便于查看已收到的数据)
//   GET  /api/v1/geo/batches/:batch_id                   详情(带 funnel + keyword_metrics + results)
//   GET  /api/v1/geo/dashboard?from=&to=                 聚合看板(支持时间过滤)
//   GET  /api/v1/geo/timeseries?field=funnel|keyword     时间序列(按 batch_time 升序)
//   GET  /api/v1/geo/compare?fromA=&toA=&fromB=&toB=     两个时间段并排对比
//
// 错误 code 严格按文档:
//   INVALID_JSON / MISSING_FIELD / UNAUTHORIZED / INVALID_SIGNATURE
//   PAYLOAD_TOO_LARGE / RATE_LIMITED / SERVER_ERROR

const crypto = require("crypto")
const CONFIG = require("./push-config")

function asyncRoute(fn) {
  return (req, res, next) => fn(req, res, next).catch(next)
}

function errBody(code, message) {
  return { ok: false, error: { code, message } }
}

// --- 鉴权 ---
function verifyHmac(req, body) {
  const ts = req.get("X-Timestamp")
  const sig = req.get("X-Signature")
  if (!ts || !sig) return { ok: false, reason: "缺少 X-Timestamp 或 X-Signature" }
  const tsNum = Number(ts)
  if (!Number.isFinite(tsNum)) return { ok: false, reason: "X-Timestamp 非法" }
  const drift = Math.abs(Math.floor(Date.now() / 1000) - tsNum)
  if (drift > CONFIG.hmacToleranceSec) return { ok: false, reason: `X-Timestamp 偏移过大(${drift}s)` }
  // signBase = ts + "\n" + method + "\n" + path + "\n" + sha256Hex(body)
  const bodyHash = crypto.createHash("sha256").update(body).digest("hex")
  const signBase = `${ts}\n${req.method}\n${req.path}\n${bodyHash}`
  const expected = "sha256=" + crypto.createHmac("sha256", CONFIG.hmacSecret).update(signBase).digest("hex")
  try {
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    if (a.length !== b.length) return { ok: false, reason: "签名不匹配" }
    if (!crypto.timingSafeEqual(a, b)) return { ok: false, reason: "签名不匹配" }
    return { ok: true }
  } catch {
    return { ok: false, reason: "签名格式不合法" }
  }
}

function authenticate(req, rawBody) {
  const mode = CONFIG.mode
  if (mode === "none") return { ok: true }

  if (mode === "bearer") {
    const h = req.get("Authorization") || ""
    const token = h.startsWith("Bearer ") ? h.slice(7).trim() : ""
    if (!token || token !== CONFIG.bearerToken) {
      return { ok: false, code: "UNAUTHORIZED", message: "Bearer token 无效" }
    }
    return { ok: true }
  }

  if (mode === "api-key") {
    const key = req.get("X-API-Key") || ""
    if (!key || key !== CONFIG.apiKey) {
      return { ok: false, code: "UNAUTHORIZED", message: "X-API-Key 无效" }
    }
    return { ok: true }
  }

  if (mode === "hmac") {
    if (!CONFIG.hmacSecret) {
      return { ok: false, code: "UNAUTHORIZED", message: "服务未配置 HMAC secret" }
    }
    const r = verifyHmac(req, rawBody)
    if (!r.ok) return { ok: false, code: "INVALID_SIGNATURE", message: r.reason }
    return { ok: true }
  }

  return { ok: false, code: "UNAUTHORIZED", message: `未知鉴权模式 ${mode}` }
}

// --- 工具:安全类型转换 ---
function toEnum(val, allowed, fallback) {
  return allowed.includes(val) ? val : fallback
}
function safeJsonStringify(v) {
  try {
    return JSON.stringify(v)
  } catch {
    return null
  }
}
function toDate(v) {
  if (!v) return null
  const d = new Date(v)
  if (isNaN(d.getTime())) return null
  // MySQL DATETIME 无时区,存 UTC ISO 转 "YYYY-MM-DD HH:MM:SS"(mysql2 会做转换,直接给 Date 也可)
  return d
}

// 解析 query.from / query.to,返回 Date | null(mysql2 会自动格式化)
function parseRange(from, to) {
  const parse = (s) => {
    if (!s) return null
    const d = new Date(String(s))
    return isNaN(d.getTime()) ? null : d
  }
  return { fromDate: parse(from), toDate: parse(to) }
}

// 直接查 geo_batches 时的 WHERE 片段
function buildBatchCond(fromDate, toDate) {
  const parts = []
  const params = []
  if (fromDate) {
    parts.push("batch_time >= ?")
    params.push(fromDate)
  }
  if (toDate) {
    parts.push("batch_time < ?")
    params.push(toDate)
  }
  return {
    sql: parts.length ? "WHERE " + parts.join(" AND ") : "",
    params,
  }
}

// 关联表(funnel / keyword_metrics / results / result_keyword_analysis)
// 通过 batch_id IN (子查询) 过滤
function buildJoinCond(fromDate, toDate) {
  if (!fromDate && !toDate) return { sql: "", params: [] }
  const parts = []
  const params = []
  if (fromDate) {
    parts.push("batch_time >= ?")
    params.push(fromDate)
  }
  if (toDate) {
    parts.push("batch_time < ?")
    params.push(toDate)
  }
  const inner = `SELECT batch_id FROM geo_batches WHERE ${parts.join(" AND ")}`
  return { sql: ` AND batch_id IN (${inner})`, params }
}
function toNum(v) {
  if (v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
function toIntOr(v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : fallback
}
function toBool01(v) {
  if (v === true || v === 1 || v === "1" || v === "true") return 1
  if (v === false || v === 0 || v === "0" || v === "false") return 0
  return null
}
function pickString(v, max = 255) {
  return String(v == null ? "" : v).slice(0, max)
}

// --- 主上报处理 ---
async function insertBatch(pool, req, body, rawBody) {
  if (!body || typeof body !== "object") {
    return { status: 400, body: errBody("INVALID_JSON", "body 不是合法 JSON 对象") }
  }
  const batchId = String(body.batch_id || "").trim()
  if (!batchId) return { status: 400, body: errBody("MISSING_FIELD", "batch_id 必填") }
  // 头部里也应带 X-Batch-Id;文档要求两者一致
  const headerBatch = (req.get("X-Batch-Id") || "").trim()
  if (headerBatch && headerBatch !== batchId) {
    return { status: 400, body: errBody("MISSING_FIELD", "X-Batch-Id 与 body.batch_id 不一致") }
  }
  if (!body.batch_time) return { status: 400, body: errBody("MISSING_FIELD", "batch_time 必填") }

  const client = body.client || {}
  const workspace = body.workspace || {}
  const summary = body.summary || {}
  const metrics = body.metrics || {}
  const rawResults = Array.isArray(body.raw_results) ? body.raw_results : []

  // 幂等:先看 batch_id 是否已存在,存在直接返回 duplicated
  const [dup] = await pool.query(`SELECT id FROM geo_batches WHERE batch_id = ?`, [batchId])
  if (dup.length > 0) {
    return {
      status: 200,
      body: {
        ok: true,
        batch_id: batchId,
        accepted_at: new Date().toISOString(),
        duplicated: true,
      },
    }
  }

  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()

    // 主表
    await conn.query(
      `INSERT INTO geo_batches
        (batch_id, batch_time, finished_at, trigger_kind, schedule_key,
         tenant_id, workspace_name, extension_version, user_agent, tz, tz_offset,
         total_platforms, total_stages, total_questions, total_results,
         success_count, error_count, duration_sec,
         config_snapshot, summary_json, metrics_json,
         client_ip, trace_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        batchId.slice(0, 128),
        toDate(body.batch_time),
        toDate(body.finished_at),
        toEnum(body.trigger, ["manual", "schedule", "api"], "other"),
        pickString(body.schedule_key, 128),
        pickString(workspace.tenant_id, 64) || "default",
        pickString(workspace.workspace_name, 255),
        pickString(client.extension_version, 32),
        pickString(client.user_agent, 255),
        pickString(client.tz, 64),
        toIntOr(client.tz_offset, 0),
        toIntOr(summary.total_platforms, 0),
        toIntOr(summary.total_stages, 0),
        toIntOr(summary.total_questions, 0),
        toIntOr(summary.total_results, 0),
        toIntOr(summary.success_count, 0),
        toIntOr(summary.error_count, 0),
        toIntOr(summary.duration_sec, 0),
        safeJsonStringify(body.config_snapshot),
        safeJsonStringify(summary),
        safeJsonStringify(metrics),
        (req.ip || req.connection?.remoteAddress || "").slice(0, 64),
        pickString(req.get("X-Trace-Id"), 128),
      ]
    )

    // 漏斗
    const funnel = Array.isArray(summary.funnel) ? summary.funnel : []
    if (funnel.length > 0) {
      const rows = funnel
        .filter((f) => f && f.stage_id)
        .map((f) => [
          batchId,
          pickString(f.stage_id, 64),
          pickString(f.stage_name, 128),
          pickString(f.focus, 32),
          pickString(f.label, 128),
          toNum(f.value),
        ])
      if (rows.length > 0) {
        await conn.query(
          `INSERT INTO geo_batch_funnel (batch_id, stage_id, stage_name, focus, label, value) VALUES ?`,
          [rows]
        )
      }
    }

    // 关键词聚合:metrics.by_stage[stage].keyword_metrics[keyword]
    const byStage = (metrics && metrics.by_stage) || {}
    const kmRows = []
    for (const stageId of Object.keys(byStage)) {
      const stage = byStage[stageId] || {}
      const km = stage.keyword_metrics || {}
      for (const keyword of Object.keys(km)) {
        const m = km[keyword] || {}
        kmRows.push([
          batchId,
          pickString(stageId, 64),
          pickString(keyword, 255),
          toEnum(m.type, ["brand", "competitor"], "other"),
          toIntOr(m.total_questions, 0),
          toIntOr(m.exposure_count, 0),
          toNum(m.exposure_rate),
          m.recommend_count == null ? null : toIntOr(m.recommend_count, 0),
          toNum(m.recommend_rate),
          toNum(m.avg_rank),
          toNum(m.positive_rate),
          toNum(m.guidance_rate),
          toNum(m.first_mentioned_rate),
          safeJsonStringify(m),
        ])
      }
    }
    if (kmRows.length > 0) {
      await conn.query(
        `INSERT INTO geo_batch_keyword_metrics
          (batch_id, stage_id, keyword, keyword_type, total_questions, exposure_count,
           exposure_rate, recommend_count, recommend_rate, avg_rank, positive_rate,
           guidance_rate, first_mentioned_rate, extra_json) VALUES ?`,
        [kmRows]
      )
    }

    // 逐条结果 + 关键词分析
    const resultRows = []
    const kaRows = []
    for (const r of rawResults) {
      if (!r || !r.result_id) continue
      resultRows.push([
        batchId,
        pickString(r.result_id, 128),
        pickString(r.stage_id, 64),
        pickString(r.stage_name, 128),
        pickString(r.analysis_focus, 32),
        pickString(r.platform_key, 64),
        pickString(r.platform_name, 128),
        String(r.question || ""),
        r.search_query == null ? null : String(r.search_query),
        r.answer == null ? null : String(r.answer),
        r.answer_length == null ? null : toIntOr(r.answer_length, 0),
        safeJsonStringify(r.search_results),
        safeJsonStringify(r.stage_metrics),
        safeJsonStringify(r.citations),
        toDate(r.timestamp),
        r.error ? String(r.error) : null,
      ])
      const ka = Array.isArray(r.keywords_analysis) ? r.keywords_analysis : []
      for (const k of ka) {
        if (!k || !k.keyword) continue
        kaRows.push([
          batchId,
          pickString(r.result_id, 128),
          pickString(k.keyword, 255),
          toEnum(k.type, ["brand", "competitor"], "other"),
          k.mentioned ? 1 : 0,
          toIntOr(k.mention_count, 0),
          pickString(k.mention_position, 32),
          k.is_first_mentioned ? 1 : 0,
          pickString(k.mention_context, 64),
          toBool01(k.is_recommended),
          k.recommendation_strength == null ? null : pickString(k.recommendation_strength, 32),
          k.scenario_relevance == null ? null : pickString(k.scenario_relevance, 32),
          k.sentiment == null ? null : pickString(k.sentiment, 32),
          k.factual_accuracy == null ? null : pickString(k.factual_accuracy, 32),
          k.tone == null ? null : pickString(k.tone, 32),
          k.recommendation_rank == null ? null : toIntOr(k.recommendation_rank, 0),
          k.comparison_fairness == null ? null : pickString(k.comparison_fairness, 32),
          toBool01(k.action_guidance),
          k.information_accuracy == null ? null : pickString(k.information_accuracy, 32),
          k.next_step_clarity == null ? null : pickString(k.next_step_clarity, 32),
          k.context == null ? null : String(k.context),
          safeJsonStringify({
            trust_signals: k.trust_signals || null,
            risk_signals: k.risk_signals || null,
            advantages_mentioned: k.advantages_mentioned || null,
            disadvantages_mentioned: k.disadvantages_mentioned || null,
            channels_mentioned: k.channels_mentioned || null,
          }),
        ])
      }
    }

    if (resultRows.length > 0) {
      // 分批插入避免超大 SQL(每 500 行一批)
      const CHUNK = 500
      for (let i = 0; i < resultRows.length; i += CHUNK) {
        await conn.query(
          `INSERT INTO geo_results
            (batch_id, result_id, stage_id, stage_name, analysis_focus,
             platform_key, platform_name, question, search_query, answer,
             answer_length, search_results_json, stage_metrics_json, citations_json,
             timestamp, error_message) VALUES ?`,
          [resultRows.slice(i, i + CHUNK)]
        )
      }
    }
    if (kaRows.length > 0) {
      const CHUNK = 500
      for (let i = 0; i < kaRows.length; i += CHUNK) {
        await conn.query(
          `INSERT INTO geo_result_keyword_analysis
            (batch_id, result_id, keyword, keyword_type, mentioned, mention_count,
             mention_position, is_first_mentioned, mention_context,
             is_recommended, recommendation_strength, scenario_relevance, sentiment,
             factual_accuracy, tone, recommendation_rank, comparison_fairness,
             action_guidance, information_accuracy, next_step_clarity,
             context, extra_json) VALUES ?`,
          [kaRows.slice(i, i + CHUNK)]
        )
      }
    }

    await conn.commit()

    return {
      status: 200,
      body: {
        ok: true,
        batch_id: batchId,
        accepted_at: new Date().toISOString(),
        duplicated: false,
      },
    }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

// --- 路由注册 ---
function registerPushRoutes(app, pool) {
  // 复用全局 express.json,rawBody 已由 index.js 的 verify 回调塞入 req.rawBody

  // 健康检查(无鉴权)
  app.get(
    "/api/v1/geo/ping",
    asyncRoute(async (_req, res) => {
      res.json({ ok: true, server_time: new Date().toISOString() })
    })
  )

  // 分片(MVP 未实现)
  app.post("/api/v1/geo/batches/:batch_id/chunks", (_req, res) => {
    res.status(501).json(errBody("PAYLOAD_TOO_LARGE", "分片上报接口尚未实现,请一次性提交或拆小 batch"))
  })

  // 主上报
  app.post(
    "/api/v1/geo/batches",
    asyncRoute(async (req, res, next) => {
      // body 上限:超出走分片接口(§2.3);MVP 阶段仅返回 413
      const rawBody = req.rawBody || Buffer.from("")
      if (rawBody.length > CONFIG.maxBodyBytes) {
        return res
          .status(413)
          .json(errBody("PAYLOAD_TOO_LARGE", `请求体 ${rawBody.length} 字节超出 ${CONFIG.maxBodyBytes},请拆片上报`))
      }
      // 客户端头校验
      if (CONFIG.requireClientHeaders) {
        if (!req.get("X-Client")) return res.status(400).json(errBody("MISSING_FIELD", "X-Client 头必填"))
        if (!req.get("X-Client-Version"))
          return res.status(400).json(errBody("MISSING_FIELD", "X-Client-Version 头必填"))
        if (!req.get("X-Batch-Id"))
          return res.status(400).json(errBody("MISSING_FIELD", "X-Batch-Id 头必填"))
      }

      // 鉴权(HMAC 需要 rawBody)
      const auth = authenticate(req, rawBody)
      if (!auth.ok) return res.status(401).json(errBody(auth.code, auth.message))

      try {
        const r = await insertBatch(pool, req, req.body, rawBody)
        res.status(r.status).json(r.body)
      } catch (err) {
        next(err)
      }
    })
  )

  // 列表
  app.get(
    "/api/v1/geo/batches",
    asyncRoute(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1)
      const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 20))
      const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM geo_batches`)
      const total = Number(countRows[0]?.total || 0)
      const [rows] = await pool.query(
        `SELECT batch_id, batch_time, finished_at, trigger_kind, schedule_key,
                tenant_id, workspace_name, extension_version,
                total_platforms, total_stages, total_questions, total_results,
                success_count, error_count, duration_sec, received_at
         FROM geo_batches ORDER BY id DESC LIMIT ? OFFSET ?`,
        [pageSize, (page - 1) * pageSize]
      )
      res.json({ items: rows, page, pageSize, total })
    })
  )

  // Dashboard 聚合:全局概览 + 漏斗均值 + 关键词榜单 + 平台分布 + 近 10 批次
  // ⚠️ 必须在 /batches/:batch_id 之前,否则会被误当成 batch_id="dashboard"
  //
  // 支持时间过滤:query.from / query.to(ISO 8601 或 "YYYY-MM-DD HH:MM:SS")
  // 时间维度按 batch_time(即业务上"批次开始时间"),不是 received_at
  app.get(
    "/api/v1/geo/dashboard",
    asyncRoute(async (req, res) => {
      const { fromDate, toDate } = parseRange(req.query.from, req.query.to)
      const batchCond = buildBatchCond(fromDate, toDate) // WHERE 片段 + params(用于 geo_batches 直接查)
      const joinCond = buildJoinCond(fromDate, toDate)   // 子查询 batch_id IN (...) 片段(用于关联表)

      // 1. 总览
      const [overviewRows] = await pool.query(
        `SELECT
           COUNT(*) AS total_batches,
           COALESCE(SUM(total_results), 0) AS total_results,
           COALESCE(SUM(success_count), 0) AS success_count,
           COALESCE(SUM(error_count), 0) AS error_count,
           MIN(batch_time) AS earliest,
           MAX(batch_time) AS latest,
           COUNT(DISTINCT tenant_id) AS tenants,
           COUNT(DISTINCT workspace_name) AS workspaces
         FROM geo_batches ${batchCond.sql}`,
        batchCond.params
      )
      const overview = overviewRows[0] || {}

      // 2. 漏斗
      const [funnelAvg] = await pool.query(
        `SELECT stage_id,
                ANY_VALUE(stage_name) AS stage_name,
                ANY_VALUE(focus) AS focus,
                ANY_VALUE(label) AS label,
                AVG(value) AS avg_value,
                MIN(value) AS min_value,
                MAX(value) AS max_value,
                COUNT(*) AS batch_count
         FROM geo_batch_funnel
         WHERE value IS NOT NULL ${joinCond.sql}
         GROUP BY stage_id
         ORDER BY MIN(id)`,
        joinCond.params
      )

      // 3. 品牌关键词榜
      const [brandTop] = await pool.query(
        `SELECT keyword,
                AVG(exposure_rate) AS avg_exposure,
                AVG(recommend_rate) AS avg_recommend,
                AVG(positive_rate) AS avg_positive,
                AVG(avg_rank) AS avg_rank,
                SUM(exposure_count) AS total_exposure,
                COUNT(DISTINCT batch_id) AS batches
         FROM geo_batch_keyword_metrics
         WHERE keyword_type = 'brand' ${joinCond.sql}
         GROUP BY keyword
         ORDER BY avg_exposure DESC
         LIMIT 20`,
        joinCond.params
      )

      // 4. 竞品关键词榜
      const [competitorTop] = await pool.query(
        `SELECT keyword,
                AVG(exposure_rate) AS avg_exposure,
                AVG(recommend_rate) AS avg_recommend,
                AVG(positive_rate) AS avg_positive,
                AVG(avg_rank) AS avg_rank,
                SUM(exposure_count) AS total_exposure,
                COUNT(DISTINCT batch_id) AS batches
         FROM geo_batch_keyword_metrics
         WHERE keyword_type = 'competitor' ${joinCond.sql}
         GROUP BY keyword
         ORDER BY avg_exposure DESC
         LIMIT 20`,
        joinCond.params
      )

      // 5. 平台分布
      const [platformDist] = await pool.query(
        `SELECT platform_key,
                ANY_VALUE(platform_name) AS platform_name,
                COUNT(*) AS total_results,
                SUM(CASE WHEN error_message IS NULL THEN 1 ELSE 0 END) AS success_count,
                SUM(CASE WHEN error_message IS NOT NULL THEN 1 ELSE 0 END) AS error_count,
                AVG(answer_length) AS avg_answer_length
         FROM geo_results
         WHERE platform_key <> '' ${joinCond.sql}
         GROUP BY platform_key
         ORDER BY total_results DESC`,
        joinCond.params
      )

      // 6. 近 10 批次(在时间窗内)
      const [recentBatches] = await pool.query(
        `SELECT batch_id, batch_time, finished_at, trigger_kind, tenant_id, workspace_name,
                total_platforms, total_stages, total_questions, total_results,
                success_count, error_count, duration_sec, received_at
         FROM geo_batches ${batchCond.sql}
         ORDER BY id DESC
         LIMIT 10`,
        batchCond.params
      )

      // 7. 情感 / 推荐分布
      const [sentimentDist] = await pool.query(
        `SELECT sentiment, COUNT(*) AS cnt
         FROM geo_result_keyword_analysis
         WHERE sentiment IS NOT NULL AND sentiment <> '' ${joinCond.sql}
         GROUP BY sentiment`,
        joinCond.params
      )
      const [recommendDist] = await pool.query(
        `SELECT
           SUM(CASE WHEN is_recommended = 1 THEN 1 ELSE 0 END) AS recommended,
           SUM(CASE WHEN is_recommended = 0 THEN 1 ELSE 0 END) AS not_recommended,
           SUM(CASE WHEN is_recommended IS NULL THEN 1 ELSE 0 END) AS unknown
         FROM geo_result_keyword_analysis
         WHERE 1=1 ${joinCond.sql}`,
        joinCond.params
      )

      res.json({
        range: {
          from: fromDate ? fromDate.toISOString() : null,
          to: toDate ? toDate.toISOString() : null,
        },
        overview,
        funnel_avg: funnelAvg,
        brand_top: brandTop,
        competitor_top: competitorTop,
        platform_dist: platformDist,
        recent_batches: recentBatches,
        sentiment_dist: sentimentDist,
        recommend_dist: recommendDist[0] || {},
      })
    })
  )

  // 时间序列:按批次逐条返回漏斗值 / 关键词曝光,前端画折线
  // query:
  //   field=funnel|keyword     必填,决定返回结构
  //   from / to                时间过滤(可选)
  //   stage_id                 field=funnel 时可选,聚焦某个 stage
  //   keyword                  field=keyword 时可选,聚焦某个关键词
  //   limit                    最多返回批次数,默认 60
  app.get(
    "/api/v1/geo/timeseries",
    asyncRoute(async (req, res) => {
      const field = String(req.query.field || "funnel")
      const { fromDate, toDate } = parseRange(req.query.from, req.query.to)
      const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 60))

      if (field === "funnel") {
        // 每个批次每个 stage 的漏斗值,按时间升序
        const cond = []
        const params = []
        if (fromDate) { cond.push("b.batch_time >= ?"); params.push(fromDate) }
        if (toDate) { cond.push("b.batch_time < ?"); params.push(toDate) }
        if (req.query.stage_id) { cond.push("f.stage_id = ?"); params.push(String(req.query.stage_id)) }
        const whereClause = cond.length ? "WHERE " + cond.join(" AND ") : ""
        // 用子查询挑最近 N 批,再拿这些批次的漏斗
        const [rows] = await pool.query(
          `SELECT b.batch_id, b.batch_time, b.workspace_name,
                  f.stage_id, f.stage_name, f.focus, f.label, f.value
           FROM (
             SELECT batch_id, batch_time, workspace_name
             FROM geo_batches
             ${buildBatchCond(fromDate, toDate).sql}
             ORDER BY batch_time DESC
             LIMIT ?
           ) b
           JOIN geo_batch_funnel f ON f.batch_id = b.batch_id
           ${req.query.stage_id ? "WHERE f.stage_id = ?" : ""}
           ORDER BY b.batch_time ASC, f.id ASC`,
          req.query.stage_id
            ? [...buildBatchCond(fromDate, toDate).params, limit, String(req.query.stage_id)]
            : [...buildBatchCond(fromDate, toDate).params, limit]
        )
        return res.json({ field, points: rows })
      }

      if (field === "keyword") {
        const cond = []
        const params = []
        if (req.query.keyword) { cond.push("k.keyword = ?"); params.push(String(req.query.keyword)) }
        if (req.query.stage_id) { cond.push("k.stage_id = ?"); params.push(String(req.query.stage_id)) }
        const extraWhere = cond.length ? "AND " + cond.join(" AND ") : ""
        const [rows] = await pool.query(
          `SELECT b.batch_id, b.batch_time,
                  k.stage_id, k.keyword, k.keyword_type,
                  k.exposure_rate, k.recommend_rate, k.positive_rate, k.avg_rank
           FROM (
             SELECT batch_id, batch_time
             FROM geo_batches
             ${buildBatchCond(fromDate, toDate).sql}
             ORDER BY batch_time DESC
             LIMIT ?
           ) b
           JOIN geo_batch_keyword_metrics k ON k.batch_id = b.batch_id
           WHERE 1=1 ${extraWhere}
           ORDER BY b.batch_time ASC, k.id ASC`,
          [...buildBatchCond(fromDate, toDate).params, limit, ...params]
        )
        return res.json({ field, points: rows })
      }

      return res.status(400).json(errBody("MISSING_FIELD", `field 必须是 funnel|keyword,收到 ${field}`))
    })
  )

  // 时间段对比:同时拿两个窗口的聚合,前端做并排 + 变化率
  // query: fromA / toA / fromB / toB(都可省略,省则该窗口 = 全部时间)
  app.get(
    "/api/v1/geo/compare",
    asyncRoute(async (req, res) => {
      const A = parseRange(req.query.fromA, req.query.toA)
      const B = parseRange(req.query.fromB, req.query.toB)

      const collect = async (fromDate, toDate) => {
        const bc = buildBatchCond(fromDate, toDate)
        const jc = buildJoinCond(fromDate, toDate)
        const [[overview]] = await pool.query(
          `SELECT
             COUNT(*) AS total_batches,
             COALESCE(SUM(total_results),0) AS total_results,
             COALESCE(SUM(success_count),0) AS success_count,
             COALESCE(SUM(error_count),0) AS error_count
           FROM geo_batches ${bc.sql}`,
          bc.params
        )
        const [funnel] = await pool.query(
          `SELECT stage_id, ANY_VALUE(stage_name) AS stage_name, ANY_VALUE(focus) AS focus,
                  ANY_VALUE(label) AS label, AVG(value) AS avg_value, COUNT(*) AS n
           FROM geo_batch_funnel
           WHERE value IS NOT NULL ${jc.sql}
           GROUP BY stage_id
           ORDER BY MIN(id)`,
          jc.params
        )
        const [brand] = await pool.query(
          `SELECT keyword,
                  AVG(exposure_rate) AS avg_exposure,
                  AVG(recommend_rate) AS avg_recommend,
                  AVG(positive_rate) AS avg_positive,
                  AVG(avg_rank) AS avg_rank,
                  COUNT(DISTINCT batch_id) AS batches
           FROM geo_batch_keyword_metrics
           WHERE keyword_type='brand' ${jc.sql}
           GROUP BY keyword
           ORDER BY avg_exposure DESC
           LIMIT 10`,
          jc.params
        )
        const [competitor] = await pool.query(
          `SELECT keyword,
                  AVG(exposure_rate) AS avg_exposure,
                  AVG(recommend_rate) AS avg_recommend,
                  AVG(positive_rate) AS avg_positive,
                  AVG(avg_rank) AS avg_rank,
                  COUNT(DISTINCT batch_id) AS batches
           FROM geo_batch_keyword_metrics
           WHERE keyword_type='competitor' ${jc.sql}
           GROUP BY keyword
           ORDER BY avg_exposure DESC
           LIMIT 10`,
          jc.params
        )
        return {
          range: {
            from: fromDate ? fromDate.toISOString() : null,
            to: toDate ? toDate.toISOString() : null,
          },
          overview,
          funnel,
          brand_top: brand,
          competitor_top: competitor,
        }
      }

      const [a, b] = await Promise.all([
        collect(A.fromDate, A.toDate),
        collect(B.fromDate, B.toDate),
      ])
      res.json({ a, b })
    })
  )

  // 详情
  app.get(
    "/api/v1/geo/batches/:batch_id",
    asyncRoute(async (req, res) => {
      const batchId = String(req.params.batch_id)
      const [rows] = await pool.query(`SELECT * FROM geo_batches WHERE batch_id = ?`, [batchId])
      if (rows.length === 0) return res.status(404).json(errBody("MISSING_FIELD", "batch not found"))
      const batch = rows[0]
      const [funnel] = await pool.query(
        `SELECT stage_id, stage_name, focus, label, value FROM geo_batch_funnel WHERE batch_id = ? ORDER BY id`,
        [batchId]
      )
      const [keywordMetrics] = await pool.query(
        `SELECT stage_id, keyword, keyword_type, total_questions, exposure_count,
                exposure_rate, recommend_count, recommend_rate, avg_rank,
                positive_rate, guidance_rate, first_mentioned_rate, extra_json
         FROM geo_batch_keyword_metrics WHERE batch_id = ? ORDER BY stage_id, keyword`,
        [batchId]
      )
      const [results] = await pool.query(
        `SELECT result_id, stage_id, stage_name, analysis_focus, platform_key, platform_name,
                question, search_query, LEFT(answer, 2000) AS answer_preview, answer_length,
                timestamp, error_message
         FROM geo_results WHERE batch_id = ? ORDER BY id LIMIT 500`,
        [batchId]
      )
      res.json({ batch, funnel, keyword_metrics: keywordMetrics, results, results_truncated: results.length >= 500 })
    })
  )
}

module.exports = { registerPushRoutes }
