// ★ 阿里云 OSS 配置入口(单文件)
//
// 对标 eye-ak 项目的 config/{production}/config.inc.php 里的 OSS 常量,以及
// 前端 src/lib/geo/cc-config.ts 的"集中配置"风格:想换 bucket / Key / 域名,
// 只改这一个文件即可,业务代码(oss.js / assets.js / images.js)无需改动。
//
// 与 eye-ak 的区别:
//   eye-ak 的 AK/SK 走 ECS RAM Role → KMS getSecretValue 拉取,那套链路
//   只在阿里云 ECS 内网(元数据地址 100.100.100.200)才通。本地 Node 后端
//   拿不到,因此这里改为 aliyun_oss_upload_api.md §2 建议的"固定 AK/SK"方式:
//   优先读环境变量 OSS_AK / OSS_SK,其次用下方字面量兜底。
//
// ⚠️ 生产请用 RAM 子账号 AK(仅授权目标 bucket 的写权限),不要用主账号 AK。
//
// 目标 bucket:airdoc-image(公共读)→ CDN 域名 https://img10.airdoc.com/
//   选它是因为:公共读、免签名,拼出来的 URL 能被大模型直接抓取,
//   正好满足"文件/图片只留 CDN 地址,后续交给大模型再生成"的场景。

const OSS_CONFIG = {
  // 凭证:环境变量优先,其次字面量(部署时填这里或设 OSS_AK / OSS_SK)
  accessKeyId: process.env.OSS_AK || "",
  accessKeySecret: process.env.OSS_SK || "",

  // 目标 bucket 与地域 endpoint(北京)
  bucket: process.env.OSS_BUCKET || "airdoc-image",
  region: process.env.OSS_REGION || "oss-cn-beijing",
  endpoint: process.env.OSS_ENDPOINT || "oss-cn-beijing.aliyuncs.com",

  // 外网可访问的 CDN 域名(必须以 / 结尾);object key 直接拼在后面得到完整 URL
  domain: process.env.OSS_DOMAIN || "https://img10.airdoc.com/",

  // 请求超时(毫秒)
  timeoutMs: process.env.OSS_TIMEOUT_MS ? Number(process.env.OSS_TIMEOUT_MS) : 60000,
}

// AK / SK 齐备才算已配置;未配置时上传接口回退到本地磁盘(保持旧行为不破坏)
function isOssConfigured() {
  return Boolean(OSS_CONFIG.accessKeyId && OSS_CONFIG.accessKeySecret && OSS_CONFIG.bucket)
}

// 把 object key 拼成外网完整 URL(domain 保证以 / 结尾,key 去掉前导 /)
function ossUrl(key) {
  const base = OSS_CONFIG.domain.endsWith("/") ? OSS_CONFIG.domain : OSS_CONFIG.domain + "/"
  return base + String(key || "").replace(/^\/+/, "")
}

module.exports = { OSS_CONFIG, isOssConfigured, ossUrl }
