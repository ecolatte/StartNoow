import { beforeEach, describe, expect, it, vi } from 'vitest'

const confirmAiEngineeringTaskProposalActionMock = vi.hoisted(() => vi.fn())
const persistAiEngineeringTaskProposalMock = vi.hoisted(() => vi.fn())
const createProjectManagerActionLogMock = vi.hoisted(() => vi.fn())

vi.mock('@/app/actions/ai-engineering-task-proposal', () => ({
  confirmAiEngineeringTaskProposal: confirmAiEngineeringTaskProposalActionMock,
}))

vi.mock('@/lib/ai/project-manager/prisma-ai-engineering-task-proposal-store', () => ({
  persistAiEngineeringTaskProposal: persistAiEngineeringTaskProposalMock,
}))

vi.mock('@/lib/ai/project-manager/prisma-project-manager-action-log-store', () => ({
  createProjectManagerActionLog: createProjectManagerActionLogMock,
}))

vi.mock('@/app/actions/task', () => ({
  createTaskWithUserId: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  getTask: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {},
}))

vi.mock('@/lib/ai/intelligence', () => ({
  getSmartScheduler: vi.fn(),
}))

vi.mock('@/lib/permissions/permission', () => ({
  checkWorkspacePermission: vi.fn(),
  checkProjectPermission: vi.fn(),
}))

import { confirmAiEngineeringTaskProposal, previewAiEngineeringTaskProposal } from '../task-tools'

