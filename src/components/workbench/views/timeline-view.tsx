'use client'

import * as React from 'react'
import { BarChart3, List, Inbox } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip'
import { DailyTimeline } from '@/components/dashboard'
import { useUIStore } from '@/stores/ui-store'
import type { MyTask, CrossWorkspaceProject } from '@/app/actions/dashboard'
import { doesTaskIntersectDisplayedDates } from '@/lib/task-schedule'

interface TimelineViewProps {
    tasks: MyTask[]
    inboxTasks: MyTask[]
    completedTasks: MyTask[]
    projects: CrossWorkspaceProject[]
    selectedProjectId?: string | null
    workspaceId?: string
    onTaskUpdate: (taskId: string, startTime: Date, endTime: Date) => void
    onTaskComplete: (taskId: string, newStatus: MyTask['status']) => void
    onTaskCreate: (task: MyTask) => void
    onRefresh: () => Promise<void>
}

export function TimelineView({
    tasks,
    inboxTasks,
    completedTasks,
    projects,
    selectedProjectId,
    workspaceId,
    onTaskUpdate,
    onTaskComplete,
    onTaskCreate,
    onRefresh,
}: TimelineViewProps) {
    const {
        selectedDate: storedDate,
        setSelectedDate,
        showDashboardTodo,
        toggleDashboardTodo,
        isDualDayView,
        isListView,
        toggleListView,
    } = useUIStore()

    // Ensure selectedDate is a Date object (zustand persist serializes dates)
    const selectedDate = React.useMemo(() => {
        if (storedDate instanceof Date) return storedDate
        if (typeof storedDate === 'string') return new Date(storedDate)
        return new Date()
    }, [storedDate])

    // 过滤当天任务
    const filteredTasks = React.useMemo(() => {
        return tasks.filter(task => {
            if (!task.startTime) return false
            return doesTaskIntersectDisplayedDates(task, selectedDate, isDualDayView)
        })
    }, [tasks, selectedDate, isDualDayView])

    const filteredCompletedTasks = React.useMemo(() => {
        return completedTasks.filter(task => {
            if (!task.startTime && !task.dueDate) return true
            return doesTaskIntersectDisplayedDates(task, selectedDate, isDualDayView)
        })
    }, [completedTasks, selectedDate, isDualDayView])

    return (
        <DailyTimeline
            isListView={isListView}
            tasks={filteredTasks}
            inboxTasks={showDashboardTodo ? inboxTasks : []}
            completedTasks={filteredCompletedTasks}
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
            onTaskUpdate={onTaskUpdate}
            onTaskComplete={onTaskComplete}
            onTaskCreate={onTaskCreate}
            onRefresh={onRefresh}
            showTodoPanel={showDashboardTodo}
            projects={projects.map(p => ({ id: p.id, name: p.name, color: p.color }))}
            selectedProjectId={selectedProjectId ?? undefined}
            workspaceId={workspaceId}
            toolbarActions={
                <>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant={isListView ? "secondary" : "ghost"}
                                size="icon"
                                className="h-7 w-7"
                                onClick={toggleListView}
                            >
                                {isListView ? <BarChart3 className="h-4 w-4 rotate-90" /> : <List className="h-4 w-4" />}
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                            {isListView ? '切换到日程' : '切换到列表视图'}
                        </TooltipContent>
                    </Tooltip>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant={showDashboardTodo ? "secondary" : "ghost"}
                                size="icon"
                                className="h-7 w-7"
                                onClick={toggleDashboardTodo}
                            >
                                <Inbox className="h-4 w-4" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">
                            {showDashboardTodo ? '隐藏待分配任务' : '显示待分配任务'}
                        </TooltipContent>
                    </Tooltip>
                </>
            }
        />
    )
}

export default TimelineView
