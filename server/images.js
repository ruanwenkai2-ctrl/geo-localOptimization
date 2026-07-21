// 图片持久化接口
// - 接收前端生成的 base64 或远端 URL 图片,存到 server/generated-images/
// - 通过 GET /api/images/:filename 静态托管
//
// 端点:
//   POST /api/images/save   body: { b64?: string, url?: string, ext?: string, note?: string }
//   GET  /api/images/:filename
//   GET  /api/images        列表(便于调试)

const fs = require("fs")
const path = require("path")
const crypto = require("crypto")
const express = require("express")
const oss = require("./oss")

const IMAGES_DIR = path.join(__dirname, "generated-images")
if (!fs.existsSync(IMAGES_DIR)) fs.mkdirSync(IMAGES_DIR, { recursive: true })

// 允许写入 & 服务的扩展名(白名单,避免 path traversal / 任意文件写)
const ALLOWED_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"])
const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
}

function asyncRoute(fn) {
  return (req, res, next) => fn(req, res, next).catch(next)
}

function safeExt(raw) {
  if (!raw) return ".png"
  let e = String(raw).toLowerCase()
  if (!e.startsWith(".")) e = "." + e
  return ALLOWED_EXT.has(e) ? e : ".png"
}

// 从 data:URL 或纯 base64 拿 buffer + ext
function decodeB64(b64) {
  if (!b64 || typeof b64 !== "string") return null
  const m = b64.match(/^data:image\/([a-zA-Z]+);base64,(.+)$/)
  if (m) return { buffer: Buffer.from(m[2], "base64"), ext: "." + m[1].toLowerCase() }
  // 纯 base64
  try {
    return { buffer: Buffer.from(b64, "base64"), ext: null }
  } catch {
    return null
  }
}

// 从远端 URL 下载
async function downloadUrl(url) {
  const res = await fetch(url, { redirect: "follow" })
  if (!res.ok) throw new Error(`下载失败 ${res.status}`)
  const ct = res.headers.get("content-type") || ""
  const ab = await res.arrayBuffer()
  const buffer = Buffer.from(ab)
  const extFromCT =
    ct.includes("png") ? ".png" :
    ct.includes("webp") ? ".webp" :
    ct.includes("gif") ? ".gif" :
    ct.includes("jpeg") || ct.includes("jpg") ? ".jpg" :
    null
  const extFromUrl = path.extname(new URL(url).pathname).toLowerCase()
  return { buffer, ext: extFromCT || (ALLOWED_EXT.has(extFromUrl) ? extFromUrl : null) }
}

function registerImageRoutes(app, pool) {
  // 保存(b64 优先,其次 url;至少给一个)
  app.post(
    "/api/images/save",
    asyncRoute(async (req, res) => {
      const { b64, url, ext: extInput, note } = req.body || {}
      if (!b64 && !url) {
        return res.status(400).json({ error: "b64 或 url 至少提供一个" })
      }

      let buffer = null
      let ext = safeExt(extInput)
      let source = ""

      if (b64) {
        const decoded = decodeB64(b64)
        if (!decoded || decoded.buffer.length === 0) {
          return res.status(400).json({ error: "b64 解码失败" })
        }
        buffer = decoded.buffer
        if (!extInput && decoded.ext) ext = safeExt(decoded.ext)
        source = "b64"
      } else if (url) {
        try {
          const r = await downloadUrl(url)
          buffer = r.buffer
          if (!extInput && r.ext) ext = safeExt(r.ext)
          source = "url"
        } catch (err) {
          return res.status(400).json({ error: `下载失败: ${err.message || err}` })
        }
      }

      if (!buffer || buffer.length === 0) {
        return res.status(400).json({ error: "空图片" })
      }
      // 4 MB 上限,防止误存
      if (buffer.length > 4 * 1024 * 1024) {
        return res.status(413).json({ error: `图片过大 ${buffer.length} 字节(上限 4 MB)` })
      }

      const filename = `${Date.now()}_${crypto.randomBytes(6).toString("hex")}${ext}`
      const mime = MIME[ext] || "application/octet-stream"

      // 优先上传 OSS,拿 CDN 绝对 URL;未配置或失败回退本地磁盘
      let storage = "local"
      let ossKey = ""
      let publicUrl = `/api/images/${filename}`
      if (oss.isOssConfigured()) {
        const key = oss.buildKey("geo/gen", ext)
        const ret = await oss.uploadBuffer(key, buffer, mime)
        if (ret) {
          storage = "oss"
          ossKey = ret.key
          publicUrl = ret.url
        } else {
          console.warn("[images] OSS 上传失败,回退本地磁盘:", filename)
        }
      }
      if (storage === "local") {
        const storagePath = path.join(IMAGES_DIR, filename)
        fs.writeFileSync(storagePath, buffer)
      }

      // 记录一条元数据便于运维(可选,不阻断)
      try {
        await pool.query(
          `INSERT INTO generated_images (filename, size_bytes, ext, source, note, storage, oss_key, url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [filename, buffer.length, ext, source, String(note || "").slice(0, 512), storage, ossKey, storage === "oss" ? publicUrl : ""]
        )
      } catch {
        // 表可能没建,不影响主流程
      }

      res.json({
        ok: true,
        url: publicUrl,
        filename,
        sizeBytes: buffer.length,
        ext,
        storage,
      })
    })
  )

  // 静态托管:GET /api/images/:filename
  app.get(
    "/api/images/:filename",
    asyncRoute(async (req, res) => {
      const filename = String(req.params.filename)
      // 简单的路径安全:不允许 .. / 分隔符
      if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
        return res.status(400).json({ error: "invalid filename" })
      }
      const ext = path.extname(filename).toLowerCase()
      if (!ALLOWED_EXT.has(ext)) {
        return res.status(400).json({ error: "invalid ext" })
      }
      const p = path.join(IMAGES_DIR, filename)
      if (!fs.existsSync(p)) return res.status(404).json({ error: "not found" })
      res.setHeader("Content-Type", MIME[ext] || "application/octet-stream")
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable")
      fs.createReadStream(p).pipe(res)
    })
  )

  // 列表:调试用
  app.get(
    "/api/images",
    asyncRoute(async (_req, res) => {
      const items = fs
        .readdirSync(IMAGES_DIR)
        .filter((f) => ALLOWED_EXT.has(path.extname(f).toLowerCase()))
        .map((f) => {
          const s = fs.statSync(path.join(IMAGES_DIR, f))
          return {
            filename: f,
            url: `/api/images/${f}`,
            size_bytes: s.size,
            created_at: s.birthtime,
          }
        })
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      res.json({ items, count: items.length })
    })
  )
}

module.exports = { registerImageRoutes }
