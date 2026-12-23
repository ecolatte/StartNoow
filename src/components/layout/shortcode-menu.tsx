"use client"

/**
 * ShortcodeMenu 组件
 *
 * 支持快捷引用：
 * - t1, t2, t3... 引用任务
 * - p1, p2, p3... 引用项目
 * - d1, d2, d3... 引用文档
 */

import * as React from "react"
import { Loader2, FileText, FolderKanban, CheckSquare } from "lucide-react"
import { cn } from "@/lib/utils"
import type { MentionEntity } from "@/lib/ai/mentions"

// 快捷码类型
type ShortcodeType = 't' | 'p' | 'd'

// 快捷码配置
const SHORTCODE_CONFIG = {
  t: {
    label: '任务',
    icon: CheckSquare,
    color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/30',
    type: 'task' as const
  },
  p: {
    label: '项目',
    icon: FolderKanban,
    color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/30',
    type: 'project' as const
  },
  d: {
    label: '文档',
    icon: FileText,
    color: 'text-purple-600 bg-purple-50 dark:bg-purple-950/30',
    type: 'document' as const
  }
} as const

interface ShortcodeMenuProps {
  /** 快捷码类型 (t/p/d) */
  shortcodeType: ShortcodeType
  /** 搜索的编号 */
  number: string
  /** 选择实体回调 */
  onSelect: (entity: MentionEntity) => void
  /** 关闭菜单回调 */
  onClose: () => void
  /** 当前选中索引 */
  selectedIndex: number
  /** 更新选中索引 */
  onSelectedIndexChange: (index: number) => void
  /** 菜单位置 */
  position?: { top: number; left: number }
  /** 工作区 ID */
  workspaceId?: string
}

export function ShortcodeMenu({
  shortcodeType,
  number,
  onSelect,
  onClose,
  selectedIndex,
  onSelectedIndexChange,
  position,
  workspaceId
}: ShortcodeMenuProps) {
  const [results, setResults] = React.useState<MentionEntity[]>([])
  const [isLoading, setIsLoading] = React.useState(false)

  const config = SHORTCODE_CONFIG[shortcodeType]
  const Icon = config.icon

  // 搜索实体
  React.useEffect(() => {
    if (!workspaceId || !number) {
      console.log('⚠️ 快捷码搜索跳过:', { workspaceId, number })
      setResults([])
      return
    }

    const searchEntities = async () => {
      setIsLoading(true)
      console.log('🔍 开始搜索快捷码:', { workspaceId, type: config.type, number })
      try {
        const url = `/api/shortcode-search?workspaceId=${workspaceId}&type=${config.type}&number=${number}`
        console.log('📡 请求 URL:', url)
        const response = await fetch(url)
        console.log('📥 响应状态:', response.status, response.statusText)
        if (response.ok) {
          const data = await response.json()
          console.log('✅ 搜索结果:', data)
          setResults(data.results || [])
        } else {
          console.error('❌ 搜索失败:', response.status)
          setResults([])
        }
      } catch (error) {
        console.error('❌ 快捷码搜索错误:', error)
        setResults([])
      } finally {
        setIsLoading(false)
      }
    }

    searchEntities()
  }, [workspaceId, shortcodeType, number, config.type])

  // 确保选中索引在有效范围内
  React.useEffect(() => {
    if (results.length > 0 && selectedIndex >= results.length) {
      onSelectedIndexChange(0)
    }
  }, [results.length, selectedIndex, onSelectedIndexChange])

  // 加载状态
  if (isLoading && results.length === 0) {
    return (
      <ShortcodeMenuContainer position={position}>
        <div className="p-3 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>搜索中...</span>
        </div>
      </ShortcodeMenuContainer>
    )
  }

  // 无结果
  if (!isLoading && results.length === 0) {
    return (
      <ShortcodeMenuContainer position={position}>
        <div className="p-3 text-center text-sm text-muted-foreground">
          未找到 {shortcodeType}{number}
        </div>
      </ShortcodeMenuContainer>
    )
  }

  return (
    <ShortcodeMenuContainer position={position}>
      <div className="py-1">
        {/* 分组标题 */}
        <div className="px-3 py-1.5 text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
          {config.label}
        </div>

        {/* 实体列表 */}
        {results.map((entity, idx) => {
          const isSelected = idx === selectedIndex

          return (
            <button
              key={entity.id}
              type="button"
              data-shortcode-index={idx}
              onClick={() => onSelect(entity)}
              onMouseEnter={() => onSelectedIndexChange(idx)}
              className={cn(
                "w-full flex items-center gap-2.5 px-3 py-2 text-left",
                "transition-colors",
                isSelected
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent/50"
              )}
            >
              {/* 图标 */}
              <div className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-md",
                config.color
              )}>
                <Icon className="h-3.5 w-3.5" />
              </div>

              {/* 内容 */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">
                  {entity.name}
                </p>
                {entity.description && (
                  <p className="text-xs text-muted-foreground truncate">
                    {entity.description}
                  </p>
                )}
              </div>

              {/* 编号标签 */}
              <span className={cn(
                "text-[10px] px-1.5 py-0.5 rounded font-mono",
                config.color
              )}>
                {entity.icon}
              </span>
            </button>
          )
        })}
      </div>

      {/* 底部提示 */}
      <div className="px-3 py-1.5 border-t border-border/40 bg-muted/30">
        <p className="text-[10px] text-muted-foreground">
          <kbd className="px-1 py-0.5 rounded bg-muted text-[9px] font-mono">↑↓</kbd>
          {' 导航 · '}
          <kbd className="px-1 py-0.5 rounded bg-muted text-[9px] font-mono">Enter</kbd>
          {' 选择 · '}
          <kbd className="px-1 py-0.5 rounded bg-muted text-[9px] font-mono">Esc</kbd>
          {' 关闭'}
        </p>
      </div>
    </ShortcodeMenuContainer>
  )
}

