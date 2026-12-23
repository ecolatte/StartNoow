'use server'

import { auth } from '@/auth'
import { createAiMemberKey } from '@/lib/assignable-members'
import {
    AiEngineeringTaskProposalSchema,
    buildExecutionReadyTaskPacketSeedFromAiEngineeringTaskProposal,
    buildTaskDescriptionFromAiEngineeringTaskProposal,
} from '@/lib/ai/engineering-task-proposal'
import {
    getAiEngineeringTaskProposalById,
    markAiEngineeringTaskProposalApplied,
    markAiEngineeringTaskProposalConfirmed,
    persistAiEngineeringTaskProposal,
} from '@/lib/ai/project-manager/prisma-ai-engineering-task-proposal-store'
import { createProjectManagerActionLog } from '@/lib/ai/project-manager/prisma-project-manager-action-log-store'
import { resolveWorkspaceAiEmployeeReference } from '@/lib/ai/runtime/workspace-ai-employee-service'
import { createTaskWithUserId } from './task'

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null
}

function readString(value: unknown): string | null {
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

export async function confirmAiEngineeringTaskProposal(input: unknown) {
    const session = await auth()
    if (!session?.user?.id) {
        return { success: false, message: '请先登录' }
    }

    const rawInput = asRecord(input)
    const proposalId = readString(rawInput?.proposalId)
    const workspaceIdHint = readString(rawInput?.workspaceId)
    const storedProposal = proposalId
        ? await getAiEngineeringTaskProposalById(proposalId, workspaceIdHint)
        : null
    const mergedInput = storedProposal
        ? {
            ...rawInput,
            ...storedProposal.proposal,
            proposalId: storedProposal.id,
            workspaceId: storedProposal.workspaceId,
        }
        : input

    const parsed = AiEngineeringTaskProposalSchema.safeParse(mergedInput)
    if (!parsed.success) {
        return {
            success: false,
            message: parsed.error.issues[0]?.message || 'AI 研发任务提案格式不正确',
        }
    }

    let proposal = parsed.data
    const persistedProposal = storedProposal ?? await persistAiEngineeringTaskProposal({
        proposalId: proposal.proposalId ?? null,
        workspaceId: proposal.workspaceId,
        projectId: proposal.projectId ?? null,
        phaseId: proposal.phaseId ?? null,
        title: proposal.title,
        priority: proposal.priority,
        targetEmployeeId: proposal.targetAiEmployeeId,
        proposalPayload: proposal,
        createdById: session.user.id,
    })

    proposal = {
        ...proposal,
        proposalId: persistedProposal.id,
    }

    let resolvedEmployee = await resolveWorkspaceAiEmployeeReference({
        workspaceId: proposal.workspaceId,
        targetAiEmployeeId: proposal.targetAiEmployeeId,
        targetAiEmployeeName: proposal.targetAiEmployeeName ?? null,
        createdById: session.user.id,
    })

    // 兼容兜底：
    // 模型有时会写入占位型 targetAiEmployeeId（例如 employee_rd_1），
    // 这里回退到默认 智能研发工程师模板，避免确认按钮因占位 ID 失效而阻塞。
    if (!resolvedEmployee.employee) {
        const fallbackResolvedEmployee = await resolveWorkspaceAiEmployeeReference({
            workspaceId: proposal.workspaceId,
            targetAiEmployeeId: 'ai-rd-engineer',
            targetAiEmployeeName: proposal.targetAiEmployeeName ?? '智能研发工程师',
            createdById: session.user.id,
        })

        if (fallbackResolvedEmployee.employee) {
            resolvedEmployee = fallbackResolvedEmployee
        }
    }

    if (!resolvedEmployee.employee) {
        return {
            success: false,
            message: '目标智能成员不存在或尚未初始化，请先在智能成员中完成初始化。',
        }
    }

    await markAiEngineeringTaskProposalConfirmed({
        proposalId: persistedProposal.id,
        workspaceId: proposal.workspaceId,
        confirmedByUserId: session.user.id,
    })

    const result = await createTaskWithUserId({
        workspaceId: proposal.workspaceId,
        projectId: proposal.projectId ?? undefined,
        phaseId: proposal.phaseId ?? undefined,
        title: proposal.title,
        description: buildTaskDescriptionFromAiEngineeringTaskProposal(proposal),
        priority: proposal.priority,
        assigneeId: createAiMemberKey(resolvedEmployee.employee.id),
        targetRepositoryId: proposal.targetRepositoryId ?? undefined,
        sourceProposalId: persistedProposal.id,
        executionReadyTaskPacketSeed: buildExecutionReadyTaskPacketSeedFromAiEngineeringTaskProposal(proposal),
    }, session.user.id, session.user.name ?? undefined)

    if (!result.success || !result.task) {
        return {
            success: false,
            message: result.message || '确认 AI 研发任务提案失败',
            proposalId: persistedProposal.id,
        }
    }

    try {
        await markAiEngineeringTaskProposalApplied({
            proposalId: persistedProposal.id,
            workspaceId: proposal.workspaceId,
            appliedTaskId: result.task.id,
        })
    } catch (error) {
        console.error('Failed to mark AI engineering task proposal as applied:', error)
    }

    try {
        const executionRunId = result.executionStart && 'run' in result.executionStart
            && result.executionStart.run
            ? result.executionStart.run.runId
            : null

        await createProjectManagerActionLog({
            workspaceId: proposal.workspaceId,
            projectId: proposal.projectId ?? null,
            proposalId: persistedProposal.id,
            employeeId: resolvedEmployee.employee.id,
            actionType: 'AI_ENGINEERING_PROPOSAL_CONFIRMED',
            actionStatus: 'COMPLETED',
            summary: `确认 AI 研发提案「${proposal.title}」并创建执行任务`,
            actionPayload: {
                phaseId: proposal.phaseId ?? null,
                targetRepositoryId: proposal.targetRepositoryId ?? null,
                targetAiEmployeeId: proposal.targetAiEmployeeId,
                resolvedEmployeeId: resolvedEmployee.employee.id,
                appliedTaskId: result.task.id,
                runId: executionRunId,
            },
            createdById: session.user.id,
        })
    } catch (error) {
        console.error('Failed to create project manager action log for AI engineering proposal confirmation:', error)
    }

    return {
        success: true,
        message: 'AI 研发任务提案已确认并创建执行任务',
        task: {
            ...result.task,
            projectColor: 'projectColor' in result.task ? result.task.projectColor : null,
            assigneeName: resolvedEmployee.employee.name,
            assigneeNames: [resolvedEmployee.employee.name],
        },
        executionStart: result.executionStart ?? null,
        proposalId: persistedProposal.id,
        targetAiEmployeeId: resolvedEmployee.employee.id,
    }
}
