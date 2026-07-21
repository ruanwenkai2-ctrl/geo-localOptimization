import * as React from "react"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

export interface NeonButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  color?: "blue" | "pink" | "green" | "purple" | "orange" | "red"
  variant?: "default" | "outline"
  loading?: boolean
}

const NeonButton = React.forwardRef<HTMLButtonElement, NeonButtonProps>(
  ({ className, color = "blue", variant = "default", loading = false, disabled, children, ...props }, ref) => {
    const colorStyles = {
      blue: {
        bg: "bg-blue-500/10",
        border: "border-blue-500/50",
        text: "text-blue-400",
        glow: "hover:shadow-[0_0_20px_rgba(59,130,246,0.5)]",
        shadow: "shadow-[0_0_10px_rgba(59,130,246,0.3)]",
        shadowHover: "hover:shadow-[0_0_20px_rgba(59,130,246,0.6)]",
      },
      pink: {
        bg: "bg-pink-500/10",
        border: "border-pink-500/50",
        text: "text-pink-400",
        glow: "hover:shadow-[0_0_20px_rgba(236,72,153,0.5)]",
        shadow: "shadow-[0_0_10px_rgba(236,72,153,0.3)]",
        shadowHover: "hover:shadow-[0_0_20px_rgba(236,72,153,0.6)]",
      },
      green: {
        bg: "bg-green-500/10",
        border: "border-green-500/50",
        text: "text-green-400",
        glow: "hover:shadow-[0_0_20px_rgba(34,197,94,0.5)]",
        shadow: "shadow-[0_0_10px_rgba(34,197,94,0.3)]",
        shadowHover: "hover:shadow-[0_0_20px_rgba(34,197,94,0.6)]",
      },
      purple: {
        bg: "bg-purple-500/10",
        border: "border-purple-500/50",
        text: "text-purple-400",
        glow: "hover:shadow-[0_0_20px_rgba(168,85,247,0.5)]",
        shadow: "shadow-[0_0_10px_rgba(168,85,247,0.3)]",
        shadowHover: "hover:shadow-[0_0_20px_rgba(168,85,247,0.6)]",
      },
      orange: {
        bg: "bg-orange-500/10",
        border: "border-orange-500/50",
        text: "text-orange-400",
        glow: "hover:shadow-[0_0_20px_rgba(249,115,22,0.5)]",
        shadow: "shadow-[0_0_10px_rgba(249,115,22,0.3)]",
        shadowHover: "hover:shadow-[0_0_20px_rgba(249,115,22,0.6)]",
      },
      red: {
        bg: "bg-red-500/10",
        border: "border-red-500/50",
        text: "text-red-400",
        glow: "hover:shadow-[0_0_20px_rgba(239,68,68,0.5)]",
        shadow: "shadow-[0_0_10px_rgba(239,68,68,0.3)]",
        shadowHover: "hover:shadow-[0_0_20px_rgba(239,68,68,0.6)]",
      },
    }

    const style = colorStyles[color]
    const isOutline = variant === "outline"

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(
          "relative inline-flex items-center justify-center px-6 py-3 text-sm font-medium transition-all duration-300",
          "border rounded-lg uppercase tracking-wider",
          "hover:translate-y-[-2px]",
          "disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0",
          isOutline ? "bg-transparent" : style.bg,
          style.border,
          style.text,
          isOutline ? "" : style.shadow,
          isOutline ? "" : style.shadowHover,
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
        {children}
      </button>
    )
  }
)
NeonButton.displayName = "NeonButton"

export { NeonButton }
