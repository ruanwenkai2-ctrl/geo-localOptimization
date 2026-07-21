// 文章知识库(article_kb)接口
// 提供:审核通过的文章"启用为知识"、列表 / 删除 / 恢复 / 日志 / 拿合并文本给 GEOWriter 混合注入
//
// 端点:
//   POST   /api/article-kb                     启用某 article_id 为知识库(源必须 is_valid=1)
//   GET    /api/article-kb                     分页列表(排除逻辑删除,按 updated_at DESC)
//   GET    /api/article-kb/trash               垃圾桶:所有 is_deleted=1
//   POST   /api/article-kb/:id/restore         恢复(touch updated_at 让它冒到最上)
//   GET    /api/article-kb/:id/logs            审核日志 + 版本历史合并时间线
//   POST   /api/article-kb/for-optimize        body: { ids: number[] } → { count, files, combined }
//   GET    /api/article-kb/:id                 单条详情(含逻辑删除的)
//   GET    /api/article-kb/by-article/:aid     反查某 article 是否已启用
//   PATCH  /api/article-kb/:id                 更新 is_active
//   DELETE /api/article-kb/:id                 软删(?hard=1 硬删)

const crypto = require("crypto")

function asyncRoute(fn) {
  return (req, res, next) => fn(req, res, next).catch(next)
}

