// 审核系统:auth + articles + reviews
// 拆到独立模块,便于将来抽成 skill / 独立部署
// 调用方式: const { registerReviewRoutes } = require("./review"); registerReviewRoutes(app, pool)

const crypto = require("crypto")

// --- 密码哈希 ---
function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex")
  const hash = crypto.scryptSync(plain, salt, 64).toString("hex")
  return `${salt}:${hash}`
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.includes(":")) return false
  const [salt, hash] = stored.split(":")
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex")
  const a = Buffer.from(hash, "hex")
  const b = Buffer.from(derived, "hex")
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

// --- 状态机 ---
// 只在这个 module 里定义,业务规则不散落到各处
const STATUS = {
  PENDING: "pending",
  MEDICAL_APPROVED: "medical_approved",
  MEDICAL_REJECTED: "medical_rejected",
  LEGAL_APPROVED: "legal_approved",
  LEGAL_REJECTED: "legal_rejected",
}

// 计算给定角色能看到的 status 列表
function statusesVisibleTo(role) {
  switch (role) {
    case "medical":
      // 一审:看待审 + 自己审过的(便于查历史)
      return [STATUS.PENDING, STATUS.MEDICAL_APPROVED, STATUS.MEDICAL_REJECTED, STATUS.LEGAL_APPROVED, STATUS.LEGAL_REJECTED]
    case "legal":
      // 二审:看等待二审 + 自己审过的
      return [STATUS.MEDICAL_APPROVED, STATUS.LEGAL_APPROVED, STATUS.LEGAL_REJECTED]
    case "pr":
      // 只读:只看已过任一审(需求原文:PR 登录只可以看完成一审 二审的文章)
      return [STATUS.MEDICAL_APPROVED, STATUS.LEGAL_APPROVED]
    case "admin":
      return Object.values(STATUS)
    default:
      return []
  }
}

// 计算给定角色针对某文章能做的动作
function actionsFor(role, currentStatus) {
  if (role === "medical" && currentStatus === STATUS.PENDING) return ["approve", "reject"]
  if (role === "legal" && currentStatus === STATUS.MEDICAL_APPROVED) return ["approve", "reject"]
  return []
}

function nextStatus(role, action) {
  if (role === "medical") return action === "approve" ? STATUS.MEDICAL_APPROVED : STATUS.MEDICAL_REJECTED
  if (role === "legal") return action === "approve" ? STATUS.LEGAL_APPROVED : STATUS.LEGAL_REJECTED
  throw new Error(`invalid role for review: ${role}`)
}

function stageFor(role) {
  if (role === "medical") return "medical"
  if (role === "legal") return "legal"
  throw new Error(`role ${role} 不能执行审核`)
}

function asyncRoute(fn) {
  return (req, res, next) => fn(req, res, next).catch(next)
}

// --- 认证中间件 ---
function makeAuthMiddleware(pool) {
  return async (req, res, next) => {
    try {
      const auth = req.get("Authorization") || ""
      const token = auth.startsWith("Bearer ") ? auth.slice(7) : ""
      if (!token) return res.status(401).json({ error: "未登录" })
      const [rows] = await pool.query(
        `SELECT s.token, s.expires_at, u.id, u.username, u.display_name, u.role, u.is_active
         FROM user_sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at > NOW() AND u.is_active = 1`,
        [token]
      )
      if (rows.length === 0) return res.status(401).json({ error: "会话已失效,请重新登录" })
      req.currentUser = {
        id: rows[0].id,
        username: rows[0].username,
        displayName: rows[0].display_name,
        role: rows[0].role,
      }
      next()
    } catch (err) {
      next(err)
    }
  }
}

// role 白名单
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.currentUser) return res.status(401).json({ error: "未登录" })
    if (!roles.includes(req.currentUser.role)) {
      return res.status(403).json({ error: `需要角色: ${roles.join("/")}` })
    }
    next()
  }
}

