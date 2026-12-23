'use client'

import * as React from 'react'
import { FolderKanban, User } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getAvatarInitials } from '@/lib/identifier'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Progress } from '@/components/ui/progress'
import type { ProjectListItem } from './linear-project-list'
import { PROJECT_STATUS_CONFIG } from './linear-project-list'
import type { ProjectStatus } from '@prisma/client'
import { preloadProjectData } from '@/hooks/use-project-data'

interface ProjectBoardViewProps {
    projects: ProjectListItem[]
    onProjectClick?: (project: ProjectListItem) => void
}

// 状态列配置
const STATUS_COLUMNS: { status: ProjectStatus; label: string }[] = [
    { status: 'PLANNED', label: '计划中' },
    { status: 'STARTED', label: '进行中' },
    { status: 'PAUSED', label: '暂停' },
    { status: 'COMPLETED', label: '已完成' },
    { status: 'CANCELED', label: '已取消' },
]

export function ProjectBoardView({ projects, onProjectClick }: ProjectBoardViewProps) {
    // 按状态分组
    const groupedProjects = React.useMemo(() => {
        const groups: Record<ProjectStatus, ProjectListItem[]> = {
            PLANNED: [],
            STARTED: [],
            PAUSED: [],
            COMPLETED: [],
            CANCELED: [],
            BACKLOG: [],
            DELETED: [],
        }
        projects.forEach(project => {
            if (groups[project.status]) {
                groups[project.status].push(project)
            }
        })
        return groups
    }, [projects])

    return (
        <div className="flex gap-4 p-4 h-full overflow-x-auto">
            {STATUS_COLUMNS.map(column => {
                const columnProjects = groupedProjects[column.status]
                const statusConfig = PROJECT_STATUS_CONFIG[column.status]

                return (
                    <div
                        key={column.status}
                        className="flex-shrink-0 w-72 bg-muted/30 rounded-lg flex flex-col max-h-full"
                    >
                        {/* 列头 */}
                        <div className="flex items-center gap-2 px-3 py-2 border-b border-border/40">
                            <div className="text-muted-foreground">
                                {statusConfig?.icon}
                            </div>
                            <h3 className="text-xs font-medium text-muted-foreground">{column.label}</h3>
                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px] text-muted-foreground/70 font-normal min-w-5 justify-center bg-transparent border-0">
                                {columnProjects.length}
                            </Badge>
                        </div>

                        {/* 项目卡片列表 */}
                        <div className="flex-1 overflow-y-auto p-2 space-y-2">
                            {columnProjects.map(project => (
                                <div
                                    key={project.id}
                                    onClick={() => onProjectClick?.(project)}
                                    onMouseEnter={() => preloadProjectData(project.id)}
                                    className={cn(
                                        'p-3 bg-background rounded-md border border-border/40',
                                        'hover:border-border hover:shadow-sm cursor-pointer transition-all'
                                    )}
                                >
                                    {/* 项目名称 */}
                                    <div className="flex items-center gap-2 mb-2">
                                        <div
                                            className="flex items-center justify-center w-5 h-5 rounded text-sm shrink-0"
                                            style={{ backgroundColor: `${project.color || '#3B82F6'}20` }}
                                        >
                                            <FolderKanban
                                                className="w-3 h-3"
                                                style={{ color: project.color || '#3B82F6' }}
                                            />
                                        </div>
                                        <span className="font-medium text-sm truncate">{project.name}</span>
                                    </div>

                                    {/* 进度条 */}
                                    <div className="flex items-center gap-2 mb-2">
                                        <Progress value={project.progress} className="h-1 flex-1" />
                                        <span className="text-[10px] text-muted-foreground w-7 text-right">
                                            {project.progress}%
                                        </span>
                                    </div>

                                    {/* 底部信息 */}
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] text-muted-foreground">
                                            {project._count.tasks} 任务
                                        </span>
                                        {project.lead ? (
                                            <Avatar className="h-5 w-5">
                                                <AvatarImage src={project.lead.avatarUrl || undefined} />
                                                <AvatarFallback className="text-[8px]">
                                                    {getAvatarInitials(project.lead.name)}
                                                </AvatarFallback>
                                            </Avatar>
                                        ) : (
                                            <div className="h-5 w-5 rounded-full border border-dashed border-muted-foreground/30 flex items-center justify-center">
                                                <User className="h-2.5 w-2.5 text-muted-foreground/50" />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )
            })}
        </div>
    )
}
