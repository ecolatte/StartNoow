'use client'

import * as React from 'react'
import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
  FolderKanban,
  Plus,
  MoreHorizontal,
  User,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatProjectCode, getAvatarInitials } from '@/lib/identifier'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { ProjectStatus } from '@prisma/client'
import { preloadProjectData } from '@/hooks/use-project-data'
import { useElementWidth } from '@/hooks/use-element-width'
import { ProjectStatusSelector } from './project-status-selector'

export { PROJECT_STATUS_CONFIG } from './project-status-selector'

export interface ProjectListItem {
  id: string
  number?: number | null
  name: string
  icon: string | null
  color: string | null
  status: ProjectStatus
  startDate: Date | null
  endDate: Date | null
  lead: {
    id: string
    name: string | null
    avatarUrl: string | null
  } | null
  _count: {
    tasks: number
  }
  progress: number // 0-100
}

interface LinearProjectListProps {
  projects: ProjectListItem[]
  onProjectClick?: (project: ProjectListItem) => void
  onCreateProject?: () => void
  onStatusChange?: (projectId: string, status: ProjectStatus) => void
  onDelete?: (project: ProjectListItem) => void
}

export function LinearProjectList({
  projects,
  onProjectClick,
  onCreateProject,
  onStatusChange,
  onDelete,
}: LinearProjectListProps) {
  const listRef = React.useRef<HTMLDivElement>(null)
  const listWidth = useElementWidth(listRef)
  const showStatus = listWidth === 0 || listWidth >= 560
  const showLead = listWidth === 0 || listWidth >= 700
  const showDates = listWidth === 0 || listWidth >= 840
  const showProgress = listWidth === 0 || listWidth >= 980

  if (projects.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <FolderKanban className="h-12 w-12 text-muted-foreground/50 mb-4" />
        <h3 className="text-lg font-medium mb-2">暂无项目</h3>
        <p className="text-sm text-muted-foreground mb-4">
          新建一个项目来组织你的任务
        </p>
        {onCreateProject && (
          <Button onClick={onCreateProject}>
            <Plus className="h-4 w-4 mr-2" />
            新建项目
          </Button>
        )}
      </div>
    )
  }

  return (
    <div ref={listRef} className="space-y-0 min-w-0">
      {/* 列表头 */}
      <div className="flex min-w-0 items-center gap-3 pl-4 pr-3 py-2 text-xs font-medium text-muted-foreground border-b border-border/40 sm:gap-4 sm:pl-6 sm:pr-6 xl:gap-5 xl:pl-9 xl:pr-12">
        <div className="flex-1 min-w-0">项目名称</div>
        {showStatus && <div className="w-[100px] pr-1 text-left">状态</div>}
        {showProgress && <div className="w-[90px] pr-1 text-left">进度</div>}
        {showLead && <div className="w-[60px] text-center">负责人</div>}
        {showDates && <div className="w-[160px] pr-2 text-center">日期</div>}
        <div className="w-8" />
      </div>

      {/* 项目列表 */}
      {projects.map((project) => (
        <ProjectRow
          key={project.id}
          project={project}
          listWidth={listWidth}
          onClick={() => onProjectClick?.(project)}
          onStatusChange={onStatusChange}
          onDelete={() => onDelete?.(project)}
        />
      ))}

    </div>
  )
}

