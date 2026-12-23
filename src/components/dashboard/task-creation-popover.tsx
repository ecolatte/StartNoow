"use client"

import * as React from "react"
import { Clock, Bell } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { createQuickTask, type MyTask } from "@/app/actions/dashboard"

// 格式化时间显示
function formatTime(date: Date): string {
    return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

interface TaskCreationPopoverProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    position: { x: number; y: number } | null
    defaultTime?: Date | null
    selectedDate: Date
    workspaceId?: string
    projects?: { id: string; name: string; color: string }[]
    selectedProjectId?: string | null
    defaultReminder?: boolean
    onTaskCreate: (task: MyTask) => void
}

export function TaskCreationPopover({
    open,
    onOpenChange,
    position,
    defaultTime,
    selectedDate,
    workspaceId,
    projects = [],
    selectedProjectId,
    defaultReminder = false,
    onTaskCreate,
}: TaskCreationPopoverProps) {
    const popoverRef = React.useRef<HTMLDivElement>(null)
    const [title, setTitle] = React.useState('')
    const [projectId, setProjectId] = React.useState<string | null>(selectedProjectId || null)
    const [showTimeSettings, setShowTimeSettings] = React.useState(!!defaultTime)
    const [startHour, setStartHour] = React.useState(defaultTime ? defaultTime.getHours().toString().padStart(2, '0') : '09')
    const [startMinute, setStartMinute] = React.useState(defaultTime ? defaultTime.getMinutes().toString().padStart(2, '0') : '00')
    const [endHour, setEndHour] = React.useState(defaultTime ? (defaultTime.getHours() + 1).toString().padStart(2, '0') : '10')
    const [endMinute, setEndMinute] = React.useState(defaultTime ? defaultTime.getMinutes().toString().padStart(2, '0') : '00')
    const [enableReminder, setEnableReminder] = React.useState(defaultReminder)
    const [reminderMinutes, setReminderMinutes] = React.useState('5')
    const [creating, setCreating] = React.useState(false)
    const creatingRef = React.useRef(false)

    // 当弹窗打开时重置所有状态
    React.useEffect(() => {
        if (open) {
            setTitle('')
            setProjectId(selectedProjectId || null)
            setShowTimeSettings(!!defaultTime)
            setEnableReminder(defaultReminder)
            setReminderMinutes('5')
            if (defaultTime) {
                setStartHour(defaultTime.getHours().toString().padStart(2, '0'))
                setStartMinute(defaultTime.getMinutes().toString().padStart(2, '0'))
                setEndHour((defaultTime.getHours() + 1).toString().padStart(2, '0'))
                setEndMinute(defaultTime.getMinutes().toString().padStart(2, '0'))
            }
        }
    }, [open, defaultTime, defaultReminder, selectedProjectId])

    // 点击外部关闭
    React.useEffect(() => {
        if (!open) return

        const handleClickOutside = (e: MouseEvent) => {
            if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
                onOpenChange(false)
            }
        }

        // 延迟绑定，防止即时触发
        const timer = setTimeout(() => {
            document.addEventListener('mousedown', handleClickOutside)
        }, 100)

        return () => {
            clearTimeout(timer)
            document.removeEventListener('mousedown', handleClickOutside)
        }
    }, [open, onOpenChange])

    const handleCreate = async () => {
        if (!title.trim() || creatingRef.current) return

        creatingRef.current = true
        setCreating(true)
        try {
            // 构建时间
            let startTime: Date | undefined
            let endTime: Date | undefined
            let reminderTime: Date | undefined

            if (showTimeSettings) {
                // 使用 defaultTime 的日期（如果有），否则使用 selectedDate
                const baseDate = defaultTime || selectedDate
                startTime = new Date(baseDate)
                startTime.setHours(parseInt(startHour), parseInt(startMinute), 0, 0)

                endTime = new Date(baseDate)
                endTime.setHours(parseInt(endHour), parseInt(endMinute), 0, 0)

                // 如果结束时间早于开始时间，说明跨天
                if (endTime <= startTime) {
                    endTime.setDate(endTime.getDate() + 1)
                }

                if (enableReminder) {
                    reminderTime = new Date(startTime.getTime() - parseInt(reminderMinutes) * 60 * 1000)
                }
            }

            const result = await createQuickTask({
                title: title.trim(),
                startTime,
                endTime,
                reminderTime,
                workspaceId,
                projectId: projectId || undefined,
            })

            if (result.success && result.task) {
                const newTask: MyTask = {
                    ...result.task,
                    project: null, // Initial project is null unless we fetch it. For now simple.
                }

                // If we selected a project locally, we might want to attach it for display
                if (projectId && projects.length > 0) {
                    const proj = projects.find(p => p.id === projectId)
                    if (proj) {
                        newTask.project = { id: proj.id, name: proj.name, color: proj.color }
                    }
                }

                onTaskCreate(newTask)
                // 重置表单
                setTitle('')
                setProjectId(null)
                setShowTimeSettings(!!defaultTime)
                setEnableReminder(false)
                onOpenChange(false)
            }
        } catch (error) {
            console.error('Failed to create task:', error)
        } finally {
            creatingRef.current = false
            setCreating(false)
        }
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            handleCreate()
        }
        if (e.key === 'Escape') {
            onOpenChange(false)
        }
    }

    if (!open || !position) return null

    // 计算弹窗位置，确保不超出屏幕
    const popoverWidth = 320
    const popoverHeight = 300 // 估计高度
    let left = position.x
    let top = position.y

    // 如果右边空间不够，向左偏移
    if (typeof window !== 'undefined') {
        if (left + popoverWidth > window.innerWidth - 20) {
            left = window.innerWidth - popoverWidth - 20
        }
        // 如果下方空间不够，向上偏移
        if (top + popoverHeight > window.innerHeight - 20) {
            top = window.innerHeight - popoverHeight - 20
        }
        // 确保不超出左边界
        if (left < 20) left = 20
        // 确保不超出上边界
        if (top < 20) top = 20
    }

    return (
        <div
            ref={popoverRef}
            className="fixed z-50 w-80 p-3 bg-popover border border-border rounded-lg shadow-lg"
            style={{ left, top }}
        >
            <div className="space-y-3">
                <div className="text-sm font-medium">
                    新建任务 {defaultTime && `· ${formatTime(defaultTime)}`}
                </div>

                {/* 任务标题 */}
                <Input
                    placeholder="输入任务标题..."
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={handleKeyDown}
                    autoFocus
                />

                {/* 项目选择 */}
                <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground w-12">项目</span>
                    <select
                        value={projectId || ''}
                        onChange={(e) => setProjectId(e.target.value || null)}
                        className="flex-1 bg-background border rounded px-2 py-1 text-xs"
                    >
                        <option value="">无</option>
                        {projects.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                    </select>
                </div>

                {/* 时间设置开关 */}
                <div className="flex items-center justify-between">
                    <label className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        设置时间
                    </label>
                    <input
                        type="checkbox"
                        checked={showTimeSettings}
                        onChange={(e) => setShowTimeSettings(e.target.checked)}
                        className="h-4 w-4 rounded border-border"
                    />
                </div>

                {/* 时间选择器 */}
                {showTimeSettings && (
                    <div className="space-y-2 p-2 bg-muted/30 rounded-lg">
                        <div className="flex items-center gap-2 text-xs">
                            <span className="w-12 text-muted-foreground">开始</span>
                            <select
                                value={startHour}
                                onChange={(e) => setStartHour(e.target.value)}
                                className="bg-background border rounded px-2 py-1 text-xs"
                            >
                                {Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0')).map(h => (
                                    <option key={h} value={h}>{h}</option>
                                ))}
                            </select>
                            <span>:</span>
                            <select
                                value={startMinute}
                                onChange={(e) => setStartMinute(e.target.value)}
                                className="bg-background border rounded px-2 py-1 text-xs"
                            >
                                {['00', '15', '30', '45'].map(m => (
                                    <option key={m} value={m}>{m}</option>
                                ))}
                            </select>
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                            <span className="w-12 text-muted-foreground">结束</span>
                            <select
                                value={endHour}
                                onChange={(e) => setEndHour(e.target.value)}
                                className="bg-background border rounded px-2 py-1 text-xs"
                            >
                                {Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, '0')).map(h => (
                                    <option key={h} value={h}>{h}</option>
                                ))}
                            </select>
                            <span>:</span>
                            <select
                                value={endMinute}
                                onChange={(e) => setEndMinute(e.target.value)}
                                className="bg-background border rounded px-2 py-1 text-xs"
                            >
                                {['00', '15', '30', '45'].map(m => (
                                    <option key={m} value={m}>{m}</option>
                                ))}
                            </select>
                        </div>

                        {/* 提醒设置 */}
                        <div className="flex items-center justify-between pt-1 border-t border-border/50">
                            <label className="text-xs text-muted-foreground flex items-center gap-1">
                                <Bell className="h-3 w-3" />
                                提醒
                            </label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={enableReminder}
                                    onChange={(e) => setEnableReminder(e.target.checked)}
                                    className="h-3 w-3 rounded border-border"
                                />
                                {enableReminder && (
                                    <select
                                        value={reminderMinutes}
                                        onChange={(e) => setReminderMinutes(e.target.value)}
                                        className="bg-background border rounded px-2 py-1 text-xs"
                                    >
                                        <option value="5">5分钟前</option>
                                        <option value="10">10分钟前</option>
                                        <option value="15">15分钟前</option>
                                        <option value="30">30分钟前</option>
                                        <option value="60">1小时前</option>
                                    </select>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <div className="flex justify-end gap-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onOpenChange(false)}
                    >
                        取消
                    </Button>
                    <Button
                        size="sm"
                        onClick={handleCreate}
                        disabled={!title.trim() || creating}
                    >
                        {creating ? '创建中...' : '创建'}
                    </Button>
                </div>
            </div>
        </div>
    )
}
