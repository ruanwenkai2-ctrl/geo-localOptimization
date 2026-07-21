// 图片资源库(公司图例 / 设备图)
// 与 images.js 的区别:
//   - images.js: AI 生成图,只暴露落盘接口(b64/url→本地),供 generateImageForPrompt 调用
//   - assets.js: 用户上传的图库,供 GEOWriter 在生成文章时挑选,直接替换 image block 的 imageUrl
//
// 存储(优先 OSS,未配置回退本地):
//   - OSS 已配置:上传到阿里云 airdoc-image bucket,DB 存 CDN 绝对 URL + oss_key(storage='oss')
//   - 未配置:落盘 server/asset-images/<timestamp>_<hex>.<ext>,DB 存本地相对 URL(storage='local')
//   - 元数据统一入 MySQL asset_images 表
//
// 端点:
//   POST   /api/assets              multipart file + 可选 name/note/tags → 上传单张
//   GET    /api/assets              列表(?includeDeleted=1 加上垃圾桶)
//   GET    /api/assets/:filename    静态托管(仅本地存储的图;OSS 图直接走 CDN URL)
//   DELETE /api/assets/:id          逻辑删除(?hard=1 物理删除 + 删磁盘/OSS)
//   POST   /api/assets/:id/restore  恢复已删除
//
// 与生成文章的对接:前端在 /geo-writer 面板里多选 assetIds,提交给生成后
// 直接把 URL 塞进对应 image block 的 imageUrl。后端不参与这一步。

const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const multer = require("multer")
const oss = require("./oss")

const ASSETS_DIR = path.join(__dirname, "asset-images")
if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true })

const ALLOWED_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"])
const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
}
// 单图最多 10 MB(设备图偶尔大)
const MAX_ASSET_BYTES = 10 * 1024 * 1024

function asyncRoute(fn) {
  return (req, res, next) => fn(req, res, next).catch(next)
}

// 与 knowledge 那边同款:修 multer 默认按 latin1 解 originalname 导致的中文乱码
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

function extOf(filename) {
  const e = path.extname(filename || "").toLowerCase()
  return ALLOWED_EXT.has(e) ? e : ""
}

function serializeRow(r) {
  // OSS 存储的图返回 CDN 绝对 URL;本地存储回退到静态托管相对路径
  const url = r.storage === "oss" && r.url ? r.url : `/api/assets/${r.filename}`
  return {
    id: r.id,
    name: r.name || "",
    filename: r.filename,
    url,
    storage: r.storage || "local",
    ext: r.ext,
    sizeBytes: Number(r.size_bytes || 0),
    width: r.width || 0,
    height: r.height || 0,
    tags: r.tags || "",
    note: r.note || "",
    isDeleted: !!r.is_deleted,
    createdAt: r.created_at,
    deletedAt: r.deleted_at,
  }
}