// 菜单容器
function ShortcodeMenuContainer({
  children,
  position
}: {
  children: React.ReactNode
  position?: { top: number; left: number }
}) {
  return (
    <div
      className={cn(
        "absolute z-50 w-72",
        "rounded-lg border border-border/60 bg-popover shadow-lg",
        "overflow-hidden"
      )}
      style={position ? {
        top: position.top,
        left: position.left
      } : {
        bottom: '100%',
        left: 0,
        marginBottom: '8px'
      }}
    >
      {children}
    </div>
  )
}

/**
 * 检测输入中的快捷码触发
 * 支持: t1, t2, p1, p2, d1, d2 等格式
 */
export function detectShortcodeTrigger(text: string, cursorPosition: number): {
  isTriggered: boolean
  shortcodeType: ShortcodeType | null
  number: string
  startIndex: number
} {
  // 从光标位置往前找
  const beforeCursor = text.slice(0, cursorPosition)

  // 匹配 t/p/d 后跟数字的模式
  const match = beforeCursor.match(/(?:^|\s)([tpd])(\d*)$/)

  if (!match) {
    return { isTriggered: false, shortcodeType: null, number: '', startIndex: -1 }
  }

  const shortcodeType = match[1] as ShortcodeType
  const number = match[2]
  const startIndex = beforeCursor.length - match[0].length + (match[0].startsWith(' ') ? 1 : 0)

  return {
    isTriggered: true,
    shortcodeType,
    number,
    startIndex
  }
}

/**
 * 将选中的实体插入到文本中
 */
export function insertShortcode(
  text: string,
  cursorPosition: number,
  entity: MentionEntity,
  startIndex: number
): {
  newText: string
  newCursorPosition: number
} {
  // 插入格式: @Name
  const mentionText = `@${entity.name}`
  const beforeShortcode = text.slice(0, startIndex)
  const afterCursor = text.slice(cursorPosition)

  const newText = beforeShortcode + mentionText + ' ' + afterCursor
  const newCursorPosition = beforeShortcode.length + mentionText.length + 1

  return { newText, newCursorPosition }
}
