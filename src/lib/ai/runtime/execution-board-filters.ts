export type ExecutionBoardLaneId =
    | 'WAITING_LOCAL_PICKUP'
    | 'ACTIVE'
    | 'BLOCKED'
    | 'COMPLETED'
    | 'FAILED'
    | 'CANCELED'

export type ExecutionBoardOverview = {
    waitingPickupCount: number
    activeCount: number
    blockedCount: number
    completedTodayCount: number
    trackedTaskCount: number
}

export type ExecutionBoardEmployeeStat = {
    employeeId: string
    employeeName: string
    activeCount: number
    waitingPickupCount: number
    blockedCount: number
    completedTodayCount: number
}

export type ExecutionBoardRepositoryStat = {
    repositoryId: string | null
    repositoryName: string
    provider: string | null
    defaultBranch: string | null
    repositoryPathHint: string | null
    bindingStatus: string | null
    docSyncBindingCount: number
    syncedDocCount: number
    pendingSyncDocCount: number
    conflictedDocCount: number
    erroredDocCount: number
    taskCount: number
    waitingPickupCount: number
    activeCount: number
    blockedCount: number
    completedCount: number
    failedCount: number
    canceledCount: number
}

export type ExecutionBoardFilterOption = {
    value: string
    label: string
}

export type ExecutionBoardFilterCardLike = {
    laneId: ExecutionBoardLaneId
    aiEmployeeId: string | null
    aiEmployeeName: string
    projectId: string | null
    projectName: string
    repositoryId: string | null
    repositoryName: string
    repositoryProvider: string | null
    finishedAt: string | null
}

export type ExecutionBoardLaneLike<TItem> = {
    id: ExecutionBoardLaneId
    label: string
    count: number
    items: TItem[]
}

export type ExecutionBoardFilters = {
    statusFilter?: string
    employeeFilter?: string
    projectFilter?: string
    repositoryFilter?: string
}

export const EXECUTION_BOARD_FILTER_ALL = 'ALL'
export const EXECUTION_BOARD_FILTER_UNASSIGNED_EMPLOYEE = '__UNASSIGNED_EMPLOYEE__'
export const EXECUTION_BOARD_FILTER_INBOX_PROJECT = '__INBOX_PROJECT__'
export const EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY = '__UNBOUND_REPOSITORY__'

function compareOptionLabels(
    left: ExecutionBoardFilterOption,
    right: ExecutionBoardFilterOption,
    specialValue: string
): number {
    if (left.value === specialValue && right.value !== specialValue) {
        return 1
    }

    if (left.value !== specialValue && right.value === specialValue) {
        return -1
    }

    return left.label.localeCompare(right.label, 'zh-CN')
}

export function describeExecutionBoardRepository(
    provider: string | null | undefined,
    repositoryName: string
): string {
    if (!provider) {
        return repositoryName
    }

    return `${provider.toUpperCase()} / ${repositoryName}`
}

export function isTodayRuntimeTimestamp(
    value: string | null | undefined,
    now: Date = new Date()
): boolean {
    if (!value) {
        return false
    }

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return false
    }

    const today = new Date(now)
    today.setHours(0, 0, 0, 0)
    return date.getTime() >= today.getTime()
}

export function flattenExecutionBoardLanes<TItem extends Omit<ExecutionBoardFilterCardLike, 'laneId'>>(
    lanes: Array<ExecutionBoardLaneLike<TItem>>
): Array<TItem & { laneId: ExecutionBoardLaneId }> {
    return lanes.flatMap((lane) =>
        lane.items.map((item) => ({
            ...item,
            laneId: lane.id,
        }))
    )
}

export function buildExecutionBoardStatusOptions<TItem>(
    lanes: Array<ExecutionBoardLaneLike<TItem>>
): ExecutionBoardFilterOption[] {
    return lanes.map((lane) => ({
        value: lane.id,
        label: lane.label,
    }))
}

