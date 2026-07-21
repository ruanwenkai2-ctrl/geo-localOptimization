"use client"

import * as React from "react"
import { Link, useLocation } from "react-router-dom"
import {
  Home,
  Zap,
  PenLine,
  Radar,
  BookMarked,
  Trash2,
  ExternalLink,
  Images,
} from "lucide-react"

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
  group?: string
  // 是否用"以此前缀开头"匹配 active(比如 /article-kb/trash 也算 /article-kb 分组)
  matchPrefix?: string
}

const NAV: NavItem[] = [
  { to: "/", label: "首页", icon: <Home className="w-4 h-4" />, group: "总览" },
  // 「GEO 工具集 (/geo)」与首页内容重合,暂隐藏
  // { to: "/geo", label: "GEO 工具集", icon: <Sparkles className="w-4 h-4" />, group: "总览" },

  { to: "/geo-optimizer", label: "GEO 智能优化器", icon: <Zap className="w-4 h-4" />, group: "内容生产" },
  { to: "/geo-writer", label: "GEO 文章生成器", icon: <PenLine className="w-4 h-4" />, group: "内容生产" },

  {
    to: "/article-kb",
    label: "文章知识库",
    icon: <BookMarked className="w-4 h-4" />,
    group: "内容资产",
    matchPrefix: "/article-kb",
  },
  {
    to: "/asset-library",
    label: "图片资源库",
    icon: <Images className="w-4 h-4" />,
    group: "内容资产",
  },
  {
    to: "/article-kb/trash",
    label: "垃圾桶",
    icon: <Trash2 className="w-4 h-4" />,
    group: "内容资产",
  },

  { to: "/geo-monitor", label: "GEO 监测看板", icon: <Radar className="w-4 h-4" />, group: "数据分析" },
  // 「优化记录 (/geo-dashboard)」目前是 mock 数据,等真实数据接入后再打开
  // { to: "/geo-dashboard", label: "优化记录", icon: <BarChart3 className="w-4 h-4" />, group: "数据分析" },
  { to: "/geo-example", label: "示例工作流", icon: <ExternalLink className="w-4 h-4" />, group: "帮助" },
]

function isActive(pathname: string, item: NavItem): boolean {
  if (item.matchPrefix) {
    // 「文章知识库」自己在垃圾桶页时不高亮,只在正好 /article-kb 时高亮
    return pathname === item.to
  }
  return pathname === item.to
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation()

  // 按 group 归类
  const groups: Record<string, NavItem[]> = {}
  for (const item of NAV) {
    const g = item.group || "其它"
    if (!groups[g]) groups[g] = []
    groups[g].push(item)
  }

  return (
    <div className="min-h-screen flex bg-slate-50">
      <aside className="w-56 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen overflow-y-auto flex flex-col">
        <div className="px-4 py-4 border-b flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center text-white text-sm font-bold">
            G
          </div>
          <div>
            <div className="text-sm font-bold text-gray-900">GEO Toolkit</div>
            <div className="text-xs text-gray-500">Airdoc · v1</div>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-4">
          {Object.entries(groups).map(([group, items]) => (
            <div key={group}>
              <div className="text-[11px] text-gray-400 uppercase tracking-wider px-2 mb-1">
                {group}
              </div>
              <div className="space-y-0.5">
                {items.map((it) => {
                  const active = isActive(pathname, it)
                  return (
                    <Link
                      key={it.to}
                      to={it.to}
                      className={`flex items-center gap-2 px-2 py-1.5 rounded-md text-sm transition-colors ${
                        active
                          ? "bg-purple-100 text-purple-700 font-medium"
                          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                      }`}
                    >
                      {it.icon}
                      <span className="truncate">{it.label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="p-3 border-t text-xs text-gray-400 space-y-1">
          <div>审核系统入口独立于此菜单</div>
          <Link
            to="/review"
            className="inline-flex items-center gap-1 text-purple-600 hover:underline"
          >
            → /review
            <ExternalLink className="w-3 h-3" />
          </Link>
        </div>
      </aside>

      {/* 主内容;子页面自带 min-h-screen 的话此处不再叠加 */}
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}
