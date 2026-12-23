import { beforeEach, describe, expect, it, vi } from 'vitest'

const authMock = vi.hoisted(() => vi.fn())
const createTaskWithUserIdMock = vi.hoisted(() => vi.fn())
const resolveWorkspaceAiEmployeeReferenceMock = vi.hoisted(() => vi.fn())
const getAiEngineeringTaskProposalByIdMock = vi.hoisted(() => vi.fn())
const persistAiEngineeringTaskProposalMock = vi.hoisted(() => vi.fn())
const markAiEngineeringTaskProposalConfirmedMock = vi.hoisted(() => vi.fn())
const markAiEngineeringTaskProposalAppliedMock = vi.hoisted(() => vi.fn())
const createProjectManagerActionLogMock = vi.hoisted(() => vi.fn())

vi.mock('@/auth', () => ({
    auth: authMock,
}))

vi.mock('@/lib/ai/project-manager/prisma-ai-engineering-task-proposal-store', () => ({
    getAiEngineeringTaskProposalById: getAiEngineeringTaskProposalByIdMock,
    persistAiEngineeringTaskProposal: persistAiEngineeringTaskProposalMock,
    markAiEngineeringTaskProposalConfirmed: markAiEngineeringTaskProposalConfirmedMock,
    markAiEngineeringTaskProposalApplied: markAiEngineeringTaskProposalAppliedMock,
}))

vi.mock('@/lib/ai/project-manager/prisma-project-manager-action-log-store', () => ({
    createProjectManagerActionLog: createProjectManagerActionLogMock,
}))

vi.mock('../task', () => ({
    createTaskWithUserId: createTaskWithUserIdMock,
}))

vi.mock('@/lib/ai/runtime/workspace-ai-employee-service', () => ({
    resolveWorkspaceAiEmployeeReference: resolveWorkspaceAiEmployeeReferenceMock,
}))

import { confirmAiEngineeringTaskProposal } from '../ai-engineering-task-proposal'

