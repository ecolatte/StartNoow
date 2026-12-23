import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PrismaDomainProjector } from '../prisma-domain-projector'
import { buildCompletionJudgmentResult } from '../projection-mapping'

const emitTaskUpdatedMock = vi.hoisted(() => vi.fn())
const emitTaskStatusChangedMock = vi.hoisted(() => vi.fn())
const applyTaskStatusSideEffectsMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/realtime/emitter', () => ({
    emitTaskUpdated: emitTaskUpdatedMock,
    emitTaskStatusChanged: emitTaskStatusChangedMock,
}))

vi.mock('@/lib/task-status-side-effects', () => ({
    applyTaskStatusSideEffects: applyTaskStatusSideEffectsMock,
}))

const expectEmitOptions = expect.objectContaining({ db: expect.any(Object) })

describe('PrismaDomainProjector', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        emitTaskUpdatedMock.mockResolvedValue(undefined)
        emitTaskStatusChangedMock.mockResolvedValue(undefined)
        applyTaskStatusSideEffectsMock.mockResolvedValue(undefined)
    })

    it('does not auto-close tasks for pending review completions', async () => {
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_1', employeeId: 'employee_1' })
        const taskFindUnique = vi.fn().mockResolvedValue({
            id: 'task_1',
            title: '任务',
            status: 'TODO',
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            parentId: null,
            phaseId: null,
        })
        const taskUpdate = vi.fn().mockResolvedValue({
            id: 'task_1',
            title: '任务',
            status: 'IN_PROGRESS',
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            parentId: null,
            phaseId: null,
        })
        const projector = new PrismaDomainProjector({
            agentRun: {
                findUnique: agentRunFindUnique,
            },
            task: {
                findUnique: taskFindUnique,
                update: taskUpdate,
            },
        } as never)

        await projector.project(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                runStatus: 'COMPLETED',
                attemptStatus: 'COMPLETED',
                taskExecutionState: 'COMPLETED',
            },
            buildCompletionJudgmentResult({
                decision: 'DONE',
                outcomeStatus: 'PENDING_REVIEW',
                summary: 'Ready for review',
            })
        )

        const data = taskUpdate.mock.calls[0][0].data
        expect(data.executionState).toBe('PENDING_REVIEW')
        expect(data.latestOutcomeStatus).toBe('PENDING_REVIEW')
        expect(data.status).toBe('IN_PROGRESS')
        expect(emitTaskUpdatedMock).toHaveBeenCalledWith(
            'task_1',
            'project_1',
            'workspace_1',
            'employee_1',
            'StartNoow',
            expect.arrayContaining(['executionState', 'status']),
            expectEmitOptions
        )
        expect(emitTaskStatusChangedMock).toHaveBeenCalledWith(
            'task_1',
            'project_1',
            'workspace_1',
            'employee_1',
            'StartNoow',
            'TODO',
            'IN_PROGRESS',
            expectEmitOptions
        )
    })

    it('keeps completed tasks open until completion close gates are implemented', async () => {
        const agentRunFindUnique = vi.fn().mockResolvedValue({ taskId: 'task_1', employeeId: 'employee_1' })
        const taskFindUnique = vi.fn().mockResolvedValue({
            id: 'task_1',
            title: '任务',
            status: 'IN_PROGRESS',
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            parentId: null,
            phaseId: null,
        })
        const taskUpdate = vi.fn().mockResolvedValue({
            id: 'task_1',
            title: '任务',
            status: 'IN_PROGRESS',
            projectId: 'project_1',
            workspaceId: 'workspace_1',
            parentId: null,
            phaseId: null,
        })
        const projector = new PrismaDomainProjector({
            agentRun: {
                findUnique: agentRunFindUnique,
            },
            task: {
                findUnique: taskFindUnique,
                update: taskUpdate,
            },
        } as never)

        await projector.project(
            {
                runId: 'run_1',
                attemptId: 'attempt_1',
                runStatus: 'COMPLETED',
                attemptStatus: 'COMPLETED',
                taskExecutionState: 'COMPLETED',
            },
            buildCompletionJudgmentResult({
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                summary: 'Delivered',
            })
        )

        const data = taskUpdate.mock.calls[0][0].data
        expect(data.executionState).toBe('COMPLETED')
        expect(data.status).toBe('IN_PROGRESS')
        expect(emitTaskStatusChangedMock).not.toHaveBeenCalled()
    })
})
