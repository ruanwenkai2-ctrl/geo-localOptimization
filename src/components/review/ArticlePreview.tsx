import * as React from "react"
import { ImageIcon } from "lucide-react"
import type { ArticleBlock } from "@/lib/review/types"

// 文章 blocks 预览:文本 + 图片占位
// 图片没有真实资源,只显示 imagePrompt / alt / caption 作为占位卡
export interface ArticlePreviewProps {
  title: string
  summary?: string
  blocks: ArticleBlock[]
  className?: string
}

export function ArticlePreview({ title, summary, blocks, className }: ArticlePreviewProps) {
  return (
    <article className={`prose prose-slate max-w-none ${className || ""}`}>
      <h1 className="text-2xl md:text-3xl font-bold text-gray-900 mb-4">{title}</h1>
      {summary && (
        <div className="p-4 mb-6 bg-blue-50 border-l-4 border-blue-400 text-sm text-blue-900 rounded">
          <strong>TL;DR: </strong>
          {summary}
        </div>
      )}
      <div className="space-y-6">
        {blocks.map((b, i) => (
          <BlockRenderer key={i} block={b} index={i} />
        ))}
      </div>
    </article>
  )
}

function BlockRenderer({ block, index }: { block: ArticleBlock; index: number }) {
  if (block.type === "text") {
    return (
      <section>
        {block.heading && (
          <h2 className="text-lg md:text-xl font-semibold text-gray-900 mb-2">
            {block.heading}
          </h2>
        )}
        <div className="text-gray-800 leading-relaxed whitespace-pre-wrap">{block.content}</div>
      </section>
    )
  }
  // 图片:有 imageUrl 渲染真实图,否则显示"待生图"占位卡(prompt 保留)
  if (block.imageUrl) {
    return (
      <figure className="my-2">
        <img
          src={block.imageUrl}
          alt={block.alt || `image ${index}`}
          className="w-full rounded-lg border border-gray-200 shadow-sm"
          loading="lazy"
        />
        {block.caption && (
          <figcaption className="text-xs text-gray-500 mt-2 text-center italic">
            {block.caption}
          </figcaption>
        )}
      </figure>
    )
  }
  return (
    <figure className="border-2 border-dashed border-purple-300 bg-gradient-to-br from-purple-50 to-blue-50 rounded-lg p-6 text-center">
      <ImageIcon className="w-10 h-10 mx-auto text-purple-400 mb-2" />
      <div className="text-xs text-purple-600 mb-1 font-mono">
        image #{index} · alt: {block.alt || "(未填写)"} · 待接入生图模型
      </div>
      <div className="text-sm text-gray-700 italic mb-2">配图提示:{block.imagePrompt}</div>
      {block.caption && (
        <figcaption className="text-xs text-gray-500 mt-2">{block.caption}</figcaption>
      )}
    </figure>
  )
}