describe('confirmAiEngineeringTaskProposal', () => {
    const storedProposal = {
        id: 'proposal_1',
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        phaseId: 'phase_1',
        sourceTaskId: null,
        status: 'PENDING_CONFIRMATION',
        title: '补充登录验证码错误提示',
        priority: 'HIGH',
        targetEmployeeId: 'ai-rd-engineer',
        summary: '补充登录验证码错误提示 · 提升登录失败反馈质量',
        proposal: {
            proposalId: 'proposal_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            phaseId: 'phase_1',
            title: '补充登录验证码错误提示',
            priority: 'HIGH',
            targetAiEmployeeId: 'ai-rd-engineer',
            targetAiEmployeeName: '智能研发工程师',
            businessGoal: '提升登录失败反馈质量',
            businessContext: '当前验证码错误提示不清晰，用户无法快速判断问题。',
            whyNow: '该问题影响当前登录转化。',
            targetRepositoryId: 'repo_web',
            targetRepositoryName: 'startnoow-web',
            targetModules: ['auth', 'login-form'],
            targetPaths: ['src/app/api/auth', 'src/components/auth'],
            scopeIn: ['错误码处理', '前端提示映射'],
            scopeOut: ['短信供应商切换'],
            relatedDocumentRefs: [{ id: 'doc_1', title: '登录流程说明' }],
            relatedTaskRefs: [{ id: 'task_legacy', title: '优化登录体验' }],
            dependencyTaskRefs: [],
            constraints: ['保持现有登录入口兼容'],
            deliverables: ['代码修改', '验证结果'],
            acceptanceCriteria: ['验证码错误时展示明确提示'],
            testRequirements: ['验证验证码错误场景'],
            documentationRequirements: ['补充验证说明'],
            requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
            risks: ['可能影响现有错误码兼容'],
            limitations: ['不可修改短信供应商接入层'],
            disallowedActions: ['不可重构整个登录系统'],
            assumptions: ['现有后端支持错误码透传'],
            humanDecisionBoundaries: ['如果需改短信供应商，必须 Ask Human'],
        },
        createdById: 'user_1',
        confirmedByUserId: null,
        confirmedAt: null,
        rejectedAt: null,
        appliedAt: null,
        appliedTaskId: null,
        createdAt: '2026-04-22T12:00:00.000Z',
        updatedAt: '2026-04-22T12:00:00.000Z',
    }

    beforeEach(() => {
        vi.clearAllMocks()

        authMock.mockResolvedValue({
            user: {
                id: 'user_1',
                name: 'Alan',
            },
        })
        getAiEngineeringTaskProposalByIdMock.mockResolvedValue(null)
        persistAiEngineeringTaskProposalMock.mockResolvedValue(storedProposal)
        markAiEngineeringTaskProposalConfirmedMock.mockResolvedValue({
            ...storedProposal,
            status: 'CONFIRMED',
            confirmedByUserId: 'user_1',
            confirmedAt: '2026-04-22T12:05:00.000Z',
        })
        markAiEngineeringTaskProposalAppliedMock.mockResolvedValue({
            ...storedProposal,
            status: 'APPLIED',
            appliedTaskId: 'task_1',
            appliedAt: '2026-04-22T12:10:00.000Z',
        })
        createProjectManagerActionLogMock.mockResolvedValue({
            id: 'log_1',
        })

        createTaskWithUserIdMock.mockResolvedValue({
            success: true,
            task: {
                id: 'task_1',
                title: '补充登录验证码错误提示',
                assignedAiEmployeeId: 'employee_rd',
            },
            executionStart: {
                success: true,
                run: {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    executionThreadId: 'thread_1',
                    runtimeProfileId: 'profile_1',
                    dispatchMode: 'USER_MANUAL_MCP',
                    requiresPickupLease: true,
                    runStatus: 'WAITING_LOCAL_PICKUP',
                    attemptStatus: 'DISPATCHED',
                    publishedAt: '2026-04-22T12:00:00.000Z',
                },
            },
        })
        resolveWorkspaceAiEmployeeReferenceMock.mockResolvedValue({
            employee: {
                id: 'employee_rd',
                name: '智能研发工程师',
            },
            template: {
                roleId: 'ai-rd-engineer',
            },
        })
    })

    it('creates an ai-owned execution task from a confirmed engineering proposal', async () => {
        const result = await confirmAiEngineeringTaskProposal({
            proposalId: 'proposal_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            phaseId: 'phase_1',
            title: '补充登录验证码错误提示',
            priority: 'HIGH',
            targetAiEmployeeId: 'ai-rd-engineer',
            targetAiEmployeeName: '智能研发工程师',
            businessGoal: '提升登录失败反馈质量',
            businessContext: '当前验证码错误提示不清晰，用户无法快速判断问题。',
            whyNow: '该问题影响当前登录转化。',
            targetRepositoryId: 'repo_web',
            targetRepositoryName: 'startnoow-web',
            targetModules: ['auth', 'login-form'],
            targetPaths: ['src/app/api/auth', 'src/components/auth'],
            scopeIn: ['错误码处理', '前端提示映射'],
            scopeOut: ['短信供应商切换'],
            relatedDocumentRefs: [{ id: 'doc_1', title: '登录流程说明' }],
            relatedTaskRefs: [{ id: 'task_legacy', title: '优化登录体验' }],
            dependencyTaskRefs: [],
            constraints: ['保持现有登录入口兼容'],
            deliverables: ['代码修改', '验证结果'],
            acceptanceCriteria: ['验证码错误时展示明确提示'],
            testRequirements: ['验证验证码错误场景'],
            documentationRequirements: ['补充验证说明'],
            requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
            risks: ['可能影响现有错误码兼容'],
            limitations: ['不可修改短信供应商接入层'],
            disallowedActions: ['不可重构整个登录系统'],
            assumptions: ['现有后端支持错误码透传'],
            humanDecisionBoundaries: ['如果需改短信供应商，必须 Ask Human'],
        })

        expect(resolveWorkspaceAiEmployeeReferenceMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            targetAiEmployeeId: 'ai-rd-engineer',
            targetAiEmployeeName: '智能研发工程师',
            createdById: 'user_1',
        })
        expect(persistAiEngineeringTaskProposalMock).toHaveBeenCalledWith(expect.objectContaining({
            proposalId: 'proposal_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            phaseId: 'phase_1',
            title: '补充登录验证码错误提示',
            priority: 'HIGH',
            targetEmployeeId: 'ai-rd-engineer',
            createdById: 'user_1',
        }))
        expect(markAiEngineeringTaskProposalConfirmedMock).toHaveBeenCalledWith({
            proposalId: 'proposal_1',
            workspaceId: 'workspace_1',
            confirmedByUserId: 'user_1',
        })
        expect(createTaskWithUserIdMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            phaseId: 'phase_1',
            title: '补充登录验证码错误提示',
            description: expect.stringContaining('# AI研发任务提案'),
            priority: 'HIGH',
            assigneeId: 'ai:employee_rd',
            targetRepositoryId: 'repo_web',
            sourceProposalId: 'proposal_1',
            executionReadyTaskPacketSeed: expect.objectContaining({
                sourceProposalId: 'proposal_1',
                businessGoal: '提升登录失败反馈质量',
                technicalGoal: '提升登录失败反馈质量',
                targetRepositoryId: 'repo_web',
                targetRepositoryName: 'startnoow-web',
                acceptanceCriteria: ['验证码错误时展示明确提示'],
                requiredArtifacts: ['PATCH_ARTIFACT', 'RUN_SUMMARY'],
            }),
        }, 'user_1', 'Alan')
        expect(markAiEngineeringTaskProposalAppliedMock).toHaveBeenCalledWith({
            proposalId: 'proposal_1',
            workspaceId: 'workspace_1',
            appliedTaskId: 'task_1',
        })
        expect(createProjectManagerActionLogMock).toHaveBeenCalledWith({
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            proposalId: 'proposal_1',
            employeeId: 'employee_rd',
            actionType: 'AI_ENGINEERING_PROPOSAL_CONFIRMED',
            actionStatus: 'COMPLETED',
            summary: '确认 AI 研发提案「补充登录验证码错误提示」并创建执行任务',
            actionPayload: {
                phaseId: 'phase_1',
                targetRepositoryId: 'repo_web',
                targetAiEmployeeId: 'ai-rd-engineer',
                resolvedEmployeeId: 'employee_rd',
                appliedTaskId: 'task_1',
                runId: 'run_1',
            },
            createdById: 'user_1',
        })
        expect(result).toEqual({
            success: true,
            message: 'AI 研发任务提案已确认并创建执行任务',
            task: {
                id: 'task_1',
                title: '补充登录验证码错误提示',
                assignedAiEmployeeId: 'employee_rd',
                assigneeName: '智能研发工程师',
                assigneeNames: ['智能研发工程师'],
                projectColor: null,
            },
            executionStart: {
                success: true,
                run: {
                    runId: 'run_1',
                    attemptId: 'attempt_1',
                    attemptNo: 1,
                    executionThreadId: 'thread_1',
                    runtimeProfileId: 'profile_1',
                    dispatchMode: 'USER_MANUAL_MCP',
                    requiresPickupLease: true,
                    runStatus: 'WAITING_LOCAL_PICKUP',
                    attemptStatus: 'DISPATCHED',
                    publishedAt: '2026-04-22T12:00:00.000Z',
                },
            },
            proposalId: 'proposal_1',
            targetAiEmployeeId: 'employee_rd',
        })
    })

    it('falls back to the default ai-rd-engineer template when the proposal stores a placeholder employee id', async () => {
        resolveWorkspaceAiEmployeeReferenceMock
            .mockResolvedValueOnce({
                employee: null,
                template: null,
            })
            .mockResolvedValueOnce({
                employee: {
                    id: 'employee_rd_default',
                },
                template: {
                    roleId: 'ai-rd-engineer',
                },
            })

        createTaskWithUserIdMock.mockResolvedValueOnce({
            success: true,
            task: {
                id: 'task_2',
                title: '接入本地执行链',
                assignedAiEmployeeId: 'employee_rd_default',
            },
            executionStart: null,
        })

        const result = await confirmAiEngineeringTaskProposal({
            proposalId: 'proposal_1',
            workspaceId: 'workspace_1',
            projectId: 'project_1',
            title: '接入本地执行链',
            priority: 'HIGH',
            targetAiEmployeeId: 'employee_rd_1',
            businessGoal: '让 智能研发工程师可以执行本地任务',
            businessContext: '当前提案里保存的是占位 employee id。',
        })

        expect(resolveWorkspaceAiEmployeeReferenceMock).toHaveBeenNthCalledWith(1, {
            workspaceId: 'workspace_1',
            targetAiEmployeeId: 'employee_rd_1',
            targetAiEmployeeName: null,
            createdById: 'user_1',
        })
        expect(resolveWorkspaceAiEmployeeReferenceMock).toHaveBeenNthCalledWith(2, {
            workspaceId: 'workspace_1',
            targetAiEmployeeId: 'ai-rd-engineer',
            targetAiEmployeeName: '智能研发工程师',
            createdById: 'user_1',
        })
        expect(createTaskWithUserIdMock).toHaveBeenCalledWith(expect.objectContaining({
            title: '接入本地执行链',
            assigneeId: 'ai:employee_rd_default',
        }), 'user_1', 'Alan')
        expect(result).toEqual(expect.objectContaining({
            success: true,
            targetAiEmployeeId: 'employee_rd_default',
        }))
    })

    it('fails when the target ai employee cannot be resolved in the workspace', async () => {
        resolveWorkspaceAiEmployeeReferenceMock
            .mockResolvedValueOnce({
                employee: null,
                template: {
                    roleId: 'ai-rd-engineer',
                },
            })
            .mockResolvedValueOnce({
                employee: null,
                template: {
                    roleId: 'ai-rd-engineer',
                },
            })

        const result = await confirmAiEngineeringTaskProposal({
            proposalId: 'proposal_2',
            workspaceId: 'workspace_1',
            title: '补充注册页错误提示',
            priority: 'MEDIUM',
            targetAiEmployeeId: 'ai-rd-engineer',
            targetAiEmployeeName: '智能研发工程师',
            businessGoal: '减少注册失败后的用户困惑',
            businessContext: '注册失败时，错误信息过于笼统。',
        })

        expect(createTaskWithUserIdMock).not.toHaveBeenCalled()
        expect(createProjectManagerActionLogMock).not.toHaveBeenCalled()
        expect(result).toEqual({
            success: false,
            message: '目标智能成员不存在或尚未初始化，请先在智能成员中完成初始化。',
        })
    })

    it('rejects malformed proposals', async () => {
        const result = await confirmAiEngineeringTaskProposal({
            workspaceId: 'workspace_1',
        })

        expect(createTaskWithUserIdMock).not.toHaveBeenCalled()
        expect(createProjectManagerActionLogMock).not.toHaveBeenCalled()
        expect(result.success).toBe(false)
    })

    it('loads the persisted proposal payload when only proposal id is provided', async () => {
        getAiEngineeringTaskProposalByIdMock.mockResolvedValue(storedProposal)

        const result = await confirmAiEngineeringTaskProposal({
            proposalId: 'proposal_1',
            workspaceId: 'workspace_1',
        })

        expect(getAiEngineeringTaskProposalByIdMock).toHaveBeenCalledWith('proposal_1', 'workspace_1')
        expect(persistAiEngineeringTaskProposalMock).not.toHaveBeenCalled()
        expect(createTaskWithUserIdMock).toHaveBeenCalledWith(expect.objectContaining({
            title: '补充登录验证码错误提示',
            sourceProposalId: 'proposal_1',
        }), 'user_1', 'Alan')
        expect(createProjectManagerActionLogMock).toHaveBeenCalledTimes(1)
        expect(result.success).toBe(true)
    })
})
