'use client'

import * as React from 'react'
import type { Editor } from '@tiptap/react'
import { X, Loader2, FolderKanban, Maximize2, Minimize2, ChevronRight, Inbox, Check } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogTitle,
} from '@/components/ui/dialog'
import * as VisuallyHidden from '@radix-ui/react-visually-hidden'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { ConfirmPopover } from '@/components/ui/confirm-popover'
import { AiEditor } from '@/components/editor/ai-editor'
import { cn } from '@/lib/utils'
import { TaskPropertiesBar } from './task-properties-bar'
import type { Member } from './assignee-selector'

import type { TaskStatus, TaskPriority } from '@prisma/client'
import type { PhaseData } from './phase-selector'

type TaskFormKeyEvent = Pick<KeyboardEvent, 'key' | 'metaKey' | 'preventDefault'> | Pick<React.KeyboardEvent, 'key' | 'metaKey' | 'preventDefault'>

export interface TaskFormData {
    title: string
    description?: string
    status?: TaskStatus
    priority?: TaskPriority
    assigneeId?: string | null  // 负责人（单选）
    startDate?: Date | null  // 开始日期
    dueDate?: Date | null    // 结束日期
    reminderTime?: Date | null  // 提醒时间
    projectId?: string | null
    phaseId?: string | null  // 里程碑
}

export interface TaskFormDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    mode: 'create' | 'edit'
    initialData?: Partial<TaskFormData>
    projects?: { id: string; name: string; color?: string | null }[]
    selectedProjectId?: string | null  // 如果提供，则锁定项目选择；否则可选择项目或个人任务
    workspaceId: string
    currentUserId?: string  // 当前用户ID（用于权限/展示，创建时不再默认指派）
    members?: Member[]
    phases?: PhaseData[]  // 当前项目的里程碑
    onPhasesLoad?: (projectId: string) => Promise<PhaseData[]>  // 动态加载里程碑
    onSubmit: (data: TaskFormData) => Promise<void>
    onDelete?: () => Promise<void>
    title?: string
    isSubtask?: boolean  // 是否为子任务，子任务不显示里程碑选择器
}

