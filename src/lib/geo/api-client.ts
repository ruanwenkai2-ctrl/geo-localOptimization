import { getConfig } from "./config"
import { SYSTEM_PROMPT, buildUserPrompt, type PromptContext } from "./prompts"

interface NimimaxMessage {
  role: "system" | "user"
  content: string
}

interface NimimaxRequest {
  model: string
  messages: NimimaxMessage[]
  temperature?: number
  max_tokens?: number
}

interface NimimaxChoice {
  index: number
  message: {
    role: string
    content: string
  }
}

interface NimimaxResponse {
  id: string
  object: string
  created: number
  model: string
  choices: NimimaxChoice[]
  usage?: {
    prompt_tokens: number
    completion_tokens: number
    total_tokens: number
  }
}

export interface OptimizeResult {
  optimizedTitle: string
  optimizedContent: string
  changes: string[]
  seoSuggestions: string[]
}

const API_ENDPOINTS = [
  "https://api.minimaxi.com/v1",
]

async function findWorkingEndpoint(apiKey: string): Promise<string | null> {
  for (const baseUrl of API_ENDPOINTS) {
    try {
      const response = await fetch(`${baseUrl}/models`, {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
        },
      })
      if (response.ok) {
        return baseUrl
      }
    } catch {
      continue
    }
  }
  return null
}

async function callNimimax(prompt: string): Promise<string> {
  const config = getConfig()
  
  if (!config.nimimaxApiKey) {
    throw new Error("请先配置 Minimax API Key")
  }

  const endpoints = [
    config.nimimaxBaseUrl || "https://api.minimaxi.com/v1",
    "https://api.minimaxi.com/v1",
  ]
  
  let lastError = ""
  
  for (const baseUrl of endpoints) {
    try {
      const requestBody: NimimaxRequest = {
        model: config.defaultModel,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        temperature: 0.7,
        max_tokens: 4000,
      }

      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${config.nimimaxApiKey}`,
        },
        body: JSON.stringify(requestBody),
      })

      if (!response.ok) {
        const errorText = await response.text()
        lastError = `${response.status} - ${errorText}`
        continue
      }

      const data: NimimaxResponse = await response.json()
      
      if (!data.choices || data.choices.length === 0) {
        throw new Error("API 返回为空")
      }

      return data.choices[0].message.content
    } catch (err) {
      lastError = err instanceof Error ? err.message : "未知错误"
      continue
    }
  }
  
  throw new Error(`API 调用失败: ${lastError}`)
}

function parseResponse(content: string): OptimizeResult {
  const jsonMatch = content.match(/\{[\s\S]*\}/)
  
  if (!jsonMatch) {
    throw new Error("无法解析 API 返回的内容")
  }

  try {
    const parsed = JSON.parse(jsonMatch[0])
    return {
      optimizedTitle: parsed.optimizedTitle || "",
      optimizedContent: parsed.optimizedContent || "",
      changes: parsed.changes || [],
      seoSuggestions: parsed.seoSuggestions || [],
    }
  } catch {
    throw new Error("JSON 解析失败")
  }
}

export async function optimizeWithAI(context: PromptContext): Promise<OptimizeResult> {
  const prompt = buildUserPrompt(context)
  const response = await callNimimax(prompt)
  return parseResponse(response)
}

export async function testApiConnection(): Promise<{ success: boolean; message: string }> {
  const config = getConfig()
  
  if (!config.nimimaxApiKey) {
    return { success: false, message: "请先配置 API Key" }
  }

  const endpoints = [
    config.nimimaxBaseUrl || "https://api.minimaxi.com/v1",
    "https://api.minimaxi.com/v1",
  ]
  
  for (const baseUrl of endpoints) {
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${config.nimimaxApiKey}`,
        },
        body: JSON.stringify({
          model: config.defaultModel || "MiniMax-M2.5",
          messages: [{ role: "user", content: "Hi" }],
          max_tokens: 10,
        }),
      })
      
      if (response.ok) {
        saveConfig({ nimimaxBaseUrl: baseUrl })
        return { success: true, message: "连接成功" }
      }
      
      const errorText = await response.text()
      console.log("API Error:", response.status, errorText)
    } catch (err) {
      console.log("API Catch Error:", err)
      continue
    }
  }
  
  return { success: false, message: "无法连接到 API，请检查 API Key 是否正确" }
}

function saveConfig(config: { nimimaxBaseUrl?: string }): void {
  const current = getConfig()
  const updated = { ...current, ...config }
  localStorage.setItem("geo-config", JSON.stringify(updated))
}
