import type { TaskStatus } from '@prisma/client'
import { Prisma, prisma } from '@/lib/prisma'
import { emitTaskStatusChanged, emitTaskUpdated } from '@/lib/realtime/emitter'
import { applyTaskStatusSideEffects } from '@/lib/task-status-side-effects'
import { RuntimeRouteError } from './runtime-errors'
import type { RuntimeDbClient } from './runtime-access'
import { mapRunStatusToTaskExecutionState, mapTaskExecutionStateToTaskStatus } from './projection-mapping'
import type { CompletionJudgmentResult, ProjectedRunState } from './types'

type PersistedTaskStatus = Extract<TaskStatus, 'TODO' | 'IN_PROGRESS' | 'DONE'>

type ProjectableTaskSnapshot = {
    id: string
    title: string
    status: TaskStatus
    projectId: string | null
    workspaceId: string
    parentId: string | null
    phaseId: string | null
}

const EXECUTION_CHANGED_FIELDS = [
    'executionState',
    'executionBlockerCode',
    'status',
    'executionSummary',
    'latestOutcomeStatus',
]

const TASK_SNAPSHOT_SELECT = {
    id: true,
    title: true,
    status: true,
    projectId: true,
    workspaceId: true,
    parentId: true,
    phaseId: true,
} as const

function collectChangedFields(data: Prisma.TaskUpdateInput): string[] {
    return EXECUTION_CHANGED_FIELDS.filter(field => field in data)
}

export class PrismaDomainProjector {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async project(
        projectedState: ProjectedRunState,
        completion?: CompletionJudgmentResult | null
    ): Promise<void> {
        const run = await this.db.agentRun.findUnique({
            where: { id: projectedState.runId },
            select: {
                taskId: true,
                employeeId: true,
            },
        })

        if (!run) {
            throw new RuntimeRouteError(404, '未找到对应的 AgentRun')
        }

        const taskExecutionState =
            completion?.projectedExecutionState ??
            projectedState.taskExecutionState ??
            mapRunStatusToTaskExecutionState(projectedState.runStatus, projectedState.attemptStatus)

        if (!taskExecutionState) {
            return
        }

        const data: Prisma.TaskUpdateInput = {
            executionState: taskExecutionState,
            executionBlockerCode: taskExecutionState === 'BLOCKED' ? projectedState.blockerCode ?? null : null,
            status: mapTaskExecutionStateToTaskStatus(taskExecutionState) satisfies PersistedTaskStatus,
        }

        if (completion) {
            data.executionSummary = completion.summary
            data.latestOutcomeStatus = completion.outcomeStatus

            if (completion.shouldCloseTask && completion.projectedTaskStatus === 'DONE') {
                data.status = 'DONE'
            }
        } else if (projectedState.latestSummary) {
            data.executionSummary = projectedState.latestSummary
        }

        const taskDelegate = this.db.task as typeof this.db.task & {
            findUnique?: (args: {
                where: { id: string }
                select: typeof TASK_SNAPSHOT_SELECT
            }) => Promise<ProjectableTaskSnapshot | null>
        }
        const canLoadTaskSnapshot = typeof taskDelegate.findUnique === 'function'
        const originalTask = canLoadTaskSnapshot
            ? await taskDelegate.findUnique({
                where: { id: run.taskId },
                select: TASK_SNAPSHOT_SELECT,
            })
            : null

        if (canLoadTaskSnapshot && !originalTask) {
            return
        }

        const updatedTask = await this.db.task.update({
            where: { id: run.taskId },
            data,
            ...(canLoadTaskSnapshot ? { select: TASK_SNAPSHOT_SELECT } : {}),
        }) as ProjectableTaskSnapshot | undefined

        if (!originalTask || !updatedTask) {
            return
        }

        const actorId = run.employeeId || 'system'
        const actorName = 'StartNoow'
        const changedFields = collectChangedFields(data)

        emitTaskUpdated(
            updatedTask.id,
            updatedTask.projectId,
            updatedTask.workspaceId,
            actorId,
            actorName,
            changedFields,
            { db: this.db }
        ).catch(error => {
            console.error('[Realtime] Failed to emit runtime task update:', error)
        })

        if (originalTask.status !== updatedTask.status) {
            emitTaskStatusChanged(
                updatedTask.id,
                updatedTask.projectId,
                updatedTask.workspaceId,
                actorId,
                actorName,
                originalTask.status,
                updatedTask.status,
                { db: this.db }
            ).catch(error => {
                console.error('[Realtime] Failed to emit runtime task status changed:', error)
            })

            await applyTaskStatusSideEffects({
                actorId,
                actorName,
                tasks: [{
                    id: updatedTask.id,
                    title: updatedTask.title,
                    status: updatedTask.status,
                    projectId: updatedTask.projectId,
                    workspaceId: updatedTask.workspaceId,
                    parentId: updatedTask.parentId,
                    phaseId: updatedTask.phaseId,
                }],
                db: this.db,
            })
        }
    }
}
