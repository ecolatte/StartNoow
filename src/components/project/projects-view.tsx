'use client'

import * as React from 'react'
import { Plus, MoreHorizontal, Trash2, RotateCcw, FolderKanban } from 'lucide-react'
import { format } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LinearProjectList, type ProjectListItem } from './linear-project-list'
import { CreateProjectDialog } from './create-project-dialog'
import { ProjectFilter, type ProjectFilterValues } from './project-filter'
import { ProjectDisplayOptionsMenu, DEFAULT_DISPLAY_OPTIONS, type ProjectDisplayOptions } from './project-display-options'
import { ProjectBoardView } from './project-board-view'
import { ProjectTimelineView } from './project-timeline-view'
import { getProjectsWithProgress, updateProjectStatus, updateProjectOwner, deleteProject, getDeletedProjects, restoreProject, getProjectDeleteImpact } from '@/app/actions/project'
import { getWorkspaceMembers } from '@/app/actions/workspace'
import { useRealtimeEvent } from '@/hooks/use-realtime'
import { useOperationScope } from '@/hooks/use-operation-scope'
import type { ProjectStatus } from '@prisma/client'
import { warmProjectOverviewFromList } from '@/hooks/use-project-data'
import { RealtimeEventType } from '@/lib/realtime/types'

type WorkspaceMemberListItem = {
    user: {
        id: string
        name: string | null
        avatarUrl: string | null
    }
}

interface ProjectsViewProps {
    workspaceId: string
    onProjectClick?: (projectId: string) => void
    onCreateProject?: () => void
}