function safeParseBlocks(str) {
  try {
    const v = JSON.parse(str)
    if (Array.isArray(v)) return v
    return []
  } catch {
    return []
  }
}

function serializeArticle(row) {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    contentBlocks: safeParseBlocks(row.content_blocks),
    currentRevisionId: row.current_revision_id,
    revisionCount: row.revision_count,
    keywords: row.keywords,
    style: row.style,
    angle: row.angle,
    sourceFileIds: row.source_file_ids
      ? row.source_file_ids.split(",").map((s) => Number(s)).filter(Number.isFinite)
      : [],
    status: row.status,
    isValid: row.is_valid === 1,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // kb 状态(SQL 里 LEFT JOIN 时会填入这些字段)
    kbId: row.kb_id || null,
    kbEnabled: row.kb_id != null && row.kb_is_deleted === 0,
  }
}

function serializeRevision(row) {
  return {
    id: row.id,
    revisionNo: row.revision_no,
    title: row.title,
    summary: row.summary,
    contentBlocks: safeParseBlocks(row.content_blocks),
    reason: row.reason,
    reasonComment: row.reason_comment,
    createdBy: row.created_by,
    createdByUserId: row.created_by_user_id,
    createdByName: row.reviewer_name || null,
    createdAt: row.created_at,
  }
}

