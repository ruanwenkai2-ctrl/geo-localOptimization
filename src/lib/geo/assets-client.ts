// 图片资源库前端 client
// 与 knowledge 那边的风格保持一致:单文件里放 类型 + 全部 API 调用
// 图片走后端 /api/assets/*,上传 multipart,其余 JSON
//
// url 字段:
//   - 后端配置了阿里云 OSS 时,返回 CDN 绝对地址(如 https://img10.airdoc.com/geo/asset/...)
//   - 未配置 OSS 时,回退为本地相对路径(/api/assets/:filename)
//   两种都能直接放进 <img src> 或交给大模型抓取,前端无需区分。

export interface AssetImage {
  id: number
  name: string
  filename: string
  url: string
  storage: "oss" | "local"
  ext: string
  sizeBytes: number
  width: number
  height: number
  tags: string
  note: string
  isDeleted: boolean
  createdAt: string
  deletedAt: string | null
}

async function readJson<T>(res: Response): Promise<T> {
  const t = await res.text()
  try {
    return JSON.parse(t) as T
  } catch {
    throw new Error(t || `HTTP ${res.status}`)
  }
}

// 列表(默认过滤掉已删除)
export async function listAssets(opts?: { includeDeleted?: boolean }): Promise<AssetImage[]> {
  const q = opts?.includeDeleted ? "?includeDeleted=1" : ""
  const res = await fetch(`/api/assets${q}`)
  if (!res.ok) throw new Error((await res.text()) || `列表失败: HTTP ${res.status}`)
  const data = await readJson<{ items: AssetImage[] }>(res)
  return data.items || []
}

// 上传单张图片(浏览器 File 对象 + 可选 meta)
export async function uploadAsset(
  file: File,
  meta?: { name?: string; note?: string; tags?: string }
): Promise<AssetImage> {
  const form = new FormData()
  form.append("file", file)
  if (meta?.name) form.append("name", meta.name)
  if (meta?.note) form.append("note", meta.note)
  if (meta?.tags) form.append("tags", meta.tags)
  const res = await fetch("/api/assets", { method: "POST", body: form })
  if (!res.ok) {
    const t = await res.text().catch(() => "")
    throw new Error(t || `上传失败: HTTP ${res.status}`)
  }
  const data = await readJson<{ item: AssetImage }>(res)
  return data.item
}

// 逻辑删除(默认)或硬删
export async function removeAsset(id: number, hard = false): Promise<void> {
  const q = hard ? "?hard=1" : ""
  const res = await fetch(`/api/assets/${id}${q}`, { method: "DELETE" })
  if (!res.ok) throw new Error((await res.text()) || `删除失败: HTTP ${res.status}`)
}

// 恢复已删除
export async function restoreAsset(id: number): Promise<void> {
  const res = await fetch(`/api/assets/${id}/restore`, { method: "POST" })
  if (!res.ok) throw new Error((await res.text()) || `恢复失败: HTTP ${res.status}`)
}