export function buildExecutionBoardEmployeeOptions<TItem extends ExecutionBoardFilterCardLike>(
    items: TItem[]
): ExecutionBoardFilterOption[] {
    const options = new Map<string, string>()

    for (const item of items) {
        options.set(
            item.aiEmployeeId ?? EXECUTION_BOARD_FILTER_UNASSIGNED_EMPLOYEE,
            item.aiEmployeeName
        )
    }

    return Array.from(options.entries())
        .map(([value, label]) => ({ value, label }))
        .sort((left, right) =>
            compareOptionLabels(left, right, EXECUTION_BOARD_FILTER_UNASSIGNED_EMPLOYEE)
        )
}

export function buildExecutionBoardProjectOptions<TItem extends ExecutionBoardFilterCardLike>(
    items: TItem[]
): ExecutionBoardFilterOption[] {
    const options = new Map<string, string>()

    for (const item of items) {
        options.set(
            item.projectId ?? EXECUTION_BOARD_FILTER_INBOX_PROJECT,
            item.projectName
        )
    }

    return Array.from(options.entries())
        .map(([value, label]) => ({ value, label }))
        .sort((left, right) =>
            compareOptionLabels(left, right, EXECUTION_BOARD_FILTER_INBOX_PROJECT)
        )
}

export function buildExecutionBoardRepositoryOptions<TItem extends ExecutionBoardFilterCardLike>(
    items: TItem[],
    seed: Array<{
        repositoryId: string | null
        repositoryName: string
        repositoryProvider?: string | null
    }> = []
): ExecutionBoardFilterOption[] {
    const options = new Map<string, string>()

    for (const item of seed) {
        options.set(
            item.repositoryId ?? EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY,
            describeExecutionBoardRepository(item.repositoryProvider ?? null, item.repositoryName)
        )
    }

    for (const item of items) {
        options.set(
            item.repositoryId ?? EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY,
            describeExecutionBoardRepository(item.repositoryProvider, item.repositoryName)
        )
    }

    return Array.from(options.entries())
        .map(([value, label]) => ({ value, label }))
        .sort((left, right) =>
            compareOptionLabels(left, right, EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY)
        )
}

export function filterExecutionBoardItems<TItem extends ExecutionBoardFilterCardLike>(
    items: TItem[],
    filters: ExecutionBoardFilters
): TItem[] {
    return items.filter((item) => {
        if (filters.statusFilter && filters.statusFilter !== EXECUTION_BOARD_FILTER_ALL && item.laneId !== filters.statusFilter) {
            return false
        }

        if (
            filters.employeeFilter
            && filters.employeeFilter !== EXECUTION_BOARD_FILTER_ALL
            && (item.aiEmployeeId ?? EXECUTION_BOARD_FILTER_UNASSIGNED_EMPLOYEE) !== filters.employeeFilter
        ) {
            return false
        }

        if (
            filters.projectFilter
            && filters.projectFilter !== EXECUTION_BOARD_FILTER_ALL
            && (item.projectId ?? EXECUTION_BOARD_FILTER_INBOX_PROJECT) !== filters.projectFilter
        ) {
            return false
        }

        if (
            filters.repositoryFilter
            && filters.repositoryFilter !== EXECUTION_BOARD_FILTER_ALL
            && (item.repositoryId ?? EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY) !== filters.repositoryFilter
        ) {
            return false
        }

        return true
    })
}

export function rebuildExecutionBoardLanes<
    TBaseItem extends Omit<ExecutionBoardFilterCardLike, 'laneId'>,
    TFilteredItem extends TBaseItem & { laneId: ExecutionBoardLaneId },
>(
    lanes: Array<ExecutionBoardLaneLike<TBaseItem>>,
    items: TFilteredItem[]
): Array<ExecutionBoardLaneLike<TFilteredItem>> {
    return lanes.map((lane) => {
        const laneItems = items.filter((item) => item.laneId === lane.id)
        return {
            id: lane.id,
            label: lane.label,
            count: laneItems.length,
            items: laneItems,
        }
    })
}

export function computeExecutionBoardOverview<TItem extends ExecutionBoardFilterCardLike>(
    lanes: Array<ExecutionBoardLaneLike<TItem>>,
    items: TItem[],
    now: Date = new Date()
): ExecutionBoardOverview {
    return {
        waitingPickupCount: lanes.find((lane) => lane.id === 'WAITING_LOCAL_PICKUP')?.count ?? 0,
        activeCount: lanes.find((lane) => lane.id === 'ACTIVE')?.count ?? 0,
        blockedCount: lanes.find((lane) => lane.id === 'BLOCKED')?.count ?? 0,
        completedTodayCount: items.filter((item) => item.laneId === 'COMPLETED' && isTodayRuntimeTimestamp(item.finishedAt, now)).length,
        trackedTaskCount: items.length,
    }
}

