// 阿里云 OSS 上传封装(Node 版)
//
// 复刻 eye-ak 项目 package/oss/OssHandler.class.php 的核心方法,用 ali-oss(Node SDK)
// 对应 aliyuncs/oss-sdk-php。所有方法失败返回 false / null 并打日志,不抛异常,
// 让调用方能优雅回退到本地磁盘存储。
//
// 对应关系:
//   OssHandler::getOssClient()   → getClient()
//   OssHandler::uploadFileByBin() → uploadBuffer()
//   OssHandler::uploadFile()      → uploadLocalFile()
//   OssHandler::uploadFileByUrl() → uploadFromUrl()
//   OssHandler::deleteObjects()   → deleteObjects()
//
// object key 命名沿用 eye-ak「业务前缀 + 日期目录 + 唯一名」的规律:
//   geo/asset/{ymd}/{hex}.{ext}  用户上传图库(assets)
//   geo/gen/{ymd}/{hex}.{ext}    AI 生成图(images)

const crypto = require("crypto")
const OSS = require("ali-oss")
const { OSS_CONFIG, isOssConfigured, ossUrl } = require("./oss-config")

// 每次新建 client(与 eye-ak 一致,无长连接复用);未配置直接返回 null
function getClient() {
  if (!isOssConfigured()) return null
  try {
    return new OSS({
      region: OSS_CONFIG.region,
      accessKeyId: OSS_CONFIG.accessKeyId,
      accessKeySecret: OSS_CONFIG.accessKeySecret,
      bucket: OSS_CONFIG.bucket,
      endpoint: OSS_CONFIG.endpoint,
      timeout: OSS_CONFIG.timeoutMs,
      secure: true,
    })
  } catch (err) {
    console.error("[oss] getClient 失败:", err.message)
    return null
  }
}

// ymd 日期目录,如 260721;不依赖时区库,够用
function ymd() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, "0")
  return `${p(d.getFullYear() % 100)}${p(d.getMonth() + 1)}${p(d.getDate())}`
}

// 生成带业务前缀的 object key:{prefix}/{ymd}/{hex}{ext}
//   prefix 例:geo/asset、geo/gen
//   ext 需带点,如 .png;不带点时自动补
function buildKey(prefix, ext) {
  let e = ext || ""
  if (e && !e.startsWith(".")) e = "." + e
  return `${prefix}/${ymd()}/${crypto.randomBytes(8).toString("hex")}${e}`
}

// 上传二进制 buffer(对标 uploadFileByBin)
// 成功返回 { url, key };失败返回 false
async function uploadBuffer(key, buffer, mime) {
  const client = getClient()
  if (!client) return false
  try {
    const opts = mime ? { mime, headers: { "Content-Type": mime } } : {}
    await client.put(key, buffer, opts)
    return { url: ossUrl(key), key }
  } catch (err) {
    console.error("[oss] uploadBuffer 失败:", key, err.message)
    return false
  }
}

// 上传本地文件(对标 uploadFile)
async function uploadLocalFile(key, localPath, mime) {
  const client = getClient()
  if (!client) return false
  try {
    const opts = mime ? { mime, headers: { "Content-Type": mime } } : {}
    await client.put(key, localPath, opts)
    return { url: ossUrl(key), key }
  } catch (err) {
    console.error("[oss] uploadLocalFile 失败:", key, err.message)
    return false
  }
}

// 从远程 URL 拉取后上传(对标 uploadFileByUrl)
// 拉取内容过小(<1000 字节)视为失败,与 eye-ak 一致
async function uploadFromUrl(key, url, mime) {
  try {
    const res = await fetch(url, { redirect: "follow" })
    if (!res.ok) return false
    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.length < 1000) return false
    const ct = mime || res.headers.get("content-type") || ""
    return await uploadBuffer(key, buffer, ct)
  } catch (err) {
    console.error("[oss] uploadFromUrl 失败:", key, err.message)
    return false
  }
}

// 批量删除 object(对标 deleteObjects);keys 为 object key 数组
async function deleteObjects(keys) {
  const client = getClient()
  if (!client || !Array.isArray(keys) || keys.length === 0) return false
  try {
    await client.deleteMulti(keys, { quiet: true })
    return true
  } catch (err) {
    console.error("[oss] deleteObjects 失败:", err.message)
    return false
  }
}

module.exports = {
  getClient,
  buildKey,
  uploadBuffer,
  uploadLocalFile,
  uploadFromUrl,
  deleteObjects,
  isOssConfigured,
  ossUrl,
}
