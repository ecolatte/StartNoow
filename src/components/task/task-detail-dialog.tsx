'use client'

import * as React from 'react'
import { AlignLeft, AlertCircle, Loader2, Bell, Milestone } from 'lucide-react'
import { format } from 'date-fns'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from '@/components/ui/dialog'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { AiEditor } from '@/components/editor/ai-editor'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { DateTimeRangePicker } from '@/components/ui/date-time-range-picker'

import { updateTask, type TaskWithSubtasks } from '@/app/actions/task'
import { getWorkspaceAssignableMembers } from '@/app/actions/workspace'
import { getProjectPhases } from '@/app/actions/project'
import {
    getAssignedMemberKey,
    mapWorkspaceAssignableMemberToOption,
    type WorkspaceAssignableMemberRecord,
} from '@/lib/assignable-members'
import { TimeTracker } from './time-tracker'
import { TaskRelationManager } from './task-relation-manager'
import { AssigneeSelector, type Member } from './assignee-selector'
import { ActivityTimeline } from './activity-timeline'
import type { TaskPriority, TaskStatus } from '@prisma/client'

interface Phase {
    id: string
    name: string
    status: string
}

interface TaskDetailDialogProps {
    task: TaskWithSubtasks | null
    open: boolean
    onOpenChange: (open: boolean) => void
    onUpdate: () => void
    workspaceId: string
    phases?: Phase[]  // 项目阶段列表
    availableTasks?: {
        id: string
        number?: number
        title: string
        status: TaskStatus
    }[]
}

