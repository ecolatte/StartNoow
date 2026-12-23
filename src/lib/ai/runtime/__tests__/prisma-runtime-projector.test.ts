import { describe, expect, it, vi } from 'vitest'
import { PrismaRuntimeProjector } from '../prisma-runtime-projector'

describe('PrismaRuntimeProjector', () => {
    it('projects blocked attempt facts into agent run state', async () => {
        const agentRunUpdate = vi.fn().mockResolvedValue(undefined)
        const projector = new PrismaRuntimeProjector({
            agentRun: {
                update: agentRunUpdate,
            },
        } as never)

        const projectedState = await projector.projectAttemptState({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            attemptStatus: 'BLOCKED',
            blockerCode: 'ENV_MISSING',
            blockerSummary: 'Repository checkout failed',
        })

        expect(agentRunUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'run_1' },
                data: expect.objectContaining({
                    status: 'BLOCKED',
                    currentStage: 'BLOCKED',
                    currentAttemptId: 'attempt_1',
                    currentAttemptNo: 1,
                    blockerCode: 'ENV_MISSING',
                    blockerSummary: 'Repository checkout failed',
                    summary: 'Repository checkout failed',
                }),
            })
        )
        expect(projectedState.runStatus).toBe('BLOCKED')
        expect(projectedState.taskExecutionState).toBe('BLOCKED')
    })
})
