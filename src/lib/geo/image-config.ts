// 图片生成配置(image-gen)
//
// 该文件是"图片生成能力"的配置入口。**目前所有字段都为空,占位待填**。
//
// 用法预期(后续接入):
//   1. 填入下方字段(baseUrl / apiKey / model 三项齐备视为已配置)
//   2. 前端 uploadKnowledge 生成的文章 image block 会自动调 generateImageForPrompt(imagePrompt)
//   3. 拿到 imageUrl 后写回 block 的 imageUrl 字段,前端渲染真实图片
//   4. **未配置时**:image block 保留原 imagePrompt,ArticlePreview 显示占位卡(当前行为)
//
// 字段说明:
//   - provider:   预留厂商标识,当前仅记录用途(例如 "airdoc-image"、"dalle"、"midjourney-proxy")
//   - baseUrl:    图片生成 API 前缀(不含具体路径),例如 "https://xxx.example.com"
//   - path:       具体端点路径,例如 "/v1/images/generations"
//   - apiKey:     鉴权密钥,作为 Authorization: Bearer 发送
//   - model:      模型 ID,由后端识别
//   - size:       输出图尺寸,例如 "1024x1024"
//   - style:      风格提示(可选,拼进 prompt 前缀)
//   - timeoutMs:  单次请求超时
//
// ⚠️ 浏览器端直连,请确保网关放通对应 Origin 的 CORS。
// ⚠️ 若你只想暂时不生成图片,保持 baseUrl 为空即可,不会有任何图片请求发出。

export interface ImageGenConfig {
  provider: string
  baseUrl: string
  path: string
  apiKey: string
  model: string
  size: string
  style: string
  timeoutMs: number
}

export const IMAGE_GEN_CONFIG: ImageGenConfig = {
  provider: "airdoc-image",
  baseUrl: "https://litellm.airdoc.com",
  path: "/v1/images/generations",
  apiKey: "sk-izta5dZegXu4OoIK11rm0Q",
  model: "modelverse-staff-openai/gpt-image-2",
  size: "1024x1024",
  style: "",
  // 图片生成耗时较长,给足 3 分钟兜底
  timeoutMs: 180000,
}

// 三项齐备才视为已配置;缺任何一项都走"保留 prompt 占位"的路径
export function isImageGenConfigured(): boolean {
  const c = IMAGE_GEN_CONFIG
  return Boolean(c.baseUrl && c.apiKey && c.model)
}