function registerReviewRoutes(app, pool) {
  const auth = makeAuthMiddleware(pool)

  // --- 认证 ---
  app.post(
    "/api/auth/login",
    asyncRoute(async (req, res) => {
      const { username, password } = req.body || {}
      if (!username || !password) return res.status(400).json({ error: "用户名和密码必填" })
      const [rows] = await pool.query(
        `SELECT id, username, display_name, role, password_hash, is_active FROM users WHERE username = ?`,
        [username]
      )
      if (rows.length === 0 || rows[0].is_active !== 1)
        return res.status(401).json({ error: "用户名或密码错误" })
      if (!verifyPassword(password, rows[0].password_hash))
        return res.status(401).json({ error: "用户名或密码错误" })
      const token = crypto.randomBytes(32).toString("hex")
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000) // 7 天
      await pool.query(
        `INSERT INTO user_sessions (token, user_id, expires_at) VALUES (?, ?, ?)`,
        [token, rows[0].id, expiresAt]
      )
      res.json({
        token,
        expiresAt,
        user: {
          id: rows[0].id,
          username: rows[0].username,
          displayName: rows[0].display_name,
          role: rows[0].role,
        },
      })
    })
  )

  app.post(
    "/api/auth/logout",
    auth,
    asyncRoute(async (req, res) => {
      const auth = req.get("Authorization") || ""
      const token = auth.startsWith("Bearer ") ? auth.slice(7) : ""
      if (token) await pool.query(`DELETE FROM user_sessions WHERE token = ?`, [token])
      res.json({ ok: true })
    })
  )

  app.get(
    "/api/auth/me",
    auth,
    asyncRoute(async (req, res) => {
      res.json({ user: req.currentUser })
    })
  )

  // --- 文章 CRUD ---
  // 列表:按角色过滤 status,支持分页(page 从 1 开始;pageSize 默认 10,上限 100)
  //   返回:{ items, page, pageSize, total }
  //   排序:id DESC(自然是入库时间倒序)
  app.get(
    "/api/articles",
    auth,
    asyncRoute(async (req, res) => {
      const role = req.currentUser.role
      const visibleStatuses = statusesVisibleTo(role)
      const page = Math.max(1, Number(req.query.page) || 1)
      const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 10))

      if (visibleStatuses.length === 0) {
        return res.json({ items: [], page, pageSize, total: 0 })
      }

      const filter = req.query.status
      let statuses = visibleStatuses
      if (filter) {
        const wanted = String(filter).split(",")
        statuses = visibleStatuses.filter((s) => wanted.includes(s))
        if (statuses.length === 0) {
          return res.json({ items: [], page, pageSize, total: 0 })
        }
      }

      const placeholders = statuses.map(() => "?").join(",")
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM articles WHERE status IN (${placeholders})`,
        statuses
      )
      const total = Number(countRows[0]?.total || 0)
      const offset = (page - 1) * pageSize

      const [rows] = await pool.query(
        `SELECT a.*, kb.id AS kb_id, kb.is_deleted AS kb_is_deleted
         FROM articles a
         LEFT JOIN article_kb kb ON kb.source_article_id = a.id
         WHERE a.status IN (${placeholders})
         ORDER BY a.id DESC LIMIT ? OFFSET ?`,
        [...statuses, pageSize, offset]
      )
      res.json({ items: rows.map(serializeArticle), page, pageSize, total })
    })
  )

  // 单文章详情 + 审核历史
  app.get(
    "/api/articles/:id",
    auth,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const [rows] = await pool.query(
        `SELECT a.*, kb.id AS kb_id, kb.is_deleted AS kb_is_deleted
         FROM articles a
         LEFT JOIN article_kb kb ON kb.source_article_id = a.id
         WHERE a.id = ?`,
        [id]
      )
      if (rows.length === 0) return res.status(404).json({ error: "not found" })
      const article = serializeArticle(rows[0])
      const visible = statusesVisibleTo(req.currentUser.role)
      if (!visible.includes(article.status))
        return res.status(403).json({ error: "无权查看该文章" })

      const [reviewRows] = await pool.query(
        `SELECT r.id, r.reviewer_role, r.stage, r.action, r.comment,
                r.from_status, r.to_status, r.triggered_revision_id, r.created_at,
                u.username AS reviewer_username, u.display_name AS reviewer_name
         FROM article_reviews r JOIN users u ON u.id = r.reviewer_id
         WHERE r.article_id = ? ORDER BY r.id ASC`,
        [id]
      )
      // 版本列表(不含大 content_blocks)
      const [revRows] = await pool.query(
        `SELECT rv.id, rv.revision_no, rv.reason, rv.reason_comment,
                rv.created_by, rv.created_by_user_id, rv.created_at,
                u.display_name AS reviewer_name
         FROM article_revisions rv
         LEFT JOIN users u ON u.id = rv.created_by_user_id
         WHERE rv.article_id = ? ORDER BY rv.revision_no ASC`,
        [id]
      )
      res.json({
        article,
        actions: actionsFor(req.currentUser.role, article.status),
        reviews: reviewRows,
        revisions: revRows.map((r) => ({
          id: r.id,
          revisionNo: r.revision_no,
          reason: r.reason,
          reasonComment: r.reason_comment,
          createdBy: r.created_by,
          createdByUserId: r.created_by_user_id,
          createdByName: r.reviewer_name,
          createdAt: r.created_at,
        })),
      })
    })
  )

  // 单个 revision 详情(带完整 blocks,供版本对比)
  app.get(
    "/api/articles/:id/revisions/:revId",
    auth,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      const revId = Number(req.params.revId)
      if (!Number.isFinite(id) || !Number.isFinite(revId))
        return res.status(400).json({ error: "invalid id" })
      // 先做主文章可见性校验
      const [arts] = await pool.query(`SELECT status FROM articles WHERE id = ?`, [id])
      if (arts.length === 0) return res.status(404).json({ error: "article not found" })
      const visible = statusesVisibleTo(req.currentUser.role)
      if (!visible.includes(arts[0].status))
        return res.status(403).json({ error: "无权查看该文章" })

      const [rows] = await pool.query(
        `SELECT rv.*, u.display_name AS reviewer_name
         FROM article_revisions rv
         LEFT JOIN users u ON u.id = rv.created_by_user_id
         WHERE rv.id = ? AND rv.article_id = ?`,
        [revId, id]
      )
      if (rows.length === 0) return res.status(404).json({ error: "revision not found" })
      res.json({ revision: serializeRevision(rows[0]) })
    })
  )

  // 时间线:创建 + 每次审核 + 每次改版,按时间合并
  app.get(
    "/api/articles/:id/timeline",
    auth,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const [arts] = await pool.query(`SELECT * FROM articles WHERE id = ?`, [id])
      if (arts.length === 0) return res.status(404).json({ error: "not found" })
      const visible = statusesVisibleTo(req.currentUser.role)
      if (!visible.includes(arts[0].status))
        return res.status(403).json({ error: "无权查看该文章" })

      const [reviewRows] = await pool.query(
        `SELECT r.id, r.reviewer_role, r.stage, r.action, r.comment,
                r.from_status, r.to_status, r.triggered_revision_id, r.created_at,
                u.display_name AS reviewer_name
         FROM article_reviews r JOIN users u ON u.id = r.reviewer_id
         WHERE r.article_id = ? ORDER BY r.id ASC`,
        [id]
      )
      const [revRows] = await pool.query(
        `SELECT rv.id, rv.revision_no, rv.reason, rv.reason_comment,
                rv.created_by, rv.created_at,
                u.display_name AS reviewer_name
         FROM article_revisions rv
         LEFT JOIN users u ON u.id = rv.created_by_user_id
         WHERE rv.article_id = ? ORDER BY rv.revision_no ASC`,
        [id]
      )
      const events = []
      events.push({
        kind: "create",
        at: arts[0].created_at,
        title: "文章入库",
        detail: `by ${arts[0].created_by}`,
        payload: { title: arts[0].title },
      })
      for (const rv of revRows) {
        if (rv.revision_no === 1) continue // 初始版本已被 create 事件表达
        events.push({
          kind: "revision",
          at: rv.created_at,
          title: `新版本 v${rv.revision_no}(${rv.reason})`,
          detail: rv.reviewer_name || rv.created_by || "system",
          payload: {
            revisionId: rv.id,
            revisionNo: rv.revision_no,
            reason: rv.reason,
            reasonComment: rv.reason_comment,
          },
        })
      }
      for (const r of reviewRows) {
        events.push({
          kind: "review",
          at: r.created_at,
          title: `${r.stage === "medical" ? "医学一审" : "法务二审"} · ${r.action}`,
          detail: r.reviewer_name,
          payload: {
            reviewId: r.id,
            stage: r.stage,
            action: r.action,
            comment: r.comment,
            fromStatus: r.from_status,
            toStatus: r.to_status,
            triggeredRevisionId: r.triggered_revision_id,
          },
        })
      }
      events.sort((a, b) => new Date(a.at) - new Date(b.at))
      res.json({ events })
    })
  )

  // 入库:同时插 revision#1
  app.post(
    "/api/articles",
    asyncRoute(async (req, res) => {
      const b = req.body || {}
      const title = String(b.title || "").trim()
      if (!title) return res.status(400).json({ error: "title 必填" })
      const blocks = Array.isArray(b.contentBlocks) ? b.contentBlocks : []
      if (blocks.length === 0) return res.status(400).json({ error: "contentBlocks 不能为空" })

      const conn = await pool.getConnection()
      try {
        await conn.beginTransaction()
        const blocksJson = JSON.stringify(blocks)
        const [result] = await conn.query(
          `INSERT INTO articles
             (title, summary, content_blocks, keywords, style, angle, source_file_ids, status, is_valid, revision_count, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, 1, ?)`,
          [
            title.slice(0, 512),
            String(b.summary || "").slice(0, 1024),
            blocksJson,
            String(b.keywords || "").slice(0, 1024),
            String(b.style || "").slice(0, 64),
            String(b.angle || "").slice(0, 256),
            Array.isArray(b.sourceFileIds) ? b.sourceFileIds.join(",").slice(0, 512) : "",
            String(b.createdBy || "system").slice(0, 64),
          ]
        )
        const id = result.insertId

        const [revResult] = await conn.query(
          `INSERT INTO article_revisions
             (article_id, revision_no, title, summary, content_blocks, reason, reason_comment, created_by)
           VALUES (?, 1, ?, ?, ?, 'initial', '', ?)`,
          [
            id,
            title.slice(0, 512),
            String(b.summary || "").slice(0, 1024),
            blocksJson,
            String(b.createdBy || "system").slice(0, 64),
          ]
        )
        await conn.query(
          `UPDATE articles SET current_revision_id = ? WHERE id = ?`,
          [revResult.insertId, id]
        )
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

  // 审核动作
  app.post(
    "/api/articles/:id/review",
    auth,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const { action, comment } = req.body || {}
      if (!["approve", "reject"].includes(action))
        return res.status(400).json({ error: "action 必须是 approve/reject" })
      if (typeof comment !== "string" || !comment.trim())
        return res.status(400).json({ error: "审核意见必填" })

      const role = req.currentUser.role
      if (!["medical", "legal"].includes(role))
        return res.status(403).json({ error: "PR/admin 无审核权限" })

      const conn = await pool.getConnection()
      try {
        await conn.beginTransaction()
        const [rows] = await conn.query(`SELECT * FROM articles WHERE id = ? FOR UPDATE`, [id])
        if (rows.length === 0) {
          await conn.rollback()
          return res.status(404).json({ error: "not found" })
        }
        const article = rows[0]
        const allowed = actionsFor(role, article.status)
        if (!allowed.includes(action)) {
          await conn.rollback()
          return res.status(409).json({
            error: `状态 ${article.status} 下,${role} 不能执行 ${action}`,
          })
        }
        const toStatus = nextStatus(role, action)
        const isValid = toStatus === STATUS.LEGAL_APPROVED ? 1 : 0
        await conn.query(
          `UPDATE articles SET status = ?, is_valid = ? WHERE id = ?`,
          [toStatus, isValid, id]
        )
        await conn.query(
          `INSERT INTO article_reviews
             (article_id, reviewer_id, reviewer_role, stage, action, comment, from_status, to_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            req.currentUser.id,
            role,
            stageFor(role),
            action,
            comment.trim().slice(0, 4000),
            article.status,
            toStatus,
          ]
        )
        await conn.commit()
        res.json({ ok: true, status: toStatus, isValid: !!isValid })
      } catch (err) {
        await conn.rollback()
        throw err
      } finally {
        conn.release()
      }
    })
  )

  // 简单的角色汇总(供前端 Dashboard 显示 badge)
  app.get(
    "/api/articles/stats/summary",
    auth,
    asyncRoute(async (_req, res) => {
      const [rows] = await pool.query(
        `SELECT status, COUNT(*) AS cnt FROM articles GROUP BY status`
      )
      const stat = {}
      for (const r of rows) stat[r.status] = Number(r.cnt)
      res.json({ stat })
    })
  )

  // AI 根据审核意见修改文章:审核员触发,前端已用 LLM 生成好新 blocks,后端负责入库 + 留痕
  // body: { title, summary, contentBlocks, keywords[], comment, changesSummary? }
  // 效果:
  //   1) 新插一条 article_revisions,revision_no = 前一个 + 1,reason='ai_revise'
  //   2) 更新 articles.current_revision_id / revision_count / title / summary / content_blocks / keywords
  //   3) 状态回退到 pending(重新走两级审核)
  //   4) 追加一条 article_reviews action='revise',from_status=当前,to_status='pending',
  //      triggered_revision_id 指向新版本
  app.post(
    "/api/articles/:id/revise",
    auth,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const role = req.currentUser.role
      if (!["medical", "legal"].includes(role))
        return res.status(403).json({ error: "只有医学 / 法务可以触发 AI 修改" })

      const b = req.body || {}
      const comment = String(b.comment || "").trim()
      if (!comment) return res.status(400).json({ error: "审核意见必填" })
      const blocks = Array.isArray(b.contentBlocks) ? b.contentBlocks : []
      if (blocks.length === 0) return res.status(400).json({ error: "新版本 blocks 不能为空" })
      const title = String(b.title || "").trim()
      if (!title) return res.status(400).json({ error: "title 必填" })
      const summary = String(b.summary || "").trim()
      const keywords = Array.isArray(b.keywords)
        ? b.keywords.map(String).join(", ")
        : String(b.keywords || "")
      const changesSummary = String(b.changesSummary || "").trim()

      const conn = await pool.getConnection()
      try {
        await conn.beginTransaction()
        const [rows] = await conn.query(`SELECT * FROM articles WHERE id = ? FOR UPDATE`, [id])
        if (rows.length === 0) {
          await conn.rollback()
          return res.status(404).json({ error: "not found" })
        }
        const article = rows[0]
        // 审核员只能对自己"当下能处理"的状态触发 revise
        // 即:medical 只能在 pending 时触发;legal 只能在 medical_approved 时触发
        const stage = stageFor(role)
        const canRevise =
          (role === "medical" && article.status === STATUS.PENDING) ||
          (role === "legal" && article.status === STATUS.MEDICAL_APPROVED)
        if (!canRevise) {
          await conn.rollback()
          return res.status(409).json({
            error: `状态 ${article.status} 下,${role} 不能触发 AI 修改`,
          })
        }

        // 用 SELECT ... FOR UPDATE 拿到 revision_no,避免并发下重号
        const [lastRev] = await conn.query(
          `SELECT MAX(revision_no) AS max_no FROM article_revisions WHERE article_id = ? FOR UPDATE`,
          [id]
        )
        const nextNo = (Number(lastRev[0].max_no) || 0) + 1
        const blocksJson = JSON.stringify(blocks)

        const [revResult] = await conn.query(
          `INSERT INTO article_revisions
             (article_id, revision_no, title, summary, content_blocks, reason, reason_comment,
              created_by_user_id, created_by)
           VALUES (?, ?, ?, ?, ?, 'ai_revise', ?, ?, ?)`,
          [
            id,
            nextNo,
            title.slice(0, 512),
            summary.slice(0, 1024),
            blocksJson,
            (comment + (changesSummary ? `\n\n[AI 修改摘要] ${changesSummary}` : "")).slice(0, 4000),
            req.currentUser.id,
            req.currentUser.displayName || req.currentUser.username,
          ]
        )
        const newRevId = revResult.insertId

        // 主表:回到 pending,并把当前版本切到新的 revision
        await conn.query(
          `UPDATE articles
              SET title = ?, summary = ?, content_blocks = ?, keywords = ?,
                  current_revision_id = ?, revision_count = ?, status = 'pending', is_valid = 0
            WHERE id = ?`,
          [
            title.slice(0, 512),
            summary.slice(0, 1024),
            blocksJson,
            keywords.slice(0, 1024),
            newRevId,
            nextNo,
            id,
          ]
        )

        // 审核留痕:action='revise'
        await conn.query(
          `INSERT INTO article_reviews
             (article_id, reviewer_id, reviewer_role, stage, action, comment,
              from_status, to_status, triggered_revision_id)
           VALUES (?, ?, ?, ?, 'revise', ?, ?, 'pending', ?)`,
          [
            id,
            req.currentUser.id,
            role,
            stage,
            comment.slice(0, 4000),
            article.status,
            newRevId,
          ]
        )

        await conn.commit()
        res.json({ ok: true, revisionId: newRevId, revisionNo: nextNo, status: "pending" })
      } catch (err) {
        await conn.rollback()
        throw err
      } finally {
        conn.release()
      }
    })
  )
}

module.exports = { registerReviewRoutes, STATUS, statusesVisibleTo, actionsFor }
