import { CC_CONFIG } from "./cc-config"

// 运行时配置（与 cc-config.ts 中的默认值合并后使用）
// 字段命名以 cc* 为前缀，向通用 CC 调用收敛，
// 移除了原 MiniMax 专属命名（nimimax*）。
export interface GEOConfig {
  ccBaseUrl: string
  ccApiKey: string
  ccModel: string
}

const STORAGE_KEY = "geo-config"

function getDefaults(): GEOConfig {
  return {
    ccBaseUrl: CC_CONFIG.baseUrl,
    ccApiKey: CC_CONFIG.apiKey,
    ccModel: CC_CONFIG.model,
  }
}

export function getConfig(): GEOConfig {
  const defaults = getDefaults()
  if (typeof localStorage === "undefined") return defaults
  const stored = localStorage.getItem(STORAGE_KEY)
  if (!stored) return defaults
  try {
    const parsed = JSON.parse(stored) as Partial<GEOConfig>
    // 仅用 localStorage 中"非空字符串"覆盖默认值,避免空串把已配置的 cc-config 抹掉
    const overrides: Partial<GEOConfig> = {}
    for (const key of Object.keys(defaults) as Array<keyof GEOConfig>) {
      const v = parsed[key]
      if (typeof v === "string" && v.trim()) overrides[key] = v
    }
    return { ...defaults, ...overrides }
  } catch {
    return defaults
  }
}

export function saveConfig(config: Partial<GEOConfig>): void {
  if (typeof localStorage === "undefined") return
  const current = getConfig()
  const updated = { ...current, ...config }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
}

export function isConfigured(): boolean {
  const config = getConfig()
  return Boolean(config.ccBaseUrl && config.ccApiKey && config.ccModel)
}
