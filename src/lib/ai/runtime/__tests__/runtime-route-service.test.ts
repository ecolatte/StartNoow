import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeServiceMocks = vi.hoisted(() => ({
    prisma: {
        $transaction: vi.fn(),
        completionJudgment: {
            findUnique: vi.fn(),
        },
        projectManagerActionLog: {
            create: vi.fn(),
        },
    },
    loadAuthorizedAttemptRecord: vi.fn(),
    assertAttemptWriteWindow: vi.fn(),
    assertAttemptFactWriteAllowed: vi.fn(),
    toRunAttemptRef: vi.fn(),
    toAgentRunRef: vi.fn(),
    batchPersist: vi.fn(),
    publishDeliveryReady: vi.fn(),
    publishCompletionJudged: vi.fn(),
}))

const evaluateProjectManagerInterventionsMock = vi.hoisted(() => vi.fn())

vi.mock('@/lib/prisma', () => ({
    prisma: runtimeServiceMocks.prisma,
}))

vi.mock('../runtime-access', () => ({
    loadAuthorizedAttemptRecord: runtimeServiceMocks.loadAuthorizedAttemptRecord,
    assertAttemptWriteWindow: runtimeServiceMocks.assertAttemptWriteWindow,
    assertAttemptFactWriteAllowed: runtimeServiceMocks.assertAttemptFactWriteAllowed,
    toRunAttemptRef: runtimeServiceMocks.toRunAttemptRef,
    toAgentRunRef: runtimeServiceMocks.toAgentRunRef,
}))

vi.mock('../prisma-run-event-batch-sink', () => ({
    PrismaRunEventBatchSink: class PrismaRunEventBatchSink {
        persist = runtimeServiceMocks.batchPersist
    },
}))

vi.mock('../prisma-server-run-event-publisher', () => ({
    PrismaServerRunEventPublisher: class PrismaServerRunEventPublisher {
        publishDeliveryReady = runtimeServiceMocks.publishDeliveryReady
        publishCompletionJudged = runtimeServiceMocks.publishCompletionJudged
    },
}))

vi.mock('../runtime-route-helpers', () => ({
    hashLocalAccessToken: vi.fn().mockReturnValue('token_hash'),
}))

vi.mock('@/lib/ai/project-manager/project-manager-intervention-service', () => ({
    evaluateProjectManagerInterventions: evaluateProjectManagerInterventionsMock,
}))

vi.mock('../dispatch', () => ({
    manualMcpDispatchService: {
        listPendingRuns: vi.fn(),
        pickupAttempt: vi.fn(),
        getRunBundle: vi.fn(),
        renewLease: vi.fn(),
        releaseLease: vi.fn(),
    },
}))

import {
    createTaskExecutionRun,
    reportRunBlocker,
    uploadRunArtifacts,
    reportRunPreflight,
    submitRunCompletion,
} from '../runtime-route-service'

const claims = {
    workspaceId: 'workspace_1',
    employeeId: 'employee_1',
    tokenId: 'token_1',
    userId: 'user_1',
    scopes: ['runtime.attempt.write'],
    expiresAt: new Date('2026-04-30T00:00:00.000Z'),
}

const attempt = {
    id: 'attempt_1',
    runId: 'run_1',
    attemptNo: 1,
    executionThreadId: 'thread_1',
    pickupLeaseVersion: 1,
    bundleSequence: 2,
    status: 'LEASED',
    leaseStatus: 'LEASED',
    run: {
        id: 'run_1',
        taskId: 'task_1',
        workspaceId: 'workspace_1',
        employeeId: 'employee_1',
        executionThreadId: 'thread_1',
        status: 'ACTIVE',
    },
}

