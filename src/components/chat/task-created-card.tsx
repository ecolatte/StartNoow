'use client'

import * as React from 'react'
import { format, isSameDay } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { ArrowUpRight, ListTodo, UserRound } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { buildTaskDetailUrl } from '@/lib/navigation/task-detail'
import { cn } from '@/lib/utils'

interface TaskCreatedCardProps {
    taskId?: string | null
    title: string
    projectId?: string | null
    startTime?: string | Date | null
    endTime?: string | Date | null
    dueDate?: string | Date | null
    assigneeName?: string | null
    assigneeNames?: string[] | null
    projectName?: string | null
    projectColor?: string | null
    className?: string
    interactive?: boolean
}

export function TaskCreatedCard({
    taskId,
    title,
    projectId,
    startTime,
    endTime,
    dueDate,
    assigneeName,
    assigneeNames,
    projectName,
    projectColor,
    className,
    interactive = true
}: TaskCreatedCardProps) {
    const router = useRouter()
    const canOpenTask = interactive && Boolean(taskId)

    const parseDate = (date: string | Date | null | undefined) => {
        if (!date) return null
        const parsed = new Date(date)
        return Number.isNaN(parsed.getTime()) ? null : parsed
    }

    const start = parseDate(startTime)
    const end = parseDate(endTime)
    const due = parseDate(dueDate)

    const timeDisplay = (() => {
        if (start && end) {
            const endPattern = isSameDay(start, end) ? 'HH:mm' : 'M月d日 HH:mm'
            return `${format(start, 'M月d日 HH:mm', { locale: zhCN })} - ${format(end, endPattern, { locale: zhCN })}`
        }

        if (start) {
            return format(start, 'M月d日 HH:mm', { locale: zhCN })
        }

        if (due) {
            return `截止 ${format(due, 'M月d日 HH:mm', { locale: zhCN })}`
        }

        return null
    })()

    const people = React.useMemo(() => {
        const names = [
            ...(assigneeNames ?? []),
            assigneeName,
        ]
            .map((name) => name?.trim())
            .filter((name): name is string => Boolean(name))

        return [...new Set(names)]
    }, [assigneeName, assigneeNames])

    const handleClick = () => {
        if (!canOpenTask || !taskId) return
        router.push(buildTaskDetailUrl({
            taskId,
            returnTrail: projectId && projectName
                ? [
                    { label: '项目', href: '/dashboard?view=projects' },
                    { label: projectName, href: `/dashboard?view=project&id=${projectId}` },
                ]
                : [{ label: '任务', href: '/dashboard?view=my-tasks' }],
            source: projectId ? 'project' : undefined,
            sourceProjectId: projectId ?? undefined,
            sourceProjectName: projectName ?? undefined,
        }))
    }

    const content = (
        <>
            <div className="flex items-start gap-2">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
                    <ListTodo className="h-3 w-3" />
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                        <div className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-snug text-foreground">
                            {title}
                        </div>
                        {canOpenTask && (
                            <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
                        )}
                    </div>
                    {projectName && (
                        <Badge
                            variant="secondary"
                            className="mt-1 max-w-full justify-start gap-1 text-xs font-normal"
                        >
                            <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: projectColor ?? undefined }}
                            />
                            <span className="min-w-0 truncate">{projectName}</span>
                        </Badge>
                    )}
                </div>
            </div>

            {(timeDisplay || people.length > 0) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-6 text-xs text-muted-foreground">
                    {timeDisplay && (
                        <span className="ml-0.5 inline-flex min-w-0 items-center gap-1">
                            <span className="min-w-0 truncate" title={timeDisplay}>
                                {timeDisplay}
                            </span>
                        </span>
                    )}
                    {people.length > 0 && (
                        <span className="inline-flex min-w-0 items-center gap-1">
                            <UserRound className="h-3.5 w-3.5 shrink-0 opacity-70" />
                            <span className="min-w-0 truncate" title={people.join('、')}>
                                {people.join('、')}
                            </span>
                        </span>
                    )}
                </div>
            )}
        </>
    )

    if (!canOpenTask) {
        return (
            <div
                className={cn(
                    "group w-full rounded-lg border border-border/60 bg-card px-2.5 py-1.5 text-left text-card-foreground",
                    className
                )}
            >
                {content}
            </div>
        )
    }

    return (
        <button
            type="button"
            onClick={handleClick}
            className={cn(
                "group w-full rounded-lg border border-border/60 bg-card px-2.5 py-1.5 text-left text-card-foreground",
                "transition-colors hover:border-primary/30 hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                className
            )}
            aria-label={`查看任务：${title}`}
        >
            {content}
        </button>
    )
}