function ProjectRow({
  project,
  listWidth,
  onClick,
  onStatusChange,
  onDelete,
}: {
  project: ProjectListItem
  listWidth: number
  onClick?: () => void
  onStatusChange?: (projectId: string, status: ProjectStatus) => void
  onDelete?: () => void
}) {
  const projectCode = formatProjectCode(project.number)
  const [overflowOpen, setOverflowOpen] = React.useState(false)
  const showCode = listWidth === 0 || listWidth >= 620
  const showStatus = listWidth === 0 || listWidth >= 560
  const showLead = listWidth === 0 || listWidth >= 700
  const showDates = listWidth === 0 || listWidth >= 840
  const showProgress = listWidth === 0 || listWidth >= 980
  const hasOverflowMeta =
    !showCode ||
    !showStatus ||
    !showLead ||
    !showDates ||
    !showProgress
  const dateText = (() => {
    if (!project.startDate && !project.endDate) return '-'
    const start = project.startDate ? format(new Date(project.startDate), 'M/d', { locale: zhCN }) : '...'
    const end = project.endDate ? format(new Date(project.endDate), 'M/d', { locale: zhCN }) : '...'
    return `${start} - ${end}`
  })()

  // Preload project data on hover for instant navigation
  const handleMouseEnter = React.useCallback(() => {
    preloadProjectData(project.id)
  }, [project.id])

  return (
    <div
      onClick={onClick}
      onMouseEnter={handleMouseEnter}
      className={cn(
        'group flex min-w-0 items-center gap-3 pl-4 pr-3 h-12 sm:gap-4 sm:pl-6 sm:pr-6 xl:gap-5 xl:pl-9 xl:pr-12',
        'hover:bg-muted/50 cursor-pointer transition-colors'
      )}
    >
      {/* 项目名称 */}
      <div
        className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"
        style={listWidth >= 360 ? { minWidth: '16em' } : undefined}
      >
        {/* 图标 */}
        <div
          className="flex items-center justify-center w-6 h-6 rounded text-sm shrink-0"
          style={{ backgroundColor: `${project.color || '#3B82F6'}20` }}
        >
          <FolderKanban
            className="w-3.5 h-3.5"
            style={{ color: project.color || '#3B82F6' }}
          />
        </div>
        {showCode && projectCode ? (
          <span className="text-xs font-mono text-muted-foreground shrink-0 w-9">
            {projectCode}
          </span>
        ) : null}
        <span className="min-w-0 truncate font-medium">{project.name}</span>
      </div>

      {/* 状态 */}
      {showStatus && (
      <div className="w-[100px] pr-1 flex items-center">
        <ProjectStatusSelector
          value={project.status}
          onChange={(status) => onStatusChange?.(project.id, status)}
          disabled={!onStatusChange}
          size="sm"
          className="w-full px-2"
        />
      </div>
      )}

      {/* 进度 */}
      {showProgress && (
      <div className="w-[90px] pr-1 flex items-center gap-2 justify-end">
        <Progress value={project.progress} className="h-1.5 flex-1 hidden xl:block" />
        <span className="text-xs text-muted-foreground w-8 text-right">
          {project.progress}%
        </span>
      </div>
      )}

      {/* 负责人 (只读) */}
      {showLead && (
      <div className="w-[60px] flex justify-center">
        {project.lead ? (
          <Avatar className="h-6 w-6">
            <AvatarImage src={project.lead.avatarUrl || undefined} />
            <AvatarFallback className="text-[10px]">
              {getAvatarInitials(project.lead.name)}
            </AvatarFallback>
          </Avatar>
        ) : (
          <div className="h-6 w-6 rounded-full border-2 border-dashed border-muted-foreground/30 flex items-center justify-center">
            <User className="h-3 w-3 text-muted-foreground/50" />
          </div>
        )}
      </div>
      )}

      {/* 日期 */}
      {showDates && (
      <div className="w-[160px] pr-2 text-center text-xs text-foreground font-medium">
        {dateText}
      </div>
      )}

      {/* 更多操作 */}
      <div className="w-8">
        <Popover open={overflowOpen} onOpenChange={setOverflowOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                'h-6 w-6',
                hasOverflowMeta ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              )}
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 p-3" onClick={(e) => e.stopPropagation()}>
            <div className="space-y-3">
              {!showCode && projectCode && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">项目编号</span>
                  <span className="font-mono text-foreground">{projectCode}</span>
                </div>
              )}

              {!showStatus && (
                <div className="flex items-center justify-between gap-3">
                  <span className="shrink-0 text-sm text-muted-foreground">状态</span>
                  <ProjectStatusSelector
                    value={project.status}
                    onChange={(status) => onStatusChange?.(project.id, status)}
                    disabled={!onStatusChange}
                    size="sm"
                    className="px-2"
                  />
                </div>
              )}

              {!showProgress && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">进度</span>
                    <span>{project.progress}%</span>
                  </div>
                  <Progress value={project.progress} className="h-1.5 w-full" />
                </div>
              )}

              {!showLead && (
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="shrink-0 text-muted-foreground">负责人</span>
                  <div className="flex min-w-0 items-center gap-2">
                    {project.lead ? (
                      <Avatar className="h-6 w-6 shrink-0">
                        <AvatarImage src={project.lead.avatarUrl || undefined} />
                        <AvatarFallback className="text-[10px]">
                          {getAvatarInitials(project.lead.name)}
                        </AvatarFallback>
                      </Avatar>
                    ) : (
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-muted-foreground/30">
                        <User className="h-3 w-3 text-muted-foreground/50" />
                      </div>
                    )}
                    <span className="truncate">
                      {project.lead?.name || '未指派'}
                    </span>
                  </div>
                </div>
              )}

              {!showDates && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">日期</span>
                  <span>{dateText}</span>
                </div>
              )}

              <div className={cn('space-y-1', hasOverflowMeta && 'border-t pt-2')}>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-full justify-start px-2 text-sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    setOverflowOpen(false)
                    onClick?.()
                  }}
                >
                  打开项目
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 w-full justify-start px-2 text-sm text-destructive hover:text-destructive"
                  onClick={(e) => {
                    e.stopPropagation()
                    setOverflowOpen(false)
                    onDelete?.()
                  }}
                >
                  <div className="mr-2 flex h-4 w-4 items-center justify-center">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-3.5 w-3.5"
                    >
                      <path d="M3 6h18" />
                      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                    </svg>
                  </div>
                  删除项目
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  )
}