function safeParseBlocks(str) {
  try {
    const v = JSON.parse(str)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

// 把 content_blocks 序列化成"AI 可读的"文本(取 text 块内容 + 图片 alt/caption)
function blocksToText(blocks, title) {
  const parts = []
  if (title) parts.push(`# ${title}`)
  for (const b of blocks) {
    if (b?.type === "text") {
      if (b.heading) parts.push(`## ${b.heading}`)
      if (b.content) parts.push(String(b.content))
    } else if (b?.type === "image") {
      const line = `[图片:${b.alt || b.imagePrompt || ""}]`
      parts.push(b.caption ? `${line} · ${b.caption}` : line)
    }
  }
  return parts.join("\n\n")
}

function makeAuthMiddleware(pool) {
  return async (req, res, next) => {
    try {
      const auth = req.get("Authorization") || ""
      const token = auth.startsWith("Bearer ") ? auth.slice(7) : ""
      if (!token) return res.status(401).json({ error: "未登录" })
      const [rows] = await pool.query(
        `SELECT u.id, u.username, u.display_name, u.role
         FROM user_sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at > NOW() AND u.is_active = 1`,
        [token]
      )
      if (rows.length === 0) return res.status(401).json({ error: "会话已失效" })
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

function registerArticleKbRoutes(app, pool) {
  const auth = makeAuthMiddleware(pool)

  // 启用 —— 只有 PR / admin 可操作(医学 / 法务只负责审核,PR 决定是否加入公开知识库)
  app.post(
    "/api/article-kb",
    auth,
    asyncRoute(async (req, res) => {
      const role = req.currentUser.role
      if (!["pr", "admin"].includes(role)) {
        return res.status(403).json({ error: "只有 PR 可以启用文章进入知识库" })
      }
      const articleId = Number(req.body?.articleId)
      if (!Number.isFinite(articleId)) return res.status(400).json({ error: "articleId 必填" })

      const [arts] = await pool.query(
        `SELECT id, title, summary, content_blocks, keywords, is_valid, status
         FROM articles WHERE id = ?`,
        [articleId]
      )
      if (arts.length === 0) return res.status(404).json({ error: "文章不存在" })
      const a = arts[0]
      if (a.is_valid !== 1) {
        return res.status(409).json({ error: "只有二审通过 (is_valid=1) 的文章才能进入知识库" })
      }

      // 已启用则更新回活态(取消软删)+ 同步最新快照;首次启用则插入
      const [existing] = await pool.query(
        `SELECT id, is_deleted FROM article_kb WHERE source_article_id = ?`,
        [articleId]
      )
      const charCount = String(a.content_blocks || "").length
      if (existing.length > 0) {
        await pool.query(
          `UPDATE article_kb
             SET title = ?, summary = ?, content_blocks = ?, keywords = ?,
                 char_count = ?, is_active = 1, is_deleted = 0, deleted_at = NULL,
                 added_by_user_id = ?, added_by = ?
           WHERE id = ?`,
          [
            a.title.slice(0, 512),
            a.summary.slice(0, 1024),
            a.content_blocks,
            a.keywords.slice(0, 1024),
            charCount,
            req.currentUser.id,
            req.currentUser.displayName || req.currentUser.username,
            existing[0].id,
          ]
        )
        return res.json({ id: existing[0].id, rehydrated: true })
      }

      const [result] = await pool.query(
        `INSERT INTO article_kb
           (source_article_id, title, summary, content_blocks, keywords,
            char_count, is_active, added_by_user_id, added_by)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          articleId,
          a.title.slice(0, 512),
          a.summary.slice(0, 1024),
          a.content_blocks,
          a.keywords.slice(0, 1024),
          charCount,
          req.currentUser.id,
          req.currentUser.displayName || req.currentUser.username,
        ]
      )
      res.json({ id: result.insertId, rehydrated: false })
    })
  )

  // 列表:不需要登录也能读(GEOWriter 匿名使用)
  //   按 updated_at DESC 排序;恢复某条时会 touch updated_at 让它冒到最上
  app.get(
    "/api/article-kb",
    asyncRoute(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1)
      const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 50))
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM article_kb WHERE is_deleted = 0`
      )
      const total = Number(countRows[0]?.total || 0)
      const [rows] = await pool.query(
        `SELECT id, source_article_id, title, summary, keywords, char_count,
                is_active, added_by, created_at, updated_at
         FROM article_kb
         WHERE is_deleted = 0
         ORDER BY updated_at DESC, id DESC
         LIMIT ? OFFSET ?`,
        [pageSize, (page - 1) * pageSize]
      )
      res.json({ items: rows, page, pageSize, total })
    })
  )

  // 垃圾桶:所有 is_deleted=1 的
  // ⚠️ 必须在 /:id 之前声明
  app.get(
    "/api/article-kb/trash",
    asyncRoute(async (req, res) => {
      const page = Math.max(1, Number(req.query.page) || 1)
      const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 50))
      const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM article_kb WHERE is_deleted = 1`
      )
      const total = Number(countRows[0]?.total || 0)
      const [rows] = await pool.query(
        `SELECT id, source_article_id, title, summary, keywords, char_count,
                is_active, added_by, created_at, updated_at, deleted_at
         FROM article_kb
         WHERE is_deleted = 1
         ORDER BY deleted_at DESC, id DESC
         LIMIT ? OFFSET ?`,
        [pageSize, (page - 1) * pageSize]
      )
      res.json({ items: rows, page, pageSize, total })
    })
  )

  // 恢复:把逻辑删除的条目复活;同时 touch updated_at 让它冒到列表最上
  //   ⚠️ 必须在 /:id 之前(避免被通配)
  app.post(
    "/api/article-kb/:id/restore",
    auth,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const [r] = await pool.query(
        `UPDATE article_kb
           SET is_deleted = 0, deleted_at = NULL, is_active = 1,
               updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND is_deleted = 1`,
        [id]
      )
      if (r.affectedRows === 0)
        return res.status(404).json({ error: "not found or already active" })
      res.json({ ok: true })
    })
  )

  // 关联的审核日志 + 版本历史:合并成时间线,给知识库详情页用
  //   ⚠️ 必须在 /:id 之前
  app.get(
    "/api/article-kb/:id/logs",
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const [kbRows] = await pool.query(
        `SELECT source_article_id, title, added_by, added_by_user_id,
                created_at, updated_at, deleted_at, is_deleted
         FROM article_kb WHERE id = ?`,
        [id]
      )
      if (kbRows.length === 0) return res.status(404).json({ error: "not found" })
      const kb = kbRows[0]
      const articleId = kb.source_article_id

      // 审核动作
      const [reviewRows] = await pool.query(
        `SELECT r.id, r.reviewer_role, r.stage, r.action, r.comment,
                r.from_status, r.to_status, r.triggered_revision_id, r.created_at,
                u.display_name AS reviewer_name
         FROM article_reviews r JOIN users u ON u.id = r.reviewer_id
         WHERE r.article_id = ? ORDER BY r.id ASC`,
        [articleId]
      )
      // 版本历史
      const [revRows] = await pool.query(
        `SELECT rv.id, rv.revision_no, rv.reason, rv.reason_comment,
                rv.created_by, rv.created_at,
                u.display_name AS reviewer_name
         FROM article_revisions rv
         LEFT JOIN users u ON u.id = rv.created_by_user_id
         WHERE rv.article_id = ? ORDER BY rv.revision_no ASC`,
        [articleId]
      )

      // 合并事件
      const events = []
      events.push({
        kind: "kb_enable",
        at: kb.created_at,
        title: "启用进入文章知识库",
        detail: `by ${kb.added_by || "system"}`,
        payload: {},
      })
      if (kb.is_deleted === 1 && kb.deleted_at) {
        events.push({
          kind: "kb_delete",
          at: kb.deleted_at,
          title: "从知识库删除",
          detail: "",
          payload: {},
        })
      }
      for (const rv of revRows) {
        events.push({
          kind: rv.revision_no === 1 ? "create" : "revision",
          at: rv.created_at,
          title:
            rv.revision_no === 1
              ? "文章入库"
              : `新版本 v${rv.revision_no}(${rv.reason})`,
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

      res.json({
        kb: {
          id,
          source_article_id: articleId,
          title: kb.title,
          added_by: kb.added_by,
          created_at: kb.created_at,
          is_deleted: kb.is_deleted,
        },
        events,
      })
    })
  )

  // 单条详情(含逻辑删除的,便于详情/日志页复用)
  app.get(
    "/api/article-kb/:id",
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const [rows] = await pool.query(
        `SELECT * FROM article_kb WHERE id = ?`,
        [id]
      )
      if (rows.length === 0) return res.status(404).json({ error: "not found" })
      const r = rows[0]
      res.json({
        item: {
          ...r,
          content_blocks: safeParseBlocks(r.content_blocks),
        },
      })
    })
  )

  // 按 ids 合并成拼提示词用的 combined 文本
  app.post(
    "/api/article-kb/for-optimize",
    asyncRoute(async (req, res) => {
      const raw = Array.isArray(req.body?.ids) ? req.body.ids : []
      const ids = raw.map(Number).filter((n) => Number.isFinite(n))
      if (ids.length === 0) return res.json({ count: 0, articles: [], combined: "" })
      const placeholders = ids.map(() => "?").join(",")
      const [rows] = await pool.query(
        `SELECT id, title, summary, content_blocks FROM article_kb
         WHERE id IN (${placeholders}) AND is_deleted = 0 AND is_active = 1
         ORDER BY FIELD(id, ${placeholders})`,
        [...ids, ...ids]
      )
      const parts = rows.map((r) => {
        const blocks = safeParseBlocks(r.content_blocks)
        return `## 文章 ${r.id}: ${r.title}\n${r.summary ? "\n> " + r.summary + "\n" : ""}\n${blocksToText(blocks)}`.trim()
      })
      res.json({
        count: rows.length,
        articles: rows.map((r) => ({ id: r.id, title: r.title })),
        combined: parts.join("\n\n---\n\n"),
      })
    })
  )

  // 更新 is_active(启用 / 停用)
  app.patch(
    "/api/article-kb/:id",
    auth,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const b = req.body || {}
      if (b.isActive === undefined) return res.json({ ok: true, unchanged: true })
      await pool.query(
        `UPDATE article_kb SET is_active = ? WHERE id = ? AND is_deleted = 0`,
        [b.isActive ? 1 : 0, id]
      )
      res.json({ ok: true })
    })
  )

  // 删除
  app.delete(
    "/api/article-kb/:id",
    auth,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!Number.isFinite(id)) return res.status(400).json({ error: "invalid id" })
      const hard = req.query.hard === "1"
      if (hard) {
        await pool.query(`DELETE FROM article_kb WHERE id = ?`, [id])
        return res.json({ ok: true, mode: "hard" })
      }
      const [r] = await pool.query(
        `UPDATE article_kb
           SET is_deleted = 1, deleted_at = CURRENT_TIMESTAMP, is_active = 0
         WHERE id = ? AND is_deleted = 0`,
        [id]
      )
      if (r.affectedRows === 0) return res.status(404).json({ error: "not found" })
      res.json({ ok: true, mode: "soft" })
    })
  )

  // 查某篇 article 是否已启用(供审核 Dialog 显示"已入库")
  app.get(
    "/api/article-kb/by-article/:articleId",
    asyncRoute(async (req, res) => {
      const articleId = Number(req.params.articleId)
      if (!Number.isFinite(articleId)) return res.status(400).json({ error: "invalid id" })
      const [rows] = await pool.query(
        `SELECT id, is_deleted, is_active, created_at FROM article_kb WHERE source_article_id = ?`,
        [articleId]
      )
      if (rows.length === 0) return res.json({ enabled: false })
      const r = rows[0]
      res.json({
        enabled: r.is_deleted === 0,
        id: r.id,
        is_active: r.is_active,
        created_at: r.created_at,
      })
    })
  )
}

module.exports = { registerArticleKbRoutes }
