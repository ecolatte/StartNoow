import type { ExecutionBoardLaneId } from './execution-board-filters'

export type RuntimeSessionBadge = {
    label: string
    tone: 'resume' | 'start'
}

type RuntimeSessionBadgeInput = {
    executionState?: string | null
    laneId?: ExecutionBoardLaneId | null
    runtimeSessionResumable?: boolean | null
}

export function getRuntimeEngineLabel(runtimeEngine: string | null | undefined): string | null {
    return typeof runtimeEngine === 'string' && runtimeEngine.trim().length > 0
        ? runtimeEngine.trim()
        : null
}

export function resolveRuntimeSessionBadge(
    input: RuntimeSessionBadgeInput
): RuntimeSessionBadge | null {
    const isWaitingLocalPickup = input.executionState === 'WAITING_LOCAL_PICKUP'
        || input.laneId === 'WAITING_LOCAL_PICKUP'

    if (isWaitingLocalPickup) {
        return input.runtimeSessionResumable === true
            ? { label: '继续执行', tone: 'resume' }
            : { label: '新启动', tone: 'start' }
    }

    if (input.runtimeSessionResumable === true) {
        return { label: '可续跑', tone: 'resume' }
    }

    return null
}

export function resolveWaitingLocalPickupStatusLabel(
    runtimeSessionResumable: boolean | null | undefined
): string {
    return runtimeSessionResumable === true ? '待继续执行' : '待本地启动'
}