export function TaskDetailDialog({
    task,
    open,
    onOpenChange,
    onUpdate,
    workspaceId,
    phases = [],
    availableTasks = [],
}: TaskDetailDialogProps) {
    const [title, setTitle] = React.useState('')
    const [description, setDescription] = React.useState('')
    const [assigneeId, setAssigneeId] = React.useState<string | null>(null)
    const [timeRange, setTimeRange] = React.useState<{ start: Date | null; end: Date | null }>({ start: null, end: null })
    const [priority, setPriority] = React.useState<TaskPriority>('MEDIUM')
    const [status, setStatus] = React.useState<TaskStatus>('TODO')
    const [phaseId, setPhaseId] = React.useState<string | null>(null)

    const [enableReminder, setEnableReminder] = React.useState(false)
    const [reminderMinutes, setReminderMinutes] = React.useState('5')

    const [members, setMembers] = React.useState<Member[]>([])
    const [isSaving, setIsSaving] = React.useState(false)

    // 动态加载的阶段列表（当 props 中没有传入 phases 时使用）
    const [loadedPhases, setLoadedPhases] = React.useState<Phase[]>([])

    // 实际使用的阶段列表：优先使用 props 传入的，否则使用动态加载的
    const effectivePhases = phases.length > 0 ? phases : loadedPhases

    // Sync state with task when it opens
    React.useEffect(() => {
        if (task && open) {
            setTitle(task.title)
            setDescription(task.description || '')
            setAssigneeId(getAssignedMemberKey(task.assigneeId, task.assignedAiEmployeeId))
            setPriority(task.priority)
            setStatus(task.status)
            setPhaseId(task.phaseId || null)

            const start = task.startTime ? new Date(task.startTime) : null
            const end = task.endTime ? new Date(task.endTime) : null
            setTimeRange({ start, end })
            setEnableReminder(Boolean(task.reminderTime))
        }
    }, [task, open])

    // Load members
    React.useEffect(() => {
        if (open && workspaceId) {
            const loadMembers = async () => {
                try {
                    const result = await getWorkspaceAssignableMembers(workspaceId)
                    if (result.success && result.members) {
                        setMembers((result.members as WorkspaceAssignableMemberRecord[]).map(mapWorkspaceAssignableMemberToOption))
                    }
                } catch (error) {
                    console.error('Failed to load team members:', error)
                }
            }
            loadMembers()
        }
    }, [open, workspaceId])

    // 动态加载项目阶段（当 props 中没有传入 phases 且任务属于某个项目时）
    React.useEffect(() => {
        if (open && task?.projectId && phases.length === 0) {
            const loadPhases = async () => {
                try {
                    const projectPhases = await getProjectPhases(task.projectId!)
                    setLoadedPhases(projectPhases.map(p => ({
                        id: p.id,
                        name: p.name,
                        status: p.status,
                    })))
                } catch (error) {
                    console.error('Failed to load project phases:', error)
                }
            }
            loadPhases()
        } else if (!open) {
            setLoadedPhases([])
        }
    }, [open, task?.projectId, phases.length])

    const handleSave = async () => {
        if (!task || !title.trim()) return

        setIsSaving(true)
        try {
            // 构建更新数据
            const updateData: Parameters<typeof updateTask>[1] = {
                title: title.trim(),
                description,
                assigneeId: assigneeId || null,
                priority,
                status,
                phaseId: phaseId,
            }

            updateData.startTime = timeRange.start
            updateData.endTime = timeRange.end
            if (enableReminder && timeRange.start) {
                updateData.reminderTime = new Date(timeRange.start.getTime() - parseInt(reminderMinutes) * 60 * 1000)
            } else {
                updateData.reminderTime = null
            }

            // 保存负责人
            updateData.assigneeId = assigneeId

            const result = await updateTask(task.id, updateData)

            if (result.success) {
                onUpdate()
                onOpenChange(false)
            } else {
                toast.error('保存失败: ' + result.message)
            }
        } catch (error) {
            console.error('Update task error:', error)
            toast.error('保存失败')
        } finally {
            setIsSaving(false)
        }
    }

    if (!task) return null

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            {/* Increase z-index if needed, but Dialog handles it. 
                Using sm:max-w-[700px] for a wider view 
            */}
            <DialogContent
                className="sm:max-w-[700px] h-[80vh] flex flex-col p-0 gap-0 overflow-hidden"
                aria-describedby={undefined}
            >
                <DialogHeader className="px-6 py-4 border-b shrink-0">
                    <div className="flex items-center justify-between">
                        <DialogTitle className="text-xl font-semibold flex items-center gap-2">
                            <div className={cn("w-3 h-3 rounded-full",
                                status === 'DONE' ? "bg-green-500" : "bg-gray-300"
                            )} />
                            {task.projectId ? '项目任务' : '收件箱'}
                        </DialogTitle>
                        <div className="flex items-center gap-2 mr-6">
                            {/* Optional: Add status dropdown here */}
                            <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
                                <SelectTrigger className="h-8 w-[100px]">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="TODO">未启动</SelectItem>
                                    <SelectItem value="IN_PROGRESS">进行中</SelectItem>
                                    <SelectItem value="DONE">完成</SelectItem>
                                    <SelectItem value="ARCHIVED">取消</SelectItem>
                                    <SelectItem value="BACKLOG">延期</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </DialogHeader>

                <div className="flex-1 overflow-hidden flex flex-col md:flex-row">
                    {/* Main Content */}
                    <ScrollArea className="flex-1 p-6 border-r">
                        <div className="space-y-6">
                            <div className="space-y-2">
                                <Input
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    className="text-lg font-medium border-none shadow-none px-0 focus-visible:ring-0 h-auto resize-none py-1"
                                    placeholder="任务标题"
                                />
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                                    <AlignLeft className="w-4 h-4" />
                                    描述
                                </div>
                                <AiEditor
                                    content={description}
                                    onChange={(html: string) => setDescription(html)}
                                    placeholder="添加详细描述... (输入 '/' 唤起 AI 命令, '@' 引用)"
                                    minHeight="150px"
                                    maxHeight="400px"
                                    variant="compact"
                                    className="border rounded-md bg-transparent"
                                />
                            </div>

                            {/* 时间追踪 */}
                            <div className="space-y-2 pt-4 border-t">
                                <TimeTracker taskId={task.id} />
                            </div>

                            {/* 任务关联 */}
                            {availableTasks.length > 0 && (
                                <div className="space-y-2 pt-4 border-t">
                                    <TaskRelationManager
                                        taskId={task.id}
                                        workspaceId={workspaceId}
                                        availableTasks={availableTasks}
                                    />
                                </div>
                            )}

                            {/* 活动和评论 */}
                            <div className="space-y-2 pt-8 mt-4 border-t">
                                <ActivityTimeline taskId={task.id} />
                            </div>
                        </div>
                    </ScrollArea>

                    {/* Sidebar */}
                    <div className="w-full md:w-[280px] p-4 bg-muted/10 space-y-6 shrink-0 overflow-y-auto">
                        {/* Assignee - 负责人（单选） */}
                        <div className="space-y-2">
                            <label className="text-xs font-medium text-muted-foreground uppercase">负责人</label>
                            <AssigneeSelector
                                value={assigneeId}
                                onChange={setAssigneeId}
                                members={members}
                                className="w-full"
                            />
                        </div>

                        {/* Phase/Milestone - 阶段/里程碑 */}
                        {/* 始终显示阶段区域，用于调试 */}
                        <div className="space-y-2">
                            <label className="text-xs font-medium text-muted-foreground uppercase flex items-center gap-1">
                                <Milestone className="h-3 w-3" />
                                阶段
                            </label>
                            {!task?.projectId ? (
                                <p className="text-sm text-muted-foreground">任务不属于项目</p>
                            ) : effectivePhases.length > 0 ? (
                                <Select
                                    value={phaseId || 'none'}
                                    onValueChange={(v) => setPhaseId(v === 'none' ? null : v)}
                                >
                                    <SelectTrigger className="w-full bg-background">
                                        <SelectValue placeholder="选择阶段" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="none">
                                            <span className="text-muted-foreground">未规划 (Backlog)</span>
                                        </SelectItem>
                                        {effectivePhases.map((phase) => (
                                            <SelectItem key={phase.id} value={phase.id}>
                                                {phase.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            ) : (
                                <p className="text-sm text-muted-foreground">项目暂无阶段</p>
                            )}
                        </div>

                        {/* Date Range */}
                        <div className="space-y-2">
                            <label className="text-xs font-medium text-muted-foreground uppercase">日期</label>
                            <DateTimeRangePicker
                                value={timeRange}
                                onChange={setTimeRange}
                                showTime
                                requireEndAfterStart
                                minEndOffsetMs={60_000}
                                placeholder="选择日期"
                                startLabel="开始"
                                endLabel="结束"
                                display="twoLine"
                                buttonVariant="outline"
                                buttonSize="default"
                                buttonClassName="w-full justify-start text-left font-normal bg-background h-auto py-2"
                            />
                        </div>

                        {/* Reminder */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <label className="text-xs font-medium text-muted-foreground uppercase flex items-center gap-1">
                                    <Bell className="h-3 w-3" />
                                    提醒
                                </label>
                                <input
                                    type="checkbox"
                                    checked={enableReminder}
                                    onChange={(e) => setEnableReminder(e.target.checked)}
                                    className="h-4 w-4 rounded border-border"
                                    disabled={!timeRange.start}
                                />
                            </div>

                            {enableReminder && (
                                <div className="p-3 bg-muted/30 rounded-lg">
                                    <div className="flex items-center gap-2 text-sm">
                                        <span className="text-xs text-muted-foreground">提前</span>
                                        <select
                                            value={reminderMinutes}
                                            onChange={(e) => setReminderMinutes(e.target.value)}
                                            className="bg-background border rounded px-2 py-1 text-sm flex-1"
                                            disabled={!timeRange.start}
                                        >
                                            <option value="5">5分钟前</option>
                                            <option value="10">10分钟前</option>
                                            <option value="15">15分钟前</option>
                                            <option value="30">30分钟前</option>
                                            <option value="60">1小时前</option>
                                        </select>
                                    </div>
                                    {!timeRange.start && (
                                        <div className="text-xs text-muted-foreground mt-2">先设置开始时间才能开启提醒</div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Priority */}
                        <div className="space-y-2">
                            <label className="text-xs font-medium text-muted-foreground uppercase">优先级</label>
                            <Select value={priority} onValueChange={(v) => setPriority(v as TaskPriority)}>
                                <SelectTrigger className="w-full bg-background">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="HIGH">
                                        <span className="flex items-center gap-2 text-red-600">
                                            <AlertCircle className="w-4 h-4" /> 高优先级
                                        </span>
                                    </SelectItem>
                                    <SelectItem value="MEDIUM">
                                        <span className="flex items-center gap-2 text-amber-600">
                                            <AlertCircle className="w-4 h-4" /> 中优先级
                                        </span>
                                    </SelectItem>
                                    <SelectItem value="LOW">
                                        <span className="flex items-center gap-2 text-blue-600">
                                            <AlertCircle className="w-4 h-4" /> 低优先级
                                        </span>
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <Separator />

                        <div className="pt-2 text-xs text-muted-foreground">
                            <p>创建于: {task.createdAt ? format(new Date(task.createdAt), "yyyy-MM-dd HH:mm") : '-'}</p>
                            <p className="mt-1">更新于: {task.updatedAt ? format(new Date(task.updatedAt), "yyyy-MM-dd HH:mm") : '-'}</p>
                        </div>
                    </div>
                </div>

                <DialogFooter className="px-6 py-4 border-t bg-muted/5 shrink-0">
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
                        取消
                    </Button>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        保存更改
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