describe('runtime-route-service', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        runtimeServiceMocks.loadAuthorizedAttemptRecord.mockResolvedValue(attempt)
        evaluateProjectManagerInterventionsMock.mockResolvedValue({
            created: [],
        })
        runtimeServiceMocks.toRunAttemptRef.mockReturnValue({
            id: 'attempt_1',
            runId: 'run_1',
            executionThreadId: 'thread_1',
            attemptNo: 1,
            status: 'LEASED',
        })
        runtimeServiceMocks.toAgentRunRef.mockReturnValue({
            id: 'run_1',
            executionThreadId: 'thread_1',
            taskId: 'task_1',
            workspaceId: 'workspace_1',
            employeeId: 'employee_1',
            status: 'ACTIVE',
        })
        runtimeServiceMocks.prisma.projectManagerActionLog.create.mockResolvedValue({
            id: 'log_ask_human',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            blueprintId: null,
            proposalId: null,
            employeeId: 'employee_1',
            actionType: 'TASK_RUNTIME_ASK_HUMAN_ESCALATED',
            actionStatus: 'TRIGGERED',
            summary: 'AI 执行已升级 Ask Human：需要确认目标仓库',
            actionPayload: {},
            createdById: null,
            createdAt: new Date('2026-04-16T07:10:00.000Z'),
            updatedAt: new Date('2026-04-16T07:10:00.000Z'),
        })
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('stores preflight facts and projector batch metadata when batch replay is not noop', async () => {
        const deleteMany = vi.fn().mockResolvedValue({ count: 0 })
        const createMany = vi.fn().mockResolvedValue({ count: 1 })
        runtimeServiceMocks.batchPersist.mockResolvedValue({
            batchRecordId: 'batch_preflight',
            noop: false,
            replayed: true,
        })
        runtimeServiceMocks.prisma.$transaction.mockImplementation(async callback => callback({
            runPreflightCheck: {
                deleteMany,
                createMany,
            },
        }))

        const response = await reportRunPreflight(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'preflight_1',
            pickupLeaseVersion: 1,
            bundleSequence: 2,
            status: 'BLOCKED',
            checks: [
                {
                    code: 'MISSING_GIT_CREDENTIAL',
                    status: 'BLOCKED',
                    message: 'Missing git credential',
                },
            ],
        })

        expect(runtimeServiceMocks.loadAuthorizedAttemptRecord).toHaveBeenCalledWith(claims, 'run_1', 'attempt_1')
        expect(runtimeServiceMocks.assertAttemptWriteWindow).toHaveBeenCalledWith(attempt, 1, 2)
        expect(runtimeServiceMocks.assertAttemptFactWriteAllowed).toHaveBeenCalledWith(attempt, ['LEASED', 'PREFLIGHT_REPORTED'])
        expect(runtimeServiceMocks.batchPersist).toHaveBeenCalledWith(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'client:preflight:attempt_1:preflight_1',
                events: expect.arrayContaining([
                    expect.objectContaining({
                        type: 'PREFLIGHT_REPORTED',
                    }),
                    expect.objectContaining({
                        type: 'BLOCKER_REPORTED',
                        payload: expect.objectContaining({
                            blockerCode: 'MISSING_GIT_CREDENTIAL',
                        }),
                    }),
                ]),
            })
        )
        expect(deleteMany).toHaveBeenCalledWith({
            where: {
                attemptId: 'attempt_1',
            },
        })
        expect(createMany).toHaveBeenCalledWith({
            data: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    type: 'MISSING_GIT_CREDENTIAL',
                    title: '缺少 Git 凭证',
                    message: 'Missing git credential',
                    status: 'BLOCKED',
                    severity: 'ERROR',
                    requirementPayload: {
                        blockerCode: 'MISSING_GIT_CREDENTIAL',
                        title: '缺少 Git 凭证',
                        description: 'Missing git credential',
                        recommendedAction: '补齐 Git 凭证或 SSH Key，并验证本地 `git fetch` 可用后重试。',
                        severity: 'ERROR',
                    },
                },
            ],
        })
        expect(response).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                status: 'BLOCKED',
                checkCount: 1,
                replayed: true,
            },
        })
    })

    it('maps orchestrator createRun results to the trigger-intake response contract', async () => {
        const orchestrator = {
            createRun: vi.fn().mockResolvedValue({
                run: {
                    id: 'run_1',
                    executionThreadId: 'thread_1',
                    taskId: 'task_1',
                    workspaceId: 'workspace_1',
                    employeeId: 'employee_1',
                    status: 'WAITING_LOCAL_PICKUP',
                },
                dispatchPlan: {
                    run: {
                        id: 'run_1',
                        executionThreadId: 'thread_1',
                        taskId: 'task_1',
                        workspaceId: 'workspace_1',
                        employeeId: 'employee_1',
                        status: 'QUEUED',
                    },
                    attempt: {
                        id: 'attempt_1',
                        runId: 'run_1',
                        executionThreadId: 'thread_1',
                        attemptNo: 1,
                        status: 'DISPATCHED',
                    },
                    runtimeProfile: {
                        id: 'profile_1',
                        code: 'claude-local',
                        executionPlane: 'USER_LOCAL',
                        hostType: 'USER_LOCAL_HOST',
                        adapterType: 'LOCAL_CODING',
                        localCodingDriver: 'CLAUDE_CODE',
                        dispatchMode: 'USER_MANUAL_MCP',
                        readinessMode: 'LOCAL_MANUAL_CHECK',
                    },
                    dispatchMode: 'USER_MANUAL_MCP',
                    publishAt: new Date('2026-04-17T01:00:00.000Z'),
                    requiresPickupLease: true,
                },
            }),
        }

        const response = await createTaskExecutionRun(
            {
                workspaceId: 'workspace_1',
                taskId: 'task_1',
                employeeId: 'employee_1',
                runtimeProfileId: 'profile_1',
                triggerType: 'MANUAL_RESTART',
                goal: 'Continue runtime work',
            },
            orchestrator as never
        )

        expect(orchestrator.createRun).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            taskId: 'task_1',
            employeeId: 'employee_1',
            runtimeProfileId: 'profile_1',
            triggerType: 'MANUAL_RESTART',
            goal: 'Continue runtime work',
        })
        expect(response).toEqual({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            executionThreadId: 'thread_1',
            runtimeProfileId: 'profile_1',
            dispatchMode: 'USER_MANUAL_MCP',
            requiresPickupLease: true,
            runStatus: 'WAITING_LOCAL_PICKUP',
            attemptStatus: 'DISPATCHED',
            publishedAt: '2026-04-17T01:00:00.000Z',
        })
    })

    it('creates an ask human request when blocker payload explicitly requires user input', async () => {
        const askHumanFindFirst = vi.fn().mockResolvedValue(null)
        const askHumanCreate = vi.fn().mockResolvedValue({
            id: 'ask_1',
            taskId: 'task_1',
            runId: 'run_1',
            attemptId: 'attempt_1',
            type: 'SCOPE_CONFIRMATION',
            status: 'OPEN',
            title: '确认目标仓库',
            question: '当前任务应在哪个仓库执行？',
            contextSummary: '当前工作区有多个候选仓库。',
            impactSummary: '未确认前无法继续执行。',
            blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
            optionsPayload: null,
            recommendedOptionValue: null,
            createdAt: new Date('2026-04-16T07:10:00.000Z'),
            updatedAt: new Date('2026-04-16T07:10:00.000Z'),
        })
        runtimeServiceMocks.batchPersist.mockResolvedValue({
            batchRecordId: 'batch_blocker',
            created: true,
            noop: false,
            replayed: true,
        })
        runtimeServiceMocks.loadAuthorizedAttemptRecord.mockResolvedValue({
            ...attempt,
            run: {
                ...attempt.run,
                projectId: 'project_1',
            },
        })
        runtimeServiceMocks.prisma.$transaction.mockImplementation(async callback => callback({
            askHumanRequest: {
                findFirst: askHumanFindFirst,
                create: askHumanCreate,
            },
        }))

        const response = await reportRunBlocker(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'blocker_ask_1',
            pickupLeaseVersion: 1,
            bundleSequence: 2,
            code: 'TARGET_REPOSITORY_UNCLEAR',
            summary: '需要确认目标仓库',
            needsAskHuman: true,
            suggestedAskHumanType: 'SCOPE_CONFIRMATION',
            fallbackRecommendation: 'ASK_HUMAN',
            askHuman: {
                type: 'SCOPE_CONFIRMATION',
                title: '确认目标仓库',
                question: '当前任务应在哪个仓库执行？',
                contextSummary: '当前工作区有多个候选仓库。',
                impactSummary: '未确认前无法继续执行。',
            },
        })

        expect(runtimeServiceMocks.batchPersist).toHaveBeenCalledWith(
            expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                batchId: 'client:blocker:attempt_1:blocker_ask_1',
            })
        )
        expect(askHumanCreate).toHaveBeenCalledWith({
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                taskId: 'task_1',
                runId: 'run_1',
                attemptId: 'attempt_1',
                executionThreadId: 'thread_1',
                employeeId: 'employee_1',
                type: 'SCOPE_CONFIRMATION',
                title: '确认目标仓库',
                question: '当前任务应在哪个仓库执行？',
                blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
            }),
            select: expect.any(Object),
        })
        expect(response).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
                replayed: true,
                askHumanRequestId: 'ask_1',
                needsAskHuman: true,
            },
        })
        expect(runtimeServiceMocks.prisma.projectManagerActionLog.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                workspaceId: 'workspace_1',
                projectId: 'project_1',
                employeeId: 'employee_1',
                actionType: 'TASK_RUNTIME_ASK_HUMAN_ESCALATED',
                actionStatus: 'TRIGGERED',
                summary: 'AI 执行已升级 Ask Human：需要确认目标仓库',
                actionPayload: expect.objectContaining({
                    taskId: 'task_1',
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    blockerCode: 'TARGET_REPOSITORY_UNCLEAR',
                    recoveryKind: 'BLOCKED',
                    askHumanRequestId: 'ask_1',
                }),
            }),
            select: expect.any(Object),
        })
        expect(evaluateProjectManagerInterventionsMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            triggerSource: 'RUNTIME_BLOCKER_REPORTED',
        })
    })

    it('keeps preflight facts unchanged when the event batch is a noop', async () => {
        const deleteMany = vi.fn().mockResolvedValue({ count: 0 })
        const createMany = vi.fn().mockResolvedValue({ count: 0 })
        runtimeServiceMocks.batchPersist.mockResolvedValue({
            batchRecordId: 'batch_preflight',
            noop: true,
            replayed: false,
        })
        runtimeServiceMocks.prisma.$transaction.mockImplementation(async callback => callback({
            runPreflightCheck: {
                deleteMany,
                createMany,
            },
        }))

        const response = await reportRunPreflight(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'preflight_1',
            pickupLeaseVersion: 1,
            bundleSequence: 2,
            status: 'PASSED',
            checks: [],
        })

        expect(deleteMany).not.toHaveBeenCalled()
        expect(createMany).not.toHaveBeenCalled()
        expect(response).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            noop: true,
            details: {
                status: 'PASSED',
                checkCount: 0,
                replayed: false,
            },
        })
    })

    it('returns noop for duplicate completion payloads without rewriting facts', async () => {
        runtimeServiceMocks.prisma.completionJudgment.findUnique.mockResolvedValue({
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            confidence: 0.9,
            reason: 'HUMAN_REVIEW_REQUIRED',
            suggestedNextAction: 'Review generated patch before merge',
            artifactsComplete: true,
            summary: 'Delivered',
            evidence: { files: 1 },
            remainingWork: [],
            risks: [],
        })

        const response = await submitRunCompletion(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'completion_1',
            pickupLeaseVersion: 1,
            bundleSequence: 2,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            confidence: 0.9,
            reasonCode: 'HUMAN_REVIEW_REQUIRED',
            suggestedNextAction: 'Review generated patch before merge',
            artifactsComplete: true,
            summary: 'Delivered',
            evidence: { files: 1 },
            remainingWork: [],
            risks: [],
        })

        expect(runtimeServiceMocks.assertAttemptWriteWindow).toHaveBeenCalledWith(attempt, 1, 2)
        expect(runtimeServiceMocks.assertAttemptFactWriteAllowed).not.toHaveBeenCalled()
        expect(runtimeServiceMocks.prisma.$transaction).not.toHaveBeenCalled()
        expect(runtimeServiceMocks.publishDeliveryReady).not.toHaveBeenCalled()
        expect(runtimeServiceMocks.publishCompletionJudged).not.toHaveBeenCalled()
        expect(response).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            noop: true,
            details: {
                outcomeStatus: 'COMPLETED',
            },
        })
    })

    it('creates completion facts and publishes server replay for a new completion', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2026-04-16T08:00:00.000Z'))

        const completionCreate = vi.fn().mockResolvedValue(undefined)
        const runAttemptUpdate = vi.fn().mockResolvedValue(undefined)
        runtimeServiceMocks.prisma.completionJudgment.findUnique.mockResolvedValue(null)
        runtimeServiceMocks.prisma.$transaction.mockImplementation(async callback => callback({
            completionJudgment: {
                create: completionCreate,
            },
            runAttempt: {
                update: runAttemptUpdate,
            },
        }))

        const response = await submitRunCompletion(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'completion_2',
            pickupLeaseVersion: 1,
            bundleSequence: 2,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            confidence: 0.95,
            reasonCode: 'HUMAN_REVIEW_REQUIRED',
            suggestedNextAction: 'Review generated patch before merge',
            artifactsComplete: true,
            summary: 'Delivered and verified',
            evidence: { files: 2 },
            remainingWork: [],
            risks: [],
        })

        expect(runtimeServiceMocks.assertAttemptFactWriteAllowed).toHaveBeenCalledWith(
            attempt,
            ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING']
        )
        expect(completionCreate).toHaveBeenCalledWith({
            data: expect.objectContaining({
                runId: 'run_1',
                attemptId: 'attempt_1',
                taskId: 'task_1',
                decision: 'DONE',
                outcomeStatus: 'COMPLETED',
                confidence: 0.95,
                reason: 'HUMAN_REVIEW_REQUIRED',
                suggestedNextAction: 'Review generated patch before merge',
                artifactsComplete: true,
                summary: 'Delivered and verified',
                evidence: { files: 2 },
                remainingWork: [],
                risks: [],
            }),
        })
        expect(runAttemptUpdate).toHaveBeenCalledWith({
            where: { id: 'attempt_1' },
            data: {
                status: 'COMPLETED',
                completedAt: new Date('2026-04-16T08:00:00.000Z'),
                failedAt: undefined,
            },
        })
        expect(runtimeServiceMocks.publishDeliveryReady).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            summary: 'Delivered and verified',
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            occurredAt: new Date('2026-04-16T08:00:00.000Z'),
        })
        expect(runtimeServiceMocks.publishCompletionJudged).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            attemptNo: 1,
            decision: 'DONE',
            outcomeStatus: 'COMPLETED',
            attemptStatus: 'COMPLETED',
            summary: 'Delivered and verified',
            occurredAt: new Date('2026-04-16T08:00:00.000Z'),
        })
        expect(response).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                outcomeStatus: 'COMPLETED',
            },
        })
    })

    it('rejects completion payloads whose decision and outcome pairings drift from canonical mapping', async () => {
        await expect(() =>
            submitRunCompletion(claims, 'run_1', 'attempt_1', {
                idempotencyKey: 'completion_invalid',
                pickupLeaseVersion: 1,
                bundleSequence: 2,
                decision: 'DONE',
                outcomeStatus: 'BLOCKED_ENVIRONMENT',
                summary: 'Blocked by missing dependency',
            })
        ).rejects.toMatchObject({
            status: 400,
            message: 'Completion decision DONE 与 outcomeStatus BLOCKED_ENVIRONMENT 不匹配',
        })

        expect(runtimeServiceMocks.prisma.$transaction).not.toHaveBeenCalled()
        expect(runtimeServiceMocks.publishDeliveryReady).not.toHaveBeenCalled()
        expect(runtimeServiceMocks.publishCompletionJudged).not.toHaveBeenCalled()
    })

    it('stores artifact facts only when the derived artifact batch is newly created', async () => {
        const createMany = vi.fn().mockResolvedValue({ count: 1 })
        runtimeServiceMocks.batchPersist.mockResolvedValue({
            batchRecordId: 'batch_artifact',
            created: true,
            noop: false,
            replayed: true,
        })
        runtimeServiceMocks.prisma.$transaction.mockImplementation(async callback => callback({
            agentRunArtifact: {
                createMany,
            },
        }))

        const response = await uploadRunArtifacts(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'artifact_1',
            pickupLeaseVersion: 1,
            bundleSequence: 2,
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Execution summary',
                    content: 'Delivered runtime artifact path',
                },
            ],
        })

        expect(runtimeServiceMocks.assertAttemptFactWriteAllowed).toHaveBeenCalledWith(
            attempt,
            ['LEASED', 'PREFLIGHT_REPORTED', 'RUNNING']
        )
        expect(runtimeServiceMocks.batchPersist).toHaveBeenCalledWith({
            runId: 'run_1',
            attemptId: 'attempt_1',
            batchId: 'client:artifact:attempt_1:artifact_1',
            source: 'runtime-client',
            events: [
                expect.objectContaining({
                    eventId: 'artifact_1:artifact:1',
                    type: 'ARTIFACT_READY',
                    stage: 'DELIVERING',
                    payload: expect.objectContaining({
                        artifactType: 'RUN_SUMMARY',
                        title: 'Execution summary',
                        hasInlineContent: true,
                    }),
                }),
            ],
        })
        expect(createMany).toHaveBeenCalledWith({
            data: [
                {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    type: 'RUN_SUMMARY',
                    title: 'Execution summary',
                    content: 'Delivered runtime artifact path',
                    metadata: undefined,
                },
            ],
        })
        expect(response).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            details: {
                artifactCount: 1,
                replayed: true,
            },
        })
    })

    it('treats duplicate artifact payloads as noop and avoids rewriting artifact facts', async () => {
        const createMany = vi.fn().mockResolvedValue({ count: 0 })
        runtimeServiceMocks.batchPersist.mockResolvedValue({
            batchRecordId: 'batch_artifact',
            created: false,
            noop: true,
            replayed: false,
        })
        runtimeServiceMocks.prisma.$transaction.mockImplementation(async callback => callback({
            agentRunArtifact: {
                createMany,
            },
        }))

        const response = await uploadRunArtifacts(claims, 'run_1', 'attempt_1', {
            idempotencyKey: 'artifact_1',
            pickupLeaseVersion: 1,
            bundleSequence: 2,
            artifacts: [
                {
                    type: 'RUN_SUMMARY',
                    title: 'Execution summary',
                    content: 'Delivered runtime artifact path',
                },
            ],
        })

        expect(createMany).not.toHaveBeenCalled()
        expect(response).toEqual({
            accepted: true,
            runId: 'run_1',
            attemptId: 'attempt_1',
            noop: true,
            details: {
                artifactCount: 1,
                replayed: false,
            },
        })
    })
})