describe('confirmAiEngineeringTaskProposal tool', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createProjectManagerActionLogMock.mockResolvedValue({
      id: 'log_1',
    })
    persistAiEngineeringTaskProposalMock.mockResolvedValue({
      id: 'proposal_preview_1',
      workspaceId: 'workspace_1',
      projectId: 'project_1',
      phaseId: null,
      sourceTaskId: null,
      status: 'PENDING_CONFIRMATION',
      title: '接入 Codex 自动执行',
      priority: 'HIGH',
      targetEmployeeId: 'employee_rd_1',
      summary: '接入 Codex 自动执行 · 让 智能研发工程师可以将任务下发到本地 Codex',
      proposal: {
        proposalId: 'proposal_preview_1',
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        title: '接入 Codex 自动执行',
        priority: 'HIGH',
        targetAiEmployeeId: 'employee_rd_1',
        targetAiEmployeeName: '沈砚之',
        businessGoal: '让 智能研发工程师可以将任务下发到本地 Codex',
        businessContext: '目前平台内已经有提案结构，但还缺用户确认卡与正式任务创建链路。',
        scopeIn: [],
        scopeOut: [],
        targetModules: [],
        targetPaths: [],
        relatedDocumentRefs: [],
        relatedTaskRefs: [],
        dependencyTaskRefs: [],
        constraints: [],
        deliverables: ['研发任务', '执行 packet'],
        acceptanceCriteria: ['用户确认后可一键创建执行任务'],
        testRequirements: [],
        documentationRequirements: [],
        requiredArtifacts: [],
        risks: [],
        limitations: [],
        disallowedActions: [],
        assumptions: [],
        humanDecisionBoundaries: [],
      },
      createdById: 'user_1',
      confirmedByUserId: null,
      confirmedAt: null,
      rejectedAt: null,
      appliedAt: null,
      appliedTaskId: null,
      createdAt: '2026-04-22T12:00:00.000Z',
      updatedAt: '2026-04-22T12:00:00.000Z',
    })
  })

  it('confirms the proposal and returns a task-detail navigation result', async () => {
    confirmAiEngineeringTaskProposalActionMock.mockResolvedValue({
      success: true,
      message: 'AI 研发任务提案已确认并创建执行任务',
      proposalId: 'proposal_1',
      targetAiEmployeeId: 'employee_rd_1',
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
      task: {
        id: 'task_1',
        title: '接入 Codex 自动执行',
        projectId: 'project_1',
        projectName: 'StartNoow Runtime',
      },
    })

    const result = await confirmAiEngineeringTaskProposal.execute(
      {
        proposalId: 'proposal_1',
        workspaceId: 'workspace_1',
        title: '接入 Codex 自动执行',
        targetAiEmployeeId: 'employee_rd_1',
        businessGoal: '让 智能研发工程师能把任务自动下发给本地 Codex',
        businessContext: '当前提案已经确认，需要正式创建执行任务并进入运行态。',
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
      }
    )

    expect(confirmAiEngineeringTaskProposalActionMock).toHaveBeenCalledWith({
      proposalId: 'proposal_1',
      workspaceId: 'workspace_1',
      title: '接入 Codex 自动执行',
      targetAiEmployeeId: 'employee_rd_1',
      businessGoal: '让 智能研发工程师能把任务自动下发给本地 Codex',
      businessContext: '当前提案已经确认，需要正式创建执行任务并进入运行态。',
    })

    expect(result).toEqual(expect.objectContaining({
      success: true,
      data: expect.objectContaining({
        proposalId: 'proposal_1',
        targetAiEmployeeId: 'employee_rd_1',
        executionStart: expect.objectContaining({
          success: true,
          run: expect.objectContaining({
            runId: 'run_1',
            runStatus: 'WAITING_LOCAL_PICKUP',
          }),
        }),
        task: expect.objectContaining({
          id: 'task_1',
          title: '接入 Codex 自动执行',
        }),
        _refresh: {
          type: 'tasks',
          taskId: 'task_1',
          projectId: 'project_1',
        },
      }),
      navigation: expect.objectContaining({
        action: 'navigate',
        target: {
          view: 'task-detail',
          id: 'task_1',
          projectId: 'project_1',
        },
      }),
    }))
  })

  it('returns a structured error when proposal confirmation fails', async () => {
    confirmAiEngineeringTaskProposalActionMock.mockResolvedValue({
      success: false,
      message: 'AI 研发任务提案格式不正确',
    })

    const result = await confirmAiEngineeringTaskProposal.execute(
      {
        workspaceId: 'workspace_1',
        title: '无效提案',
        targetAiEmployeeId: 'employee_rd_1',
        businessGoal: '补齐执行链',
        businessContext: '提案字段不完整。',
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
      }
    )

    expect(result).toEqual(expect.objectContaining({
      success: false,
      message: 'AI 研发任务提案格式不正确',
      errorMessage: '✗ AI 研发任务提案格式不正确',
    }))
  })

  it('previews a proposal without creating a task', async () => {
    const result = await previewAiEngineeringTaskProposal.execute(
      {
        proposalId: 'proposal_preview_1',
        workspaceId: 'workspace_1',
        projectId: 'project_1',
        projectName: 'StartNoow Runtime',
        title: '接入 Codex 自动执行',
        priority: 'HIGH',
        targetAiEmployeeId: 'employee_rd_1',
        targetAiEmployeeName: '沈砚之',
        businessGoal: '让 智能研发工程师可以将任务下发到本地 Codex',
        businessContext: '目前平台内已经有提案结构，但还缺用户确认卡与正式任务创建链路。',
        deliverables: ['研发任务', '执行 packet'],
        acceptanceCriteria: ['用户确认后可一键创建执行任务'],
      },
      {
        userId: 'user_1',
        workspaceId: 'workspace_1',
      }
    )

    expect(confirmAiEngineeringTaskProposalActionMock).not.toHaveBeenCalled()
    expect(persistAiEngineeringTaskProposalMock).toHaveBeenCalledWith(expect.objectContaining({
      proposalId: 'proposal_preview_1',
      workspaceId: 'workspace_1',
      projectId: 'project_1',
      title: '接入 Codex 自动执行',
      priority: 'HIGH',
      targetEmployeeId: 'employee_rd_1',
      createdById: 'user_1',
    }))
    expect(createProjectManagerActionLogMock).toHaveBeenCalledWith({
      workspaceId: 'workspace_1',
      projectId: 'project_1',
      proposalId: 'proposal_preview_1',
      employeeId: 'employee_rd_1',
      actionType: 'AI_ENGINEERING_PROPOSAL_DRAFTED',
      actionStatus: 'COMPLETED',
      summary: '生成 AI 研发提案「接入 Codex 自动执行」等待确认',
      actionPayload: {
        phaseId: null,
        sourceTaskId: null,
        priority: 'HIGH',
      },
      createdById: 'user_1',
    })
    expect(result).toEqual(expect.objectContaining({
      success: true,
      message: 'AI 研发任务提案已生成，等待确认',
      data: expect.objectContaining({
        status: 'PENDING_CONFIRMATION',
        proposalId: 'proposal_preview_1',
        proposal: expect.objectContaining({
          proposalId: 'proposal_preview_1',
          workspaceId: 'workspace_1',
          projectId: 'project_1',
          title: '接入 Codex 自动执行',
          priority: 'HIGH',
          targetAiEmployeeId: 'employee_rd_1',
        }),
      }),
    }))
  })
})
