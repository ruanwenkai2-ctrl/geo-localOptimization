// 审核系统的类型 + 状态机(与后端 review.js 保持一致)
// 独立于 GEO 业务,便于将来抽成 skill

export type UserRole = "medical" | "legal" | "pr" | "admin"

export type ArticleStatus =
  | "pending"
  | "medical_approved"
  | "medical_rejected"
  | "legal_approved"
  | "legal_rejected"

export interface AuthUser {
  id: number
  username: string
  displayName: string
  role: UserRole
}

// 文章 block 与 lib/geo 里的 ArticleBlock 保持结构一致(不 import 避免循环)
export type ArticleBlock =
  | { type: "text"; content: string; heading?: string }
  | { type: "image"; imagePrompt: string; alt: string; caption?: string; imageUrl?: string }

export interface Article {
  id: number
  title: string
  summary: string
  contentBlocks: ArticleBlock[]
  currentRevisionId: number | null
  revisionCount: number
  keywords: string
  style: string
  angle: string
  sourceFileIds: number[]
  status: ArticleStatus
  isValid: boolean
  createdBy: string
  createdAt: string
  updatedAt: string
  // 文章知识库状态(SQL LEFT JOIN article_kb 得到)
  kbId: number | null
  kbEnabled: boolean
}

export interface ReviewLog {
  id: number
  reviewer_role: UserRole
  reviewer_name: string
  reviewer_username: string
  stage: "medical" | "legal"
  action: "approve" | "reject" | "revise"
  comment: string
  from_status: ArticleStatus
  to_status: ArticleStatus
  triggered_revision_id: number | null
  created_at: string
}

export interface RevisionSummary {
  id: number
  revisionNo: number
  reason: "initial" | "ai_revise" | "manual_edit"
  reasonComment: string
  createdBy: string
  createdByUserId: number | null
  createdByName: string | null
  createdAt: string
}

export interface RevisionDetail extends RevisionSummary {
  title: string
  summary: string
  contentBlocks: ArticleBlock[]
}

export interface ArticleDetail {
  article: Article
  actions: Array<"approve" | "reject">
  reviews: ReviewLog[]
  revisions: RevisionSummary[]
}

// 时间线事件(create/revision/review 三类合并)
export type TimelineEvent =
  | {
      kind: "create"
      at: string
      title: string
      detail: string
      payload: { title: string }
    }
  | {
      kind: "revision"
      at: string
      title: string
      detail: string
      payload: {
        revisionId: number
        revisionNo: number
        reason: "initial" | "ai_revise" | "manual_edit"
        reasonComment: string
      }
    }
  | {
      kind: "review"
      at: string
      title: string
      detail: string
      payload: {
        reviewId: number
        stage: "medical" | "legal"
        action: "approve" | "reject" | "revise"
        comment: string
        fromStatus: ArticleStatus
        toStatus: ArticleStatus
        triggeredRevisionId: number | null
      }
    }

// UI 展示用的中文标签
export const STATUS_LABELS: Record<ArticleStatus, string> = {
  pending: "待审核",
  medical_approved: "一审通过",
  medical_rejected: "一审拒绝",
  legal_approved: "二审通过(有效)",
  legal_rejected: "二审拒绝",
}

export const STATUS_STYLES: Record<ArticleStatus, string> = {
  pending: "bg-yellow-100 text-yellow-800 border-yellow-300",
  medical_approved: "bg-blue-100 text-blue-800 border-blue-300",
  medical_rejected: "bg-red-100 text-red-800 border-red-300",
  legal_approved: "bg-green-100 text-green-800 border-green-300",
  legal_rejected: "bg-red-100 text-red-800 border-red-300",
}

export const ROLE_LABELS: Record<UserRole, string> = {
  medical: "医学审核",
  legal: "法务审核",
  pr: "PR 只读",
  admin: "管理员",
}
