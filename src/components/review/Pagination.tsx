import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"

// 简单分页组件:上一页 / 页码 / 下一页 + 总数
export interface PaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  className?: string
}

export function Pagination({ page, pageSize, total, onPageChange, className }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const canPrev = page > 1
  const canNext = page < totalPages
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)

  // 页码窗口:最多显示 5 个,当前页尽量居中
  const window: number[] = []
  const half = 2
  let start = Math.max(1, page - half)
  let end = Math.min(totalPages, start + half * 2)
  start = Math.max(1, end - half * 2)
  for (let p = start; p <= end; p++) window.push(p)

  return (
    <div className={`flex items-center justify-between flex-wrap gap-3 ${className || ""}`}>
      <div className="text-xs text-gray-500">
        {total === 0 ? "共 0 条" : `第 ${from}-${to} 条 / 共 ${total} 条`}
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page - 1)}
          disabled={!canPrev}
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
        {start > 1 && (
          <>
            <PageBtn page={1} active={false} onClick={onPageChange} />
            {start > 2 && <span className="px-1 text-xs text-gray-400">...</span>}
          </>
        )}
        {window.map((p) => (
          <PageBtn key={p} page={p} active={p === page} onClick={onPageChange} />
        ))}
        {end < totalPages && (
          <>
            {end < totalPages - 1 && <span className="px-1 text-xs text-gray-400">...</span>}
            <PageBtn page={totalPages} active={false} onClick={onPageChange} />
          </>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(page + 1)}
          disabled={!canNext}
        >
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  )
}

function PageBtn({
  page,
  active,
  onClick,
}: {
  page: number
  active: boolean
  onClick: (p: number) => void
}) {
  return (
    <button
      onClick={() => onClick(page)}
      className={`min-w-[32px] h-8 px-2 rounded text-sm border transition ${
        active
          ? "bg-purple-600 text-white border-purple-600"
          : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
      }`}
    >
      {page}
    </button>
  )
}
