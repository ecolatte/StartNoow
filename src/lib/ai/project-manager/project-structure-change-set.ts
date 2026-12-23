import type { Prisma, TaskPriority } from '@prisma/client'
import { generateTaskId } from '@/lib/identifier'

type BlueprintLike = {
    name: string
    phases: Array<{
        title: string
        startDate?: string
        endDate?: string
        tasks: Array<{
            title: string
            description?: string
            priority?: TaskPriority
            startTime?: string
            endTime?: string
            dueDate?: string
            subtasks: Array<{
                title: string
            }>
        }>
    }>
}

type ExistingProjectStructureTask = {
    id: string
    title: string
    description: string | null
    priority: TaskPriority
    startTime: Date | null
    endTime: Date | null
    dueDate: Date | null
    order: number
    phaseId: string | null
    parentId: string | null
    number: number
    subtasks: ExistingProjectStructureTask[]
}

export type ExistingProjectStructurePhase = {
    id: string
    name: string
    order: number
    startDate: Date | null
    endDate: Date | null
    tasks: ExistingProjectStructureTask[]
}

export type ExistingProjectStructureSnapshot = {
    projectId: string
    phases: ExistingProjectStructurePhase[]
    unphasedTasks: ExistingProjectStructureTask[]
}

type TargetProjectStructureSubtask = {
    key: string
    parentTaskKey: string
    phaseKey: string
    title: string
    order: number
}

type TargetProjectStructureTask = {
    key: string
    phaseKey: string
    title: string
    description: string | null
    priority: TaskPriority
    startTime: string | null
    endTime: string | null
    dueDate: string | null
    order: number
    subtasks: TargetProjectStructureSubtask[]
}

type TargetProjectStructurePhase = {
    key: string
    title: string
    order: number
    startDate: string | null
    endDate: string | null
    tasks: TargetProjectStructureTask[]
}

type ProjectStructureOperation = {
    entityType: 'PHASE' | 'TASK' | 'SUBTASK'
    action: 'CREATE' | 'UPDATE' | 'MOVE' | 'DELETE'
    entityId?: string
    title: string
    before?: Record<string, unknown> | null
    after?: Record<string, unknown> | null
}

type PhaseMatch = {
    existing: ExistingProjectStructurePhase
    target: TargetProjectStructurePhase
}

type TaskMatch = {
    existing: ExistingProjectStructureTask
    target: TargetProjectStructureTask
}

type SubtaskMatch = {
    existing: ExistingProjectStructureTask
    target: TargetProjectStructureSubtask
    parentTaskKey: string
}

type ProjectStructureChangeStats = {
    phases: {
        created: number
        updated: number
        moved: number
        deleted: number
    }
    tasks: {
        created: number
        updated: number
        moved: number
        deleted: number
    }
    subtasks: {
        created: number
        updated: number
        moved: number
        deleted: number
    }
}

export type ProjectStructureSyncPlan = {
    summary: string
    payload: {
        blueprintName: string
        previousStructure: Record<string, unknown>
        targetStructure: Record<string, unknown>
        operations: ProjectStructureOperation[]
        stats: ProjectStructureChangeStats
    }
    stats: ProjectStructureChangeStats
    phaseMatches: PhaseMatch[]
    phaseCreates: TargetProjectStructurePhase[]
    phaseDeletes: ExistingProjectStructurePhase[]
    rootTaskMatches: TaskMatch[]
    rootTaskCreates: TargetProjectStructureTask[]
    rootTaskDeletes: ExistingProjectStructureTask[]
    subtaskMatches: SubtaskMatch[]
    subtaskCreates: TargetProjectStructureSubtask[]
    subtaskDeletes: ExistingProjectStructureTask[]
    targetPhases: TargetProjectStructurePhase[]
}

