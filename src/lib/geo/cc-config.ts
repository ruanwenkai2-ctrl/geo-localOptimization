// CC 大模型调用配置（OpenAI 兼容 chat/completions 协议）
//
// 该文件是全局唯一的“配置入口”。运行时配置优先级：
//   localStorage("geo-config") > 本文件中的 CC_CONFIG > 内置兜底值
//
// 字段说明：
//   - baseUrl:     不带尾部斜杠的接口前缀，调用时会自动拼接 `/chat/completions`
//   - apiKey:      鉴权密钥，作为 `Authorization: Bearer <apiKey>` 发送
//   - model:       使用的模型 ID
//   - temperature: 采样温度（可选，默认 0.7）
//   - maxTokens:   单次最大输出 token（可选，默认 4000）
//   - timeoutMs:   单次请求"兜底"超时（毫秒,默认 5 分钟)。
//                  各业务调用可以在 chat(prompt, {timeoutMs}) 里覆盖:
//                    * GEO 优化的分块 API (标题/正文/FAQ): 用默认即可
//                    * GEOWriter 文章生成: 单篇 10 分钟,后续多文章关联建议 15-20 分钟
//                    * chunkDocumentWithAI: 5-8 分钟
//
// ⚠️ 注意：这是浏览器端直连，请确保你的网关已放通对应 Origin 的 CORS。

export interface CCConfig {
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
  maxTokens: number
  timeoutMs: number
}

export const CC_CONFIG: CCConfig = {
  // TODO: 填入 CC 接口地址，例如 "https://your-cc-endpoint.com/v1"
  baseUrl: "https://litellm.airdoc.com",
  // TODO: 填入 API Key
  apiKey: "sk-izta5dZegXu4OoIK11rm0Q",
  // TODO: 填入模型 ID
  model: "modelverse-staff/claude-opus-4-8",
  temperature: 0.7,
  maxTokens: 4000,
  // 默认 5 分钟。生成整篇文章 / 多文章关联的调用会在 api-client 里显式覆盖为更长
  timeoutMs: 300000,
}