export function buildExecutionBoardEmployeeStats<TItem extends ExecutionBoardFilterCardLike>(
    items: TItem[],
    now: Date = new Date()
): ExecutionBoardEmployeeStat[] {
    const stats = new Map<string, ExecutionBoardEmployeeStat>()

    for (const item of items) {
        if (!item.aiEmployeeId) {
            continue
        }

        const record = stats.get(item.aiEmployeeId) ?? {
            employeeId: item.aiEmployeeId,
            employeeName: item.aiEmployeeName,
            activeCount: 0,
            waitingPickupCount: 0,
            blockedCount: 0,
            completedTodayCount: 0,
        }

        switch (item.laneId) {
            case 'ACTIVE':
                record.activeCount += 1
                break
            case 'WAITING_LOCAL_PICKUP':
                record.waitingPickupCount += 1
                break
            case 'BLOCKED':
                record.blockedCount += 1
                break
            case 'COMPLETED':
                if (isTodayRuntimeTimestamp(item.finishedAt, now)) {
                    record.completedTodayCount += 1
                }
                break
        }

        stats.set(item.aiEmployeeId, record)
    }

    return Array.from(stats.values()).sort((left, right) =>
        right.activeCount - left.activeCount
        || right.completedTodayCount - left.completedTodayCount
        || left.employeeName.localeCompare(right.employeeName, 'zh-CN')
    )
}

export function buildFilteredExecutionBoardRepositoryStats<TItem extends ExecutionBoardFilterCardLike>(
    items: TItem[],
    baseStats: ExecutionBoardRepositoryStat[],
    repositoryFilter: string
): ExecutionBoardRepositoryStat[] {
    const stats = new Map<string, ExecutionBoardRepositoryStat>()

    for (const base of baseStats) {
        const key = base.repositoryId ?? EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY
        stats.set(key, {
            ...base,
            taskCount: 0,
            waitingPickupCount: 0,
            activeCount: 0,
            blockedCount: 0,
            completedCount: 0,
            failedCount: 0,
            canceledCount: 0,
        })
    }

    for (const item of items) {
        const key = item.repositoryId ?? EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY
        const record = stats.get(key) ?? {
            repositoryId: item.repositoryId ?? null,
            repositoryName: item.repositoryName,
            provider: item.repositoryProvider ?? null,
            defaultBranch: null,
            repositoryPathHint: null,
            bindingStatus: null,
            docSyncBindingCount: 0,
            syncedDocCount: 0,
            pendingSyncDocCount: 0,
            conflictedDocCount: 0,
            erroredDocCount: 0,
            taskCount: 0,
            waitingPickupCount: 0,
            activeCount: 0,
            blockedCount: 0,
            completedCount: 0,
            failedCount: 0,
            canceledCount: 0,
        }

        record.taskCount += 1

        switch (item.laneId) {
            case 'WAITING_LOCAL_PICKUP':
                record.waitingPickupCount += 1
                break
            case 'ACTIVE':
                record.activeCount += 1
                break
            case 'BLOCKED':
                record.blockedCount += 1
                break
            case 'COMPLETED':
                record.completedCount += 1
                break
            case 'FAILED':
                record.failedCount += 1
                break
            case 'CANCELED':
                record.canceledCount += 1
                break
        }

        stats.set(key, record)
    }

    return Array.from(stats.values())
        .filter((record) =>
            record.taskCount > 0
            || (
                repositoryFilter !== EXECUTION_BOARD_FILTER_ALL
                && (record.repositoryId ?? EXECUTION_BOARD_FILTER_UNBOUND_REPOSITORY) === repositoryFilter
            )
        )
        .sort((left, right) =>
            right.taskCount - left.taskCount
            || right.blockedCount - left.blockedCount
            || left.repositoryName.localeCompare(right.repositoryName, 'zh-CN')
        )
}
