// AI GEO Monitor 推送接口鉴权配置(PUSH_API.md §5)
//
// 支持三种模式:
//   - none        无鉴权(仅本地测试用,生产禁用)
//   - bearer      Authorization: Bearer <token>
//   - api-key     X-API-Key: <key>
//   - hmac        X-Timestamp + X-Signature(HMAC-SHA256)
//
// 用法:改本文件里的 mode 和对应字段,重启 node server 即可生效
// 也可通过环境变量覆盖:GEO_PUSH_AUTH_MODE / GEO_PUSH_BEARER_TOKEN / GEO_PUSH_API_KEY / GEO_PUSH_HMAC_SECRET

const CONFIG = {
  // 鉴权模式:"none" | "bearer" | "api-key" | "hmac"
  mode: process.env.GEO_PUSH_AUTH_MODE || "none",

  // Bearer 模式的 token
  bearerToken: process.env.GEO_PUSH_BEARER_TOKEN || "",

  // API Key 模式的 key
  apiKey: process.env.GEO_PUSH_API_KEY || "",

  // HMAC 模式的 secret + 时钟允差(秒),文档要求 <=300s
  hmacSecret: process.env.GEO_PUSH_HMAC_SECRET || "",
  hmacToleranceSec: 300,

  // 是否要求 X-Client / X-Client-Version / X-Batch-Id 三个头(文档标 ✅)
  requireClientHeaders: true,

  // 单次请求体上限(字节),超出返回 413 → 走分片接口
  maxBodyBytes: 8 * 1024 * 1024,
}

module.exports = CONFIG
