type TaskOrderingLike = {
    id: string
    order: number
    createdAt: Date
    startTime: Date | null
    endTime: Date | null
}

function getTaskOrderingRank(task: TaskOrderingLike): number {
    if (task.startTime) return 0
    if (task.endTime) return 1
    return 2
}

function getTaskOrderingTime(task: TaskOrderingLike): number {
    const effectiveTime = task.startTime ?? task.endTime
    return effectiveTime ? effectiveTime.getTime() : Number.POSITIVE_INFINITY
}

export function sortTasksByDefaultSchedule<T extends TaskOrderingLike>(tasks: T[]): T[] {
    return [...tasks].sort((left, right) => {
        const leftRank = getTaskOrderingRank(left)
        const rightRank = getTaskOrderingRank(right)

        if (leftRank !== rightRank) {
            return leftRank - rightRank
        }

        const leftTime = getTaskOrderingTime(left)
        const rightTime = getTaskOrderingTime(right)
        if (leftTime !== rightTime) {
            return leftTime - rightTime
        }

        if (left.order !== right.order) {
            return left.order - right.order
        }

        const createdAtDiff = left.createdAt.getTime() - right.createdAt.getTime()
        if (createdAtDiff !== 0) {
            return createdAtDiff
        }

        return left.id.localeCompare(right.id)
    })
}