function registerAssetRoutes(app, pool) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_ASSET_BYTES },
  })

  // 上传单张图片
  app.post(
    "/api/assets",
    upload.single("file"),
    asyncRoute(async (req, res) => {
      if (!req.file) return res.status(400).json({ error: "缺少文件" })
      const original = fixOriginalName(req.file.originalname || "upload")
      const ext = extOf(original)
      if (!ext) {
        return res.status(400).json({
          error: `不支持的扩展名 ${path.extname(original) || "(空)"};允许:${[...ALLOWED_EXT].join(", ")}`,
        })
      }
      if (!req.file.buffer || req.file.buffer.length === 0) {
        return res.status(400).json({ error: "空文件" })
      }

      const filename = `${Date.now()}_${crypto.randomBytes(6).toString("hex")}${ext}`
      const mime = MIME[ext] || "application/octet-stream"

      // 优先上传 OSS:成功则 storage='oss' 存 CDN url + oss_key,不落本地磁盘;
      // OSS 未配置或上传失败 → 回退本地磁盘(保持旧行为)
      let storage = "local"
      let ossKey = ""
      let absoluteUrl = ""
      if (oss.isOssConfigured()) {
        const key = oss.buildKey("geo/asset", ext)
        const ret = await oss.uploadBuffer(key, req.file.buffer, mime)
        if (ret) {
          storage = "oss"
          ossKey = ret.key
          absoluteUrl = ret.url
        } else {
          console.warn("[assets] OSS 上传失败,回退本地磁盘:", filename)
        }
      }
      if (storage === "local") {
        const storagePath = path.join(ASSETS_DIR, filename)
        fs.writeFileSync(storagePath, req.file.buffer)
      }

      const name = String(req.body?.name || original).slice(0, 200)
      const note = String(req.body?.note || "").slice(0, 512)
      const tags = String(req.body?.tags || "").slice(0, 255)

      const [result] = await pool.query(
        `INSERT INTO asset_images
           (name, filename, ext, size_bytes, mime, tags, note, storage, oss_key, url, is_deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [name, filename, ext, req.file.buffer.length, mime, tags, note, storage, ossKey, absoluteUrl]
      )
      const id = result.insertId
      const [rows] = await pool.query(`SELECT * FROM asset_images WHERE id = ?`, [id])
      res.json({ ok: true, item: serializeRow(rows[0]) })
    })
  )

  // 列表
  app.get(
    "/api/assets",
    asyncRoute(async (req, res) => {
      const includeDeleted = req.query.includeDeleted === "1"
      const [rows] = await pool.query(
        `SELECT * FROM asset_images
         ${includeDeleted ? "" : "WHERE is_deleted = 0"}
         ORDER BY created_at DESC, id DESC`
      )
      res.json({ items: rows.map(serializeRow), count: rows.length })
    })
  )

  // 静态托管(与 images 相同的白名单 + traversal 拒绝)
  app.get(
    "/api/assets/:filename",
    asyncRoute(async (req, res) => {
      const filename = String(req.params.filename)
      if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
        return res.status(400).json({ error: "invalid filename" })
      }
      const ext = path.extname(filename).toLowerCase()
      if (!ALLOWED_EXT.has(ext)) return res.status(400).json({ error: "invalid ext" })
      const p = path.join(ASSETS_DIR, filename)
      if (!fs.existsSync(p)) return res.status(404).json({ error: "not found" })
      res.setHeader("Content-Type", MIME[ext] || "application/octet-stream")
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable")
      fs.createReadStream(p).pipe(res)
    })
  )

  // 删除(默认逻辑;?hard=1 物理删除 + 删磁盘)
  app.delete(
    "/api/assets/:id",
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!id) return res.status(400).json({ error: "invalid id" })
      const hard = req.query.hard === "1"
      const [rows] = await pool.query(`SELECT * FROM asset_images WHERE id = ?`, [id])
      if (rows.length === 0) return res.status(404).json({ error: "not found" })
      const row = rows[0]
      if (hard) {
        if (row.storage === "oss" && row.oss_key) {
          // OSS 图:删远端 object(失败不阻断)
          await oss.deleteObjects([row.oss_key]).catch(() => {})
        } else {
          try {
            const p = path.join(ASSETS_DIR, row.filename)
            if (fs.existsSync(p)) fs.unlinkSync(p)
          } catch {
            // 磁盘失败不阻断
          }
        }
        await pool.query(`DELETE FROM asset_images WHERE id = ?`, [id])
      } else {
        await pool.query(
          `UPDATE asset_images SET is_deleted = 1, deleted_at = NOW() WHERE id = ?`,
          [id]
        )
      }
      res.json({ ok: true, hard })
    })
  )

  // 恢复
  app.post(
    "/api/assets/:id/restore",
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id)
      if (!id) return res.status(400).json({ error: "invalid id" })
      const [r] = await pool.query(
        `UPDATE asset_images
         SET is_deleted = 0, deleted_at = NULL
         WHERE id = ? AND is_deleted = 1`,
        [id]
      )
      if (r.affectedRows === 0) return res.status(404).json({ error: "not found or not deleted" })
      res.json({ ok: true })
    })
  )
}

module.exports = { registerAssetRoutes }
