'use client'

export interface TaskMutationSummary {
    created: number
    updated: number
    deleted: number
}

export interface TaskMutationToolInvocation {
    toolCallId?: string
    toolName: string
    args?: Record<string, unknown>
    result?: unknown
    state?: string
    displayMutationSummary?: TaskMutationSummary
}

export type DisplayToolInvocation<T extends TaskMutationToolInvocation = TaskMutationToolInvocation> = T & {
    displayMutationSummary?: TaskMutationSummary
}

export function coercePositiveInteger(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null
    const normalized = Math.trunc(value)
    return normalized > 0 ? normalized : null
}

function emptyTaskMutationSummary(): TaskMutationSummary {
    return { created: 0, updated: 0, deleted: 0 }
}

export function isEmptyTaskMutationSummary(summary: TaskMutationSummary): boolean {
    return summary.created === 0 && summary.updated === 0 && summary.deleted === 0
}

export function isToolResultFailure(tool: TaskMutationToolInvocation): boolean {
    return tool.state === 'error' || getRecordValue(tool.result, 'success') === false
}

function getBatchManageTaskSummary(tool: TaskMutationToolInvocation): TaskMutationSummary | null {
    const summary = getRecordValue(getRecordValue(tool.result, 'data'), 'summary')
    if (summary) {
        return {
            created: coercePositiveInteger(getRecordValue(summary, 'created')) ?? 0,
            updated: coercePositiveInteger(getRecordValue(summary, 'updated')) ?? 0,
            deleted: coercePositiveInteger(getRecordValue(summary, 'deleted')) ?? 0,
        }
    }

    const operations = Array.isArray(tool.args?.operations) ? tool.args.operations : []
    if (operations.length === 0) return null

    return operations.reduce<TaskMutationSummary>((acc, operation) => {
        if (operation?.action === 'create') acc.created += 1
        if (operation?.action === 'update') acc.updated += 1
        if (operation?.action === 'delete') acc.deleted += 1
        return acc
    }, emptyTaskMutationSummary())
}

export function getTaskMutationSummary(tool: TaskMutationToolInvocation): TaskMutationSummary | null {
    if (tool.displayMutationSummary) return tool.displayMutationSummary
    if (isToolResultFailure(tool)) return null

    switch (tool.toolName) {
        case 'createTask':
        case 'confirmAiEngineeringTaskProposal':
            return { created: 1, updated: 0, deleted: 0 }
        case 'deleteTask':
            return { created: 0, updated: 0, deleted: 1 }
        case 'updateTask':
        case 'updateTaskSchedule':
            return { created: 0, updated: 1, deleted: 0 }
        case 'applyTaskScheduleShift': {
            const count = coercePositiveInteger(getRecordValue(getRecordValue(tool.result, 'data'), 'changeCount'))
                ?? coercePositiveInteger(getArrayLength(tool.args?.changes))
                ?? 1
            return { created: 0, updated: count, deleted: 0 }
        }
        case 'batchManageTasks':
            return getBatchManageTaskSummary(tool)
        default:
            return null
    }
}

function getRecordValue(value: unknown, key: string): unknown {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
    return (value as Record<string, unknown>)[key]
}

function getArrayLength(value: unknown): number | null {
    return Array.isArray(value) ? value.length : null
}

function countSuccessfulScheduleUpdates(tools: TaskMutationToolInvocation[]): number {
    const successful = tools.filter(tool => !isToolResultFailure(tool) && tool.state === 'result').length
    return successful > 0 ? successful : tools.length
}

export function aggregateTaskScheduleDisplayTools<T extends TaskMutationToolInvocation>(
    tools: T[]
): Array<DisplayToolInvocation<T>> {
    const scheduleTools = tools.filter(tool => tool.toolName === 'updateTaskSchedule' && !isToolResultFailure(tool))
    if (scheduleTools.length <= 1) {
        return tools as Array<DisplayToolInvocation<T>>
    }

    const hasPending = scheduleTools.some(tool => tool.state === 'pending')
    const updateCount = hasPending ? scheduleTools.length : countSuccessfulScheduleUpdates(scheduleTools)
    const firstScheduleTool = scheduleTools[0]
    let insertedScheduleGroup = false

    return tools.reduce<Array<DisplayToolInvocation<T>>>((acc, tool, index) => {
        if (tool.toolName !== 'updateTaskSchedule' || isToolResultFailure(tool)) {
            acc.push(tool as DisplayToolInvocation<T>)
            return acc
        }

        if (insertedScheduleGroup) {
            return acc
        }

        insertedScheduleGroup = true
        acc.push({
            ...firstScheduleTool,
            toolCallId: `aggregated-updateTaskSchedule-${firstScheduleTool.toolCallId || index}`,
            args: {
                ...firstScheduleTool.args,
                count: updateCount,
            },
            result: hasPending
                ? firstScheduleTool.result
                : {
                    success: true,
                    message: `任务排期已更新 ${updateCount} 项`,
                    data: {
                        count: updateCount,
                    },
                },
            state: hasPending ? 'pending' : 'result',
            displayMutationSummary: {
                created: 0,
                updated: updateCount,
                deleted: 0,
            },
        } as DisplayToolInvocation<T>)

        return acc
    }, [])
}

export function TaskMutationCounts({ summary }: { summary: TaskMutationSummary }) {
    if (isEmptyTaskMutationSummary(summary)) return null

    return (
        <span className="inline-flex shrink-0 items-center gap-1">
            {summary.created > 0 && (
                <span className="text-[11px] font-semibold leading-none text-green-600 dark:text-green-400">
                    +{summary.created}
                </span>
            )}
            {summary.updated > 0 && (
                <span className="text-[11px] font-semibold leading-none text-amber-600 dark:text-amber-400">
                    {summary.updated}
                </span>
            )}
            {summary.deleted > 0 && (
                <span className="text-[11px] font-semibold leading-none text-red-600 dark:text-red-400">
                    -{summary.deleted}
                </span>
            )}
        </span>
    )
}