export function ProjectsView({
    workspaceId,
    onProjectClick,
    onCreateProject,
}: ProjectsViewProps) {
    const [projects, setProjects] = React.useState<ProjectListItem[]>([])
    const [deletedProjects, setDeletedProjects] = React.useState<{ id: string; name: string; icon: string | null; color: string | null; updatedAt: Date }[]>([])
    const [members, setMembers] = React.useState<{ id: string; name: string | null; avatarUrl: string | null }[]>([])
    const [loading, setLoading] = React.useState(true)
    const [filters, setFilters] = React.useState<ProjectFilterValues>({})
    const [displayOptions, setDisplayOptions] = React.useState<ProjectDisplayOptions>(DEFAULT_DISPLAY_OPTIONS)
    const [showCreateDialog, setShowCreateDialog] = React.useState(false)
    const [showDeletedDialog, setShowDeletedDialog] = React.useState(false)
    const [projectToDelete, setProjectToDelete] = React.useState<ProjectListItem | null>(null)
    const [confirmName, setConfirmName] = React.useState('')
    const [deleteImpact, setDeleteImpact] = React.useState<{ tasks: number; documents: number } | null>(null)
    const workspaceIdRef = React.useRef(workspaceId)

    React.useEffect(() => {
        workspaceIdRef.current = workspaceId
        setProjects([])
        setDeletedProjects([])
        setMembers([])
        setLoading(true)
    }, [workspaceId])

    useOperationScope({
        workspaceId,
        surface: 'projects',
        rootEntity: {
            type: 'workspace',
            id: workspaceId,
        },
        surfaceState: {
            statusFilters: filters.status,
            leadFilters: filters.leadIds,
            viewMode: displayOptions.viewMode,
            orderBy: displayOptions.orderBy,
            orderDirection: displayOptions.orderDirection,
        },
    })

    // 当选中要删除的项目时，获取其关联数据统计
    React.useEffect(() => {
        if (projectToDelete) {
            setDeleteImpact(null)
            getProjectDeleteImpact(projectToDelete.id).then(result => {
                if (result.success && result.counts) {
                    setDeleteImpact({
                        tasks: result.counts.tasks,
                        documents: result.counts.documents,
                    })
                }
            })
        }
    }, [projectToDelete])

    // 加载项目
    const loadProjects = React.useCallback(async () => {
        const requestedWorkspaceId = workspaceId
        setLoading(true)
        try {
            const data = await getProjectsWithProgress(requestedWorkspaceId)
            if (workspaceIdRef.current !== requestedWorkspaceId) {
                return
            }
            setProjects(data)
        } finally {
            if (workspaceIdRef.current === requestedWorkspaceId) {
                setLoading(false)
            }
        }
    }, [workspaceId])

    // 加载成员
    const loadMembers = React.useCallback(async () => {
        const requestedWorkspaceId = workspaceId
        const result = await getWorkspaceMembers(requestedWorkspaceId)
        if (workspaceIdRef.current !== requestedWorkspaceId) return

        if (result.success && result.members) {
            setMembers((result.members as WorkspaceMemberListItem[]).map((m) => ({
                id: m.user.id,
                name: m.user.name,
                avatarUrl: m.user.avatarUrl,
            })))
        }
    }, [workspaceId])

    React.useEffect(() => {
        loadProjects()
        loadMembers()
    }, [loadProjects, loadMembers])

    // 监听项目创建事件
    React.useEffect(() => {
        const handleProjectCreated = () => loadProjects()
        const handleProjectRefresh = () => loadProjects()

        window.addEventListener('project-created', handleProjectCreated)
        window.addEventListener('ai-refresh-project', handleProjectRefresh)

        return () => {
            window.removeEventListener('project-created', handleProjectCreated)
            window.removeEventListener('ai-refresh-project', handleProjectRefresh)
        }
    }, [loadProjects])

    // 监听项目删除实时事件
    useRealtimeEvent(RealtimeEventType.PROJECT_DELETED, (event) => {
        if (event.payload.workspaceId === workspaceId) {
            loadProjects()
        }
    })

    useRealtimeEvent(RealtimeEventType.PROJECT_UPDATED, (event) => {
        if (event.payload.workspaceId === workspaceId) {
            loadProjects()
        }
    })

    // 状态变更
    const handleStatusChange = async (projectId: string, status: ProjectStatus) => {
        await updateProjectStatus(projectId, status)
        loadProjects()
    }

    // 负责人变更
    const handleLeadChange = async (projectId: string, ownerId: string | null) => {
        await updateProjectOwner(projectId, ownerId)
        loadProjects()
    }

    // 处理项目点击 - 设置初始数据到 SWR 缓存后导航
    const handleProjectClick = React.useCallback((project: ProjectListItem) => {
        // Set initial data to SWR cache for instant display
        warmProjectOverviewFromList(project.id, {
            id: project.id,
            name: project.name,
            status: project.status,
            color: project.color,
            startDate: project.startDate,
            endDate: project.endDate,
            lead: project.lead,
            taskCount: project._count.tasks,
            progress: project.progress,
        })
        onProjectClick?.(project.id)
    }, [onProjectClick])

    // 删除项目
    const handleDelete = async (projectId: string) => {
        if (!confirm('确定要删除这个项目吗？')) return
        await deleteProject(projectId)
        loadProjects()
    }

    // 加载已删除项目
    const loadDeletedProjects = async () => {
        const requestedWorkspaceId = workspaceId
        const data = await getDeletedProjects(requestedWorkspaceId)
        if (workspaceIdRef.current !== requestedWorkspaceId) {
            return
        }
        setDeletedProjects(data)
    }

    // 恢复项目
    const handleRestore = async (projectId: string) => {
        await restoreProject(projectId)
        loadDeletedProjects()
        loadProjects()
    }

    // 打开已删除项目弹窗
    const handleOpenDeletedDialog = async () => {
        await loadDeletedProjects()
        setShowDeletedDialog(true)
    }

    // 筛选和排序项目
    const filteredProjects = React.useMemo(() => {
        const result = projects.filter(project => {
            // 状态筛选
            if (filters.status?.length && !filters.status.includes(project.status)) {
                return false
            }
            // 负责人筛选
            if (filters.leadIds?.length) {
                // 如果项目没有负责人，或者负责人不在选中的列表中，则过滤掉
                if (!project.lead || !filters.leadIds.includes(project.lead.id)) {
                    return false
                }
            }
            return true
        })

        // 排序
        result.sort((a, b) => {
            const dir = displayOptions.orderDirection === 'asc' ? 1 : -1
            switch (displayOptions.orderBy) {
                case 'name':
                    return dir * a.name.localeCompare(b.name)
                case 'status':
                    return dir * a.status.localeCompare(b.status)
                case 'endDate':
                    if (!a.endDate && !b.endDate) return 0
                    if (!a.endDate) return dir
                    if (!b.endDate) return -dir
                    return dir * (new Date(a.endDate).getTime() - new Date(b.endDate).getTime())
                case 'updatedAt':
                case 'createdAt':
                default:
                    return 0 // 保持后端返回的顺序
            }
        })

        return result
    }, [projects, filters, displayOptions])

    // 键盘快捷键：C 键打开新建项目弹窗
    React.useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // 检查是否有对话框打开（Radix UI Dialog / AlertDialog 等）
            const hasOpenDialog = document.querySelector('[role="dialog"]')
            if (hasOpenDialog) return

            if (e.key === 'c' && !e.metaKey && !e.ctrlKey && !e.altKey &&
                !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
                e.preventDefault()
                if (onCreateProject) {
                    onCreateProject()
                } else {
                    setShowCreateDialog(true)
                }
            }
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [onCreateProject])

    // 统计
    const stats = React.useMemo(() => {
        const total = projects.length
        const started = projects.filter(p => p.status === 'STARTED').length
        const completed = projects.filter(p => p.status === 'COMPLETED').length
        return { total, started, completed }
    }, [projects])

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <div className="text-sm text-muted-foreground">加载中...</div>
            </div>
        )
    }

    // 确认删除项目
    const confirmDelete = async () => {
        if (!projectToDelete) return

        // Optimistically update UI could be done here, but usually we wait for server action
        await deleteProject(projectToDelete.id)
        setProjectToDelete(null)
        loadProjects()
    }

    return (
        <div className="h-full flex flex-col">
            {/* 头部 */}
            <div className="flex h-10 items-center justify-between pl-9 pr-7 border-b border-border/40 bg-background">
                <div className="flex items-center gap-3">
                    <h2 className="text-sm font-normal text-foreground">项目</h2>
                    <div className="hidden md:flex items-center gap-2 text-xs text-muted-foreground/60">
                        <span>{stats.total} 个项目</span>
                        <span>·</span>
                        <span>{stats.started} 进行中</span>
                        <span>·</span>
                        <span>{stats.completed} 已完成</span>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {onCreateProject && (
                        <Button onClick={onCreateProject} size="sm" className="h-7 px-3 text-xs font-normal">
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            新建项目
                        </Button>
                    )}
                    {!onCreateProject && (
                        <Button onClick={() => setShowCreateDialog(true)} size="sm" className="h-7 px-3 text-xs font-normal">
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            新建项目
                        </Button>
                    )}
                    <div className="w-px h-4 bg-border/60 mx-1" />
                    <ProjectFilter
                        filters={filters}
                        onFiltersChange={setFilters}
                        members={members}
                    />
                    <ProjectDisplayOptionsMenu
                        options={displayOptions}
                        onOptionsChange={setDisplayOptions}
                    />
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground transition-colors">
                                <MoreHorizontal className="h-3.5 w-3.5" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={handleOpenDeletedDialog}>
                                <Trash2 className="h-4 w-4 mr-2" />
                                已删除项目
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {/* 项目列表 */}
            <div className="flex-1 overflow-auto list-scrollbar-clean">
                {displayOptions.viewMode === 'list' && (
                    <LinearProjectList
                        projects={filteredProjects}
                        onProjectClick={handleProjectClick}
                        onCreateProject={onCreateProject || (() => setShowCreateDialog(true))}
                        onStatusChange={handleStatusChange}
                        onDelete={setProjectToDelete}
                    />
                )}
                {displayOptions.viewMode === 'board' && (
                    <ProjectBoardView
                        projects={filteredProjects}
                        onProjectClick={handleProjectClick}
                    />
                )}
                {displayOptions.viewMode === 'timeline' && (
                    <ProjectTimelineView
                        projects={filteredProjects}
                        onProjectClick={handleProjectClick}
                    />
                )}
            </div>

            {/* 新建项目弹窗 */}
            <CreateProjectDialog
                open={showCreateDialog}
                onOpenChange={setShowCreateDialog}
                workspaceId={workspaceId}
                onSuccess={(projectId) => {
                    // 乐观导航：立即跳转到项目详情页，后台异步刷新列表
                    onProjectClick?.(projectId)
                    // 异步刷新项目列表（不阻塞导航）
                    loadProjects()
                }}
            />

            {/* 删除确认对话框 */}
            <Dialog
                open={!!projectToDelete}
                onOpenChange={(open) => {
                    if (!open) {
                        setProjectToDelete(null)
                        setConfirmName('')
                    }
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>确认删除项目？</DialogTitle>
                        <div className="text-sm text-muted-foreground mt-2 space-y-2">
                            <p>此操作将永久删除项目「{projectToDelete?.name}」，包含以下内容：</p>

                            {deleteImpact ? (
                                <div className="bg-muted/50 p-3 rounded-md border border-border/50 text-xs flex items-center gap-6">
                                    <span className="text-foreground font-medium">• {deleteImpact.tasks} 个任务</span>
                                    <span className="text-foreground font-medium">• {deleteImpact.documents} 个文档</span>
                                </div>
                            ) : (
                                <div className="text-xs text-muted-foreground italic">正在计算关联数据...</div>
                            )}

                        </div>
                    </DialogHeader>

                    <div className="space-y-2 py-2">
                        <Label>
                            请输入项目名称以确认删除，<span className="text-destructive">此操作无法撤销。</span>
                        </Label>
                        <Input
                            value={confirmName}
                            onChange={(e) => setConfirmName(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && confirmName === projectToDelete?.name) {
                                    confirmDelete()
                                }
                            }}
                            placeholder={projectToDelete?.name}
                            className="bg-muted/50"
                        />
                    </div>

                    <div className="flex justify-end gap-2 mt-4">
                        <Button
                            variant="outline"
                            onClick={() => {
                                setProjectToDelete(null)
                                setConfirmName('')
                            }}
                        >
                            取消
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={confirmDelete}
                            disabled={confirmName !== projectToDelete?.name}
                        >
                            确认删除
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* 已删除项目弹窗 */}
            <Dialog open={showDeletedDialog} onOpenChange={setShowDeletedDialog}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>已删除项目</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-2 max-h-[400px] overflow-auto">
                        {deletedProjects.length === 0 ? (
                            <div className="text-center text-muted-foreground py-8 text-sm">
                                暂无已删除项目
                            </div>
                        ) : (
                            deletedProjects.map((project) => (
                                <div
                                    key={project.id}
                                    className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/50"
                                >
                                    <div className="flex items-center gap-3">
                                        <div
                                            className="flex items-center justify-center w-6 h-6 rounded text-sm"
                                            style={{ backgroundColor: `${project.color || '#3B82F6'}20` }}
                                        >
                                            <FolderKanban
                                                className="w-3.5 h-3.5"
                                                style={{ color: project.color || '#3B82F6' }}
                                            />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="font-medium text-sm truncate" title={project.name}>{project.name}</div>
                                            <div className="text-xs text-muted-foreground">
                                                删除于 {format(new Date(project.updatedAt), 'M月d日', { locale: zhCN })}
                                            </div>
                                        </div>
                                    </div>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleRestore(project.id)}
                                    >
                                        <RotateCcw className="h-4 w-4 mr-1" />
                                        恢复
                                    </Button>
                                </div>
                            ))
                        )}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}
