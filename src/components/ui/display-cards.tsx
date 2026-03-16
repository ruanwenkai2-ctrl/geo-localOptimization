import * as React from "react"
import { cn } from "@/lib/utils"

export interface DisplayCardProps {
  icon?: React.ReactNode
  title: string
  description?: string
  date?: string
  iconClassName?: string
  titleClassName?: string
  className?: string
}

export interface DisplayCardsProps {
  cards: DisplayCardProps[]
}

function DisplayCards({ cards }: DisplayCardsProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-4 w-full h-[400px]",
        "[grid-template-areas:stack]"
      )}
    >
      {cards.map((card, index) => (
        <div
          key={index}
          className={cn(
            "relative w-full h-full min-h-[300px] rounded-xl border border-border bg-background p-6 flex flex-col justify-between transition-all duration-500",
            card.className
          )}
        >
          <div className="flex items-center justify-between">
            <div className={cn("flex items-center gap-2", card.iconClassName)}>
              {card.icon}
              <span className={cn("text-sm font-medium", card.titleClassName)}>
                {card.title}
              </span>
            </div>
            {card.date && (
              <span className="text-xs text-muted-foreground">{card.date}</span>
            )}
          </div>
          
          {card.description && (
            <div>
              <p className="text-sm text-muted-foreground">
                {card.description}
              </p>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export { DisplayCards }