function normalizeTitle(value: string): string {
    return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

function normalizeOptionalText(value: string | null | undefined): string | null {
    const trimmed = value?.trim()
    return trimmed ? trimmed : null
}

function toIsoString(value: string | Date | null | undefined): string | null {
    if (!value) {
        return null
    }

    const date = value instanceof Date ? value : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function buildTargetProjectStructure(blueprint: BlueprintLike): TargetProjectStructurePhase[] {
    return blueprint.phases.map((phase, phaseIndex) => {
        const phaseKey = `phase:${phaseIndex}`
        const tasks = phase.tasks.map((task, taskIndex) => {
            const taskKey = `task:${phaseIndex}:${taskIndex}`
            const subtasks = task.subtasks.map((subtask, subtaskIndex) => ({
                key: `subtask:${phaseIndex}:${taskIndex}:${subtaskIndex}`,
                parentTaskKey: taskKey,
                phaseKey,
                title: subtask.title.trim(),
                order: subtaskIndex,
            }))

            return {
                key: taskKey,
                phaseKey,
                title: task.title.trim(),
                description: normalizeOptionalText(task.description),
                priority: task.priority ?? 'NONE',
                startTime: toIsoString(task.startTime),
                endTime: toIsoString(task.endTime),
                dueDate: toIsoString(task.dueDate),
                order: taskIndex,
                subtasks,
            } satisfies TargetProjectStructureTask
        })

        return {
            key: phaseKey,
            title: phase.title.trim(),
            order: phaseIndex,
            startDate: toIsoString(phase.startDate),
            endDate: toIsoString(phase.endDate),
            tasks,
        } satisfies TargetProjectStructurePhase
    })
}

function serializeExistingTask(task: ExistingProjectStructureTask): Record<string, unknown> {
    return {
        id: task.id,
        title: task.title,
        description: task.description,
        priority: task.priority,
        startTime: toIsoString(task.startTime),
        endTime: toIsoString(task.endTime),
        dueDate: toIsoString(task.dueDate),
        order: task.order,
        phaseId: task.phaseId,
        parentId: task.parentId,
        number: task.number,
        subtasks: task.subtasks.map(serializeExistingTask),
    }
}

function serializeTargetTask(task: TargetProjectStructureTask): Record<string, unknown> {
    return {
        key: task.key,
        title: task.title,
        description: task.description,
        priority: task.priority,
        startTime: task.startTime,
        endTime: task.endTime,
        dueDate: task.dueDate,
        order: task.order,
        phaseKey: task.phaseKey,
        subtasks: task.subtasks.map((subtask) => ({
            key: subtask.key,
            title: subtask.title,
            order: subtask.order,
            phaseKey: subtask.phaseKey,
            parentTaskKey: subtask.parentTaskKey,
        })),
    }
}

function serializeExistingStructure(
    existing: ExistingProjectStructureSnapshot
): Record<string, unknown> {
    return {
        projectId: existing.projectId,
        phases: existing.phases.map((phase) => ({
            id: phase.id,
            title: phase.name,
            order: phase.order,
            startDate: toIsoString(phase.startDate),
            endDate: toIsoString(phase.endDate),
            tasks: phase.tasks.map(serializeExistingTask),
        })),
        unphasedTasks: existing.unphasedTasks.map(serializeExistingTask),
    }
}

function serializeTargetStructure(phases: TargetProjectStructurePhase[]): Record<string, unknown> {
    return {
        phases: phases.map((phase) => ({
            key: phase.key,
            title: phase.title,
            order: phase.order,
            startDate: phase.startDate,
            endDate: phase.endDate,
            tasks: phase.tasks.map(serializeTargetTask),
        })),
    }
}

function pairUniqueMatches<TExisting, TTarget>(
    existingItems: TExisting[],
    targetItems: TTarget[],
    getExistingKey: (item: TExisting) => string,
    getTargetKey: (item: TTarget) => string
): Array<{ existing: TExisting; target: TTarget }> {
    const existingByKey = new Map<string, TExisting[]>()
    const targetByKey = new Map<string, TTarget[]>()

    for (const item of existingItems) {
        const key = getExistingKey(item)
        if (!key) continue
        existingByKey.set(key, [...(existingByKey.get(key) ?? []), item])
    }

    for (const item of targetItems) {
        const key = getTargetKey(item)
        if (!key) continue
        targetByKey.set(key, [...(targetByKey.get(key) ?? []), item])
    }

    const pairs: Array<{ existing: TExisting; target: TTarget }> = []
    for (const [key, existingMatches] of existingByKey.entries()) {
        const targetMatches = targetByKey.get(key)
        if (existingMatches.length === 1 && targetMatches?.length === 1) {
            pairs.push({
                existing: existingMatches[0],
                target: targetMatches[0],
            })
        }
    }

    return pairs
}

function pairByOrder<TExisting extends { order: number }, TTarget extends { order: number }>(
    existingItems: TExisting[],
    targetItems: TTarget[]
): Array<{ existing: TExisting; target: TTarget }> {
    const sortedExisting = [...existingItems].sort((left, right) => left.order - right.order)
    const sortedTarget = [...targetItems].sort((left, right) => left.order - right.order)
    const pairCount = Math.min(sortedExisting.length, sortedTarget.length)

    return Array.from({ length: pairCount }, (_, index) => ({
        existing: sortedExisting[index],
        target: sortedTarget[index],
    }))
}

function isPhaseContentChanged(
    existing: ExistingProjectStructurePhase,
    target: TargetProjectStructurePhase
): boolean {
    return existing.name !== target.title
        || toIsoString(existing.startDate) !== target.startDate
        || toIsoString(existing.endDate) !== target.endDate
}

function isTaskContentChanged(
    existing: ExistingProjectStructureTask,
    target: TargetProjectStructureTask
): boolean {
    return existing.title !== target.title
        || normalizeOptionalText(existing.description) !== target.description
        || existing.priority !== target.priority
        || toIsoString(existing.startTime) !== target.startTime
        || toIsoString(existing.endTime) !== target.endTime
        || toIsoString(existing.dueDate) !== target.dueDate
}

function isSubtaskContentChanged(
    existing: ExistingProjectStructureTask,
    target: TargetProjectStructureSubtask
): boolean {
    return existing.title !== target.title
}

function createEmptyStats(): ProjectStructureChangeStats {
    return {
        phases: { created: 0, updated: 0, moved: 0, deleted: 0 },
        tasks: { created: 0, updated: 0, moved: 0, deleted: 0 },
        subtasks: { created: 0, updated: 0, moved: 0, deleted: 0 },
    }
}

function buildChangeSummary(stats: ProjectStructureChangeStats): string {
    const parts = [
        stats.phases.created > 0 ? `新增 ${stats.phases.created} 个阶段` : null,
        stats.phases.updated > 0 ? `更新 ${stats.phases.updated} 个阶段` : null,
        stats.phases.moved > 0 ? `重排 ${stats.phases.moved} 个阶段` : null,
        stats.phases.deleted > 0 ? `删除 ${stats.phases.deleted} 个阶段` : null,
        stats.tasks.created > 0 ? `新增 ${stats.tasks.created} 个任务` : null,
        stats.tasks.updated > 0 ? `更新 ${stats.tasks.updated} 个任务` : null,
        stats.tasks.moved > 0 ? `移动 ${stats.tasks.moved} 个任务` : null,
        stats.tasks.deleted > 0 ? `删除 ${stats.tasks.deleted} 个任务` : null,
        stats.subtasks.created > 0 ? `新增 ${stats.subtasks.created} 个子任务` : null,
        stats.subtasks.updated > 0 ? `更新 ${stats.subtasks.updated} 个子任务` : null,
        stats.subtasks.moved > 0 ? `移动 ${stats.subtasks.moved} 个子任务` : null,
        stats.subtasks.deleted > 0 ? `删除 ${stats.subtasks.deleted} 个子任务` : null,
    ].filter((value): value is string => Boolean(value))

    return parts.length > 0 ? parts.join('，') : '结构无变化'
}

function incrementOperationStats(
    stats: ProjectStructureChangeStats,
    entityType: ProjectStructureOperation['entityType'],
    action: ProjectStructureOperation['action']
) {
    if (entityType === 'PHASE') {
        if (action === 'CREATE') stats.phases.created += 1
        if (action === 'UPDATE') stats.phases.updated += 1
        if (action === 'MOVE') stats.phases.moved += 1
        if (action === 'DELETE') stats.phases.deleted += 1
    }

    if (entityType === 'TASK') {
        if (action === 'CREATE') stats.tasks.created += 1
        if (action === 'UPDATE') stats.tasks.updated += 1
        if (action === 'MOVE') stats.tasks.moved += 1
        if (action === 'DELETE') stats.tasks.deleted += 1
    }

    if (entityType === 'SUBTASK') {
        if (action === 'CREATE') stats.subtasks.created += 1
        if (action === 'UPDATE') stats.subtasks.updated += 1
        if (action === 'MOVE') stats.subtasks.moved += 1
        if (action === 'DELETE') stats.subtasks.deleted += 1
    }
}

export function buildProjectStructureSyncPlan(
    existing: ExistingProjectStructureSnapshot,
    blueprint: BlueprintLike
): ProjectStructureSyncPlan {
    const targetPhases = buildTargetProjectStructure(blueprint)
    const stats = createEmptyStats()
    const operations: ProjectStructureOperation[] = []

    const initialPhasePairs = pairUniqueMatches(
        existing.phases,
        targetPhases,
        (phase) => normalizeTitle(phase.name),
        (phase) => normalizeTitle(phase.title)
    )

    const matchedExistingPhaseIds = new Set(initialPhasePairs.map((pair) => pair.existing.id))
    const matchedTargetPhaseKeys = new Set(initialPhasePairs.map((pair) => pair.target.key))
    const fallbackPhasePairs = pairByOrder(
        existing.phases.filter((phase) => !matchedExistingPhaseIds.has(phase.id)),
        targetPhases.filter((phase) => !matchedTargetPhaseKeys.has(phase.key))
    )

    const phaseMatches: PhaseMatch[] = [...initialPhasePairs, ...fallbackPhasePairs]
    for (const pair of fallbackPhasePairs) {
        matchedExistingPhaseIds.add(pair.existing.id)
        matchedTargetPhaseKeys.add(pair.target.key)
    }

    const phaseCreates = targetPhases.filter((phase) => !matchedTargetPhaseKeys.has(phase.key))
    const phaseDeletes = existing.phases.filter((phase) => !matchedExistingPhaseIds.has(phase.id))
    const phaseMatchByTargetKey = new Map(phaseMatches.map((pair) => [pair.target.key, pair.existing]))

    for (const pair of phaseMatches) {
        const moved = pair.existing.order !== pair.target.order
        const updated = isPhaseContentChanged(pair.existing, pair.target)
        if (!moved && !updated) {
            continue
        }

        const action: ProjectStructureOperation['action'] = moved ? 'MOVE' : 'UPDATE'
        incrementOperationStats(stats, 'PHASE', action)
        operations.push({
            entityType: 'PHASE',
            action,
            entityId: pair.existing.id,
            title: pair.target.title,
            before: {
                title: pair.existing.name,
                order: pair.existing.order,
                startDate: toIsoString(pair.existing.startDate),
                endDate: toIsoString(pair.existing.endDate),
            },
            after: {
                title: pair.target.title,
                order: pair.target.order,
                startDate: pair.target.startDate,
                endDate: pair.target.endDate,
            },
        })
    }

    for (const phase of phaseCreates) {
        incrementOperationStats(stats, 'PHASE', 'CREATE')
        operations.push({
            entityType: 'PHASE',
            action: 'CREATE',
            title: phase.title,
            after: {
                key: phase.key,
                order: phase.order,
                startDate: phase.startDate,
                endDate: phase.endDate,
            },
        })
    }

    for (const phase of phaseDeletes) {
        incrementOperationStats(stats, 'PHASE', 'DELETE')
        operations.push({
            entityType: 'PHASE',
            action: 'DELETE',
            entityId: phase.id,
            title: phase.name,
            before: {
                order: phase.order,
                startDate: toIsoString(phase.startDate),
                endDate: toIsoString(phase.endDate),
            },
        })
    }

    const existingRootTasks = [
        ...existing.unphasedTasks,
        ...existing.phases.flatMap((phase) => phase.tasks),
    ]
    const targetRootTasks = targetPhases.flatMap((phase) => phase.tasks)

    const initialRootTaskPairs = pairUniqueMatches(
        existingRootTasks,
        targetRootTasks,
        (task) => normalizeTitle(task.title),
        (task) => normalizeTitle(task.title)
    )

    const matchedExistingRootTaskIds = new Set(initialRootTaskPairs.map((pair) => pair.existing.id))
    const matchedTargetRootTaskKeys = new Set(initialRootTaskPairs.map((pair) => pair.target.key))
    const fallbackRootTaskPairs: Array<{ existing: ExistingProjectStructureTask; target: TargetProjectStructureTask }> = []

    for (const phaseMatch of phaseMatches) {
        fallbackRootTaskPairs.push(...pairByOrder(
            phaseMatch.existing.tasks.filter((task) => !matchedExistingRootTaskIds.has(task.id)),
            phaseMatch.target.tasks.filter((task) => !matchedTargetRootTaskKeys.has(task.key))
        ))
    }

    for (const pair of fallbackRootTaskPairs) {
        matchedExistingRootTaskIds.add(pair.existing.id)
        matchedTargetRootTaskKeys.add(pair.target.key)
    }

    const rootTaskMatches: TaskMatch[] = [...initialRootTaskPairs, ...fallbackRootTaskPairs]
    const rootTaskCreates = targetRootTasks.filter((task) => !matchedTargetRootTaskKeys.has(task.key))
    const rootTaskDeletes = existingRootTasks.filter((task) => !matchedExistingRootTaskIds.has(task.id))
    const rootTaskMatchByTargetKey = new Map(rootTaskMatches.map((pair) => [pair.target.key, pair.existing]))

    for (const pair of rootTaskMatches) {
        const targetPhase = phaseMatchByTargetKey.get(pair.target.phaseKey)
        const moved = pair.existing.phaseId !== (targetPhase?.id ?? null) || pair.existing.order !== pair.target.order
        const updated = isTaskContentChanged(pair.existing, pair.target)
        if (!moved && !updated) {
            continue
        }

        const action: ProjectStructureOperation['action'] = moved ? 'MOVE' : 'UPDATE'
        incrementOperationStats(stats, 'TASK', action)
        operations.push({
            entityType: 'TASK',
            action,
            entityId: pair.existing.id,
            title: pair.target.title,
            before: {
                title: pair.existing.title,
                description: pair.existing.description,
                priority: pair.existing.priority,
                startTime: toIsoString(pair.existing.startTime),
                endTime: toIsoString(pair.existing.endTime),
                dueDate: toIsoString(pair.existing.dueDate),
                order: pair.existing.order,
                phaseId: pair.existing.phaseId,
            },
            after: {
                title: pair.target.title,
                description: pair.target.description,
                priority: pair.target.priority,
                startTime: pair.target.startTime,
                endTime: pair.target.endTime,
                dueDate: pair.target.dueDate,
                order: pair.target.order,
                phaseKey: pair.target.phaseKey,
            },
        })
    }

    for (const task of rootTaskCreates) {
        incrementOperationStats(stats, 'TASK', 'CREATE')
        operations.push({
            entityType: 'TASK',
            action: 'CREATE',
            title: task.title,
            after: {
                key: task.key,
                phaseKey: task.phaseKey,
                description: task.description,
                priority: task.priority,
                startTime: task.startTime,
                endTime: task.endTime,
                dueDate: task.dueDate,
                order: task.order,
            },
        })
    }

    for (const task of rootTaskDeletes) {
        incrementOperationStats(stats, 'TASK', 'DELETE')
        operations.push({
            entityType: 'TASK',
            action: 'DELETE',
            entityId: task.id,
            title: task.title,
            before: {
                description: task.description,
                priority: task.priority,
                order: task.order,
                phaseId: task.phaseId,
            },
        })
    }

    const subtaskMatches: SubtaskMatch[] = []
    const subtaskCreates: TargetProjectStructureSubtask[] = []
    const subtaskDeletes: ExistingProjectStructureTask[] = []

    for (const rootTaskMatch of rootTaskMatches) {
        const initialSubtaskPairs = pairUniqueMatches(
            rootTaskMatch.existing.subtasks,
            rootTaskMatch.target.subtasks,
            (subtask) => normalizeTitle(subtask.title),
            (subtask) => normalizeTitle(subtask.title)
        )

        const matchedExistingSubtaskIds = new Set(initialSubtaskPairs.map((pair) => pair.existing.id))
        const matchedTargetSubtaskKeys = new Set(initialSubtaskPairs.map((pair) => pair.target.key))
        const fallbackSubtaskPairs = pairByOrder(
            rootTaskMatch.existing.subtasks.filter((subtask) => !matchedExistingSubtaskIds.has(subtask.id)),
            rootTaskMatch.target.subtasks.filter((subtask) => !matchedTargetSubtaskKeys.has(subtask.key))
        )

        for (const pair of fallbackSubtaskPairs) {
            matchedExistingSubtaskIds.add(pair.existing.id)
            matchedTargetSubtaskKeys.add(pair.target.key)
        }

        const allSubtaskPairs = [...initialSubtaskPairs, ...fallbackSubtaskPairs]
        subtaskMatches.push(...allSubtaskPairs.map((pair) => ({
            existing: pair.existing,
            target: pair.target,
            parentTaskKey: rootTaskMatch.target.key,
        })))
        subtaskCreates.push(
            ...rootTaskMatch.target.subtasks.filter((subtask) => !matchedTargetSubtaskKeys.has(subtask.key))
        )
        subtaskDeletes.push(
            ...rootTaskMatch.existing.subtasks.filter((subtask) => !matchedExistingSubtaskIds.has(subtask.id))
        )
    }

    for (const createdRootTask of rootTaskCreates) {
        subtaskCreates.push(...createdRootTask.subtasks)
    }

    for (const match of subtaskMatches) {
        const parentTask = rootTaskMatchByTargetKey.get(match.parentTaskKey)
        const targetPhase = phaseMatchByTargetKey.get(match.target.phaseKey)
        const moved = match.existing.order !== match.target.order
            || match.existing.parentId !== (parentTask?.id ?? null)
            || match.existing.phaseId !== (targetPhase?.id ?? null)
        const updated = isSubtaskContentChanged(match.existing, match.target)
        if (!moved && !updated) {
            continue
        }

        const action: ProjectStructureOperation['action'] = moved ? 'MOVE' : 'UPDATE'
        incrementOperationStats(stats, 'SUBTASK', action)
        operations.push({
            entityType: 'SUBTASK',
            action,
            entityId: match.existing.id,
            title: match.target.title,
            before: {
                title: match.existing.title,
                order: match.existing.order,
                phaseId: match.existing.phaseId,
                parentId: match.existing.parentId,
            },
            after: {
                title: match.target.title,
                order: match.target.order,
                phaseKey: match.target.phaseKey,
                parentTaskKey: match.target.parentTaskKey,
            },
        })
    }

    for (const subtask of subtaskCreates) {
        incrementOperationStats(stats, 'SUBTASK', 'CREATE')
        operations.push({
            entityType: 'SUBTASK',
            action: 'CREATE',
            title: subtask.title,
            after: {
                key: subtask.key,
                phaseKey: subtask.phaseKey,
                parentTaskKey: subtask.parentTaskKey,
                order: subtask.order,
            },
        })
    }

    for (const subtask of subtaskDeletes) {
        incrementOperationStats(stats, 'SUBTASK', 'DELETE')
        operations.push({
            entityType: 'SUBTASK',
            action: 'DELETE',
            entityId: subtask.id,
            title: subtask.title,
            before: {
                order: subtask.order,
                phaseId: subtask.phaseId,
                parentId: subtask.parentId,
            },
        })
    }

    return {
        summary: buildChangeSummary(stats),
        payload: {
            blueprintName: blueprint.name,
            previousStructure: serializeExistingStructure(existing),
            targetStructure: serializeTargetStructure(targetPhases),
            operations,
            stats,
        },
        stats,
        phaseMatches,
        phaseCreates,
        phaseDeletes,
        rootTaskMatches,
        rootTaskCreates,
        rootTaskDeletes,
        subtaskMatches,
        subtaskCreates,
        subtaskDeletes,
        targetPhases,
    }
}

function countTargetTaskTotal(targetPhases: TargetProjectStructurePhase[]): number {
    return targetPhases.reduce(
        (sum, phase) => sum + phase.tasks.reduce((taskSum, task) => taskSum + 1 + task.subtasks.length, 0),
        0
    )
}

function parseDateValue(value: string | null): Date | null {
    return value ? new Date(value) : null
}

async function getNextWorkspaceTaskNumber(
    tx: Prisma.TransactionClient,
    workspaceId: string
): Promise<number> {
    const [maxTaskNumber, workspace] = await Promise.all([
        tx.task.aggregate({
            where: { workspaceId },
            _max: { number: true },
        }),
        tx.workspace.findUnique({
            where: { id: workspaceId },
            select: { taskCounter: true },
        }),
    ])

    return Math.max(workspace?.taskCounter || 0, maxTaskNumber._max.number || 0)
}

export async function applyProjectStructureSyncPlan(
    tx: Prisma.TransactionClient,
    input: {
        workspaceId: string
        projectId: string
        plan: ProjectStructureSyncPlan
    }
): Promise<{
    workspaceTaskCounter: number
    projectTaskCounter: number
    stats: {
        phasesCreated: number
        tasksCreated: number
        subtasksCreated: number
    }
}> {
    let workspaceTaskNumber = await getNextWorkspaceTaskNumber(tx, input.workspaceId)
    const phaseIdByTargetKey = new Map<string, string>()
    const rootTaskIdByTargetKey = new Map<string, string>()

    for (const match of input.plan.phaseMatches) {
        const moved = match.existing.order !== match.target.order
        const updated = isPhaseContentChanged(match.existing, match.target)
        if (moved || updated) {
            await tx.projectPhase.update({
                where: { id: match.existing.id },
                data: {
                    name: match.target.title,
                    order: match.target.order,
                    startDate: parseDateValue(match.target.startDate),
                    endDate: parseDateValue(match.target.endDate),
                },
            })
        }
        phaseIdByTargetKey.set(match.target.key, match.existing.id)
    }

    for (const target of input.plan.phaseCreates) {
        const createdPhase = await tx.projectPhase.create({
            data: {
                projectId: input.projectId,
                name: target.title,
                order: target.order,
                status: 'PLANNED',
                startDate: parseDateValue(target.startDate),
                endDate: parseDateValue(target.endDate),
            },
            select: { id: true },
        })
        phaseIdByTargetKey.set(target.key, createdPhase.id)
    }

    for (const match of input.plan.rootTaskMatches) {
        const targetPhaseId = phaseIdByTargetKey.get(match.target.phaseKey) ?? null
        const moved = match.existing.phaseId !== targetPhaseId || match.existing.order !== match.target.order
        const updated = isTaskContentChanged(match.existing, match.target)
        if (moved || updated) {
            await tx.task.update({
                where: { id: match.existing.id },
                data: {
                    title: match.target.title,
                    description: match.target.description,
                    priority: match.target.priority,
                    startTime: parseDateValue(match.target.startTime),
                    endTime: parseDateValue(match.target.endTime),
                    dueDate: parseDateValue(match.target.dueDate),
                    order: match.target.order,
                    phaseId: targetPhaseId,
                    parentId: null,
                },
            })
        }
        rootTaskIdByTargetKey.set(match.target.key, match.existing.id)
    }

    for (const target of input.plan.rootTaskCreates) {
        workspaceTaskNumber += 1
        const createdTask = await tx.task.create({
            data: {
                id: generateTaskId(),
                title: target.title,
                description: target.description,
                priority: target.priority,
                startTime: parseDateValue(target.startTime),
                endTime: parseDateValue(target.endTime),
                dueDate: parseDateValue(target.dueDate),
                order: target.order,
                number: workspaceTaskNumber,
                projectId: input.projectId,
                phaseId: phaseIdByTargetKey.get(target.phaseKey) ?? null,
                workspaceId: input.workspaceId,
            },
            select: { id: true },
        })
        rootTaskIdByTargetKey.set(target.key, createdTask.id)
    }

    for (const match of input.plan.subtaskMatches) {
        const targetPhaseId = phaseIdByTargetKey.get(match.target.phaseKey) ?? null
        const targetParentId = rootTaskIdByTargetKey.get(match.target.parentTaskKey) ?? null
        const moved = match.existing.order !== match.target.order
            || match.existing.phaseId !== targetPhaseId
            || match.existing.parentId !== targetParentId
        const updated = isSubtaskContentChanged(match.existing, match.target)
        if (moved || updated) {
            await tx.task.update({
                where: { id: match.existing.id },
                data: {
                    title: match.target.title,
                    order: match.target.order,
                    phaseId: targetPhaseId,
                    parentId: targetParentId,
                },
            })
        }
    }

    for (const target of input.plan.subtaskCreates) {
        workspaceTaskNumber += 1
        await tx.task.create({
            data: {
                id: generateTaskId(),
                title: target.title,
                order: target.order,
                number: workspaceTaskNumber,
                projectId: input.projectId,
                phaseId: phaseIdByTargetKey.get(target.phaseKey) ?? null,
                parentId: rootTaskIdByTargetKey.get(target.parentTaskKey) ?? null,
                workspaceId: input.workspaceId,
            },
        })
    }

    for (const subtask of input.plan.subtaskDeletes) {
        await tx.task.delete({
            where: { id: subtask.id },
        })
    }

    for (const task of input.plan.rootTaskDeletes) {
        await tx.task.delete({
            where: { id: task.id },
        })
    }

    for (const phase of input.plan.phaseDeletes) {
        await tx.projectPhase.delete({
            where: { id: phase.id },
        })
    }

    return {
        workspaceTaskCounter: workspaceTaskNumber,
        projectTaskCounter: countTargetTaskTotal(input.plan.targetPhases),
        stats: {
            phasesCreated: input.plan.stats.phases.created,
            tasksCreated: input.plan.stats.tasks.created,
            subtasksCreated: input.plan.stats.subtasks.created,
        },
    }
}
