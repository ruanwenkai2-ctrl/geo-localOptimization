export interface GEOConfig {
  nimimaxApiKey: string
  nimimaxBaseUrl: string
  defaultModel: string
}

export const defaultConfig: GEOConfig = {
  nimimaxApiKey: "",
  nimimaxBaseUrl: "https://api.minimaxi.com/v1",
  defaultModel: "MiniMax-M2.5",
}

export const AVAILABLE_MODELS = [
  { value: "MiniMax-M2.5", label: "MiniMax-M2.5 (默认)" },
  { value: "MiniMax-M2.5-highspeed", label: "MiniMax-M2.5-highspeed" },
  { value: "MiniMax-M2.1", label: "MiniMax-M2.1" },
  { value: "abab6.5s-chat", label: "abab6.5s-chat" },
]

export function getConfig(): GEOConfig {
  const stored = localStorage.getItem("geo-config")
  if (stored) {
    try {
      return { ...defaultConfig, ...JSON.parse(stored) }
    } catch {
      return defaultConfig
    }
  }
  return defaultConfig
}

export function saveConfig(config: Partial<GEOConfig>): void {
  const current = getConfig()
  const updated = { ...current, ...config }
  localStorage.setItem("geo-config", JSON.stringify(updated))
}

export function isConfigured(): boolean {
  const config = getConfig()
  return !!config.nimimaxApiKey
}