export function TaskFormDialog({
    open,
    onOpenChange,
    mode,
    initialData,
    projects = [],
    selectedProjectId,
    currentUserId,
    members = [],
    phases: initialPhases = [],
    onPhasesLoad,
    onSubmit,
    onDelete,
    title: customTitle,
    isSubtask = false,
}: TaskFormDialogProps) {
    const resolveInitialAssigneeId = React.useCallback((): string | null => {
        if (initialData && 'assigneeId' in initialData) {
            return initialData.assigneeId ?? null
        }
        return mode === 'create' ? (currentUserId ?? null) : null
    }, [currentUserId, initialData, mode])

    const resolveInitialProjectId = React.useCallback((): string | null => {
        if (selectedProjectId !== undefined) {
            return selectedProjectId ?? null
        }
        if (initialData && 'projectId' in initialData) {
            return initialData.projectId ?? null
        }
        // 如果已存在项目，则默认选中第一个（模拟最近活动项目），否则为 null (收件箱)
        if (projects.length > 0) return projects[0].id
        return null
    }, [initialData, projects, selectedProjectId])

    const [taskTitle, setTaskTitle] = React.useState(initialData?.title || '')
    const [description, setDescription] = React.useState(initialData?.description || '')
    const [status, setStatus] = React.useState<TaskStatus>(initialData?.status || 'TODO')
    const [priority, setPriority] = React.useState<TaskPriority>(initialData?.priority || 'NONE')
    const [assigneeId, setAssigneeId] = React.useState<string | null>(resolveInitialAssigneeId)
    const [projectId, setProjectId] = React.useState<string | null>(resolveInitialProjectId)
    const [dueDate, setDueDate] = React.useState<Date | undefined>(
        initialData?.dueDate ? new Date(initialData.dueDate) : undefined
    )
    const [startDate, setStartDate] = React.useState<Date | undefined>(
        initialData?.startDate ? new Date(initialData.startDate) : undefined
    )
    const [phaseId, setPhaseId] = React.useState<string | null>(initialData?.phaseId || null)
    const [phases, setPhases] = React.useState<PhaseData[]>(initialPhases)
    const [enableReminder, setEnableReminder] = React.useState(Boolean(initialData?.reminderTime))
    const [reminderMinutes, setReminderMinutes] = React.useState('15')
    const [submitting, setSubmitting] = React.useState(false)
    const [deleting, setDeleting] = React.useState(false)
    const [expanded, setExpanded] = React.useState(false)
    const editorRef = React.useRef<Editor | null>(null)
    const submittingRef = React.useRef(false)

    // 重置表单 - 只在 open 变为 true 时重置
    const loadedProjectIdRef = React.useRef<string | null>(null)
    const prevOpenRef = React.useRef(false)
    React.useEffect(() => {
        // 只在弹窗从关闭变为打开时重置
        if (open && !prevOpenRef.current) {
            setTaskTitle(initialData?.title || '')
            setDescription(initialData?.description || '')
            setStatus(initialData?.status || 'TODO')
            setPriority(initialData?.priority || 'NONE')
            setAssigneeId(resolveInitialAssigneeId())
            setProjectId(resolveInitialProjectId())
            setStartDate(initialData?.startDate ? new Date(initialData.startDate) : undefined)
            setDueDate(initialData?.dueDate ? new Date(initialData.dueDate) : undefined)
            setPhaseId(initialData?.phaseId || null)
            setPhases(initialPhases)
            setEnableReminder(Boolean(initialData?.reminderTime))
            setReminderMinutes('15')
            setExpanded(false)
            // 重置加载标记，允许重新加载里程碑
            loadedProjectIdRef.current = null
        }
        prevOpenRef.current = open
    }, [initialData, initialPhases, mode, open, resolveInitialAssigneeId, resolveInitialProjectId])

    // 当项目变化时加载里程碑
    React.useEffect(() => {
        if (!open) return

        const currentProjectId = selectedProjectId !== undefined ? selectedProjectId : projectId
        // 避免重复加载同一个项目的里程碑
        if (currentProjectId && onPhasesLoad && loadedProjectIdRef.current !== currentProjectId) {
            loadedProjectIdRef.current = currentProjectId
            onPhasesLoad(currentProjectId).then(loadedPhases => {
                setPhases(loadedPhases)
                // 如果当前选中的里程碑不在新项目中，清除选择
                setPhaseId(prev => {
                    if (prev && !loadedPhases.find(p => p.id === prev)) {
                        return null
                    }
                    return prev
                })
            })
        } else if (!currentProjectId && loadedProjectIdRef.current !== null) {
            loadedProjectIdRef.current = null
            setPhases([])
            setPhaseId(null)
        }
    }, [open, projectId, selectedProjectId, onPhasesLoad])

    const handleSubmit = async () => {
        if (!taskTitle.trim() || submittingRef.current) return

        // 验证开始时间必须早于结束时间
        if (startDate && dueDate && startDate >= dueDate) {
            toast.error('开始时间必须早于结束时间')
            return
        }

        submittingRef.current = true
        setSubmitting(true)
        try {
            // 计算提醒时间
            let reminderTime: Date | null = null
            if (enableReminder && startDate) {
                reminderTime = new Date(startDate.getTime() - parseInt(reminderMinutes) * 60 * 1000)
            }

            await onSubmit({
                title: taskTitle.trim(),
                description: description.trim() || undefined,
                status,
                priority,
                assigneeId,
                startDate: startDate || null,
                dueDate: dueDate || null,
                reminderTime,
                projectId: selectedProjectId !== undefined ? selectedProjectId : projectId,
                phaseId,
            })
            // 让父组件控制关闭弹窗的时机（在成功刷新数据后）
        } catch (error) {
            console.error('Task submit failed:', error)
        } finally {
            submittingRef.current = false
            setSubmitting(false)
        }
    }

    const handleDelete = async () => {
        if (!onDelete) return

        setDeleting(true)
        try {
            await onDelete()
            onOpenChange(false)
        } catch (error) {
            console.error('Task delete failed:', error)
        } finally {
            setDeleting(false)
        }
    }

    const handleKeyDown = (e: TaskFormKeyEvent) => {
        if (e.key === 'Enter') {
            if (e.metaKey) {
                e.preventDefault()
                handleSubmit()
            } else {
                e.preventDefault()
                editorRef.current?.commands.focus()
            }
        }
        if (e.key === 'Escape') {
            onOpenChange(false)
        }
    }

    const dialogTitle = customTitle || (mode === 'create' ? '新建任务' : '编辑任务')



    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                showCloseButton={false}
                className={cn(
                    "p-0 gap-0 transition-all duration-500 ease-in-out flex flex-col overflow-hidden",
                    expanded
                        ? "sm:max-w-[800px] h-[90vh]"
                        : "sm:max-w-[680px] max-h-[90vh]"
                )}
                aria-describedby={undefined}
            >
                <VisuallyHidden.Root>
                    <DialogTitle>{dialogTitle}</DialogTitle>
                </VisuallyHidden.Root>
                {/* Header Area */}
                <div className="flex items-center justify-between px-4 h-12 shrink-0">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        {/* Location Selector */}
                        {selectedProjectId !== undefined ? (
                            /* 锁定模式：子任务必须与主任务在同一项目 */
                            <div className="flex items-center gap-1.5 h-6 px-1.5 text-muted-foreground">
                                {selectedProjectId ? (
                                    <>
                                        <div className="w-3.5 h-3.5 rounded-sm flex items-center justify-center bg-primary/10 text-primary">
                                            <FolderKanban className="w-2.5 h-2.5" />
                                        </div>
                                        <span className="truncate max-w-[120px] text-sm">
                                            {projects.find(p => p.id === selectedProjectId)?.name || '未命名项目'}
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <Inbox className="w-3.5 h-3.5" />
                                        <span className="text-sm">收件箱</span>
                                    </>
                                )}
                            </div>
                        ) : (
                            /* 可选模式：允许选择项目或收件箱 */
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="sm" className="h-6 px-1.5 gap-1.5 text-muted-foreground hover:text-foreground font-normal">
                                        {projectId ? (
                                            <>
                                                <div className="w-3.5 h-3.5 rounded-sm flex items-center justify-center bg-primary/10 text-primary">
                                                    <FolderKanban className="w-2.5 h-2.5" />
                                                </div>
                                                <span className="truncate max-w-[120px]">
                                                    {projects.find(p => p.id === projectId)?.name || '未命名项目'}
                                                </span>
                                            </>
                                        ) : (
                                            <>
                                                <Inbox className="w-3.5 h-3.5" />
                                                <span>收件箱</span>
                                            </>
                                        )}
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="w-[200px]">
                                    {/* Projects List */}
                                    {projects.map(p => (
                                        <DropdownMenuItem
                                            key={p.id}
                                            onClick={() => setProjectId(p.id)}
                                            className="gap-2"
                                        >
                                            <FolderKanban className="w-4 h-4 text-muted-foreground" />
                                            <span className="flex-1 truncate">{p.name}</span>
                                            {projectId === p.id && <Check className="w-3.5 h-3.5" />}
                                        </DropdownMenuItem>
                                    ))}

                                    {projects.length > 0 && <DropdownMenuSeparator />}

                                    {/* Inbox at bottom */}
                                    <DropdownMenuItem
                                        onClick={() => setProjectId(null)}
                                        className="gap-2"
                                    >
                                        <Inbox className="w-4 h-4 text-muted-foreground" />
                                        <span className="flex-1">收件箱</span>
                                        {projectId === null && <Check className="w-3.5 h-3.5" />}
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        )}

                        <ChevronRight className="w-4 h-4 text-muted-foreground/50" />

                        <span className="text-foreground font-medium">{dialogTitle}</span>
                    </div>

                    <div className="flex items-center gap-1">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => setExpanded(!expanded)}
                        >
                            {expanded ? (
                                <Minimize2 className="h-4 w-4" />
                            ) : (
                                <Maximize2 className="h-4 w-4" />
                            )}
                        </Button>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => onOpenChange(false)}
                        >
                            <X className="h-4 w-4" />
                        </Button>
                    </div>
                </div>

                {/* Title Input - Fixed */}
                <div className="px-4 pt-0 pb-2 shrink-0">
                    <Input
                        placeholder="任务标题"
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        onKeyDown={handleKeyDown}
                        autoFocus
                        className="border-0 text-xl font-semibold px-1.5 h-auto focus-visible:ring-0 placeholder:text-muted-foreground/40 shadow-none"
                    />
                </div>

                {/* Main Content Scrollable Area */}
                <div className="flex-1 overflow-y-auto min-h-0 flex flex-col">
                    {/* Description Editor */}
                    <div className={cn(
                        "px-4 pb-2 flex-1",
                        expanded ? "min-h-[400px]" : "min-h-[80px]"
                    )}>
                        <AiEditor
                            content={description}
                            onChange={(html: string) => setDescription(html)}
                            placeholder="添加描述... (输入 '/' 唤起 AI 命令, '@' 引用)"
                            minHeight={expanded ? "100%" : "80px"}
                            variant="compact"
                            showBlockHandles={false}
                            className="text-base border-0 shadow-none bg-transparent [&_.ProseMirror]:!px-1.5"
                            onEditorReady={(editor) => (editorRef.current = editor)}
                            onKeyDown={(e: KeyboardEvent) => {
                                // 转发键盘事件到父组件处理 (支持 Meta+Enter 提交)
                                handleKeyDown(e)
                                return false
                            }}
                        />
                    </div>

                </div>

                {/* Properties Bar - Fixed outside scrollable area */}
                <TaskPropertiesBar
                    status={status}
                    onStatusChange={setStatus}
                    priority={priority}
                    onPriorityChange={setPriority}
                    assigneeMode="single"
                    assigneeId={assigneeId}
                    onAssigneeChange={setAssigneeId}
                    members={members}
                    phaseId={phaseId}
                    onPhaseChange={setPhaseId}
                    phases={phases}
                    startDate={startDate}
                    onStartDateChange={setStartDate}
                    dueDate={dueDate}
                    onDueDateChange={setDueDate}
                    enableReminder={enableReminder}
                    onEnableReminderChange={setEnableReminder}
                    reminderMinutes={reminderMinutes}
                    onReminderMinutesChange={setReminderMinutes}
                    isSubtask={isSubtask}
                    className="px-4 py-2 bg-background shrink-0 z-10"
                />

                {/* 底部操作 */}
                <DialogFooter className="px-4 h-12 border-t py-0 items-center bg-background z-10">
                    {mode === 'edit' && onDelete && (
                        <ConfirmPopover
                            title="删除任务"
                            description="确定要删除这个任务吗？此操作无法撤销。"
                            onConfirm={handleDelete}
                            disabled={deleting}
                        >
                            <Button
                                variant="ghost"
                                disabled={deleting}
                                size="sm"
                                className="text-destructive hover:text-destructive mr-auto h-7"
                            >
                                {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                删除
                            </Button>
                        </ConfirmPopover>
                    )}
                    <div className="flex gap-2">
                        <Button
                            onClick={handleSubmit}
                            disabled={!taskTitle.trim() || submitting}
                            size="sm"
                            className="h-7"
                        >
                            {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {mode === 'create' ? '创建' : '保存'}
                            <span className="ml-2 text-xs text-muted-foreground">⌘↵</span>
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
