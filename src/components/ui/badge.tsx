import * as React from "react"
import { cn } from "@/lib/utils"

// 极简 Badge 组件(shadcn 风格),用来给列表 / 卡片打小标签
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "outline" | "secondary" | "success" | "warning" | "danger"
}

const styles: Record<NonNullable<BadgeProps["variant"]>, string> = {
  default: "bg-purple-600 text-white border-transparent",
  secondary: "bg-slate-100 text-slate-700 border-transparent",
  outline: "bg-transparent text-gray-700 border-gray-300",
  success: "bg-green-100 text-green-700 border-green-200",
  warning: "bg-yellow-100 text-yellow-700 border-yellow-200",
  danger: "bg-red-100 text-red-700 border-red-200",
}

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        styles[variant],
        className
      )}
      {...props}
    />
  )
}
