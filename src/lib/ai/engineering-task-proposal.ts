import { z } from 'zod/v4'
import type { ExecutionReadyTaskPacketSeed } from '@/lib/ai/runtime/execution-ready-task-packet-service'

const ProposalPrioritySchema = z.enum(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'])
const ProposalArtifactSchema = z.enum(['PATCH_ARTIFACT', 'LOCAL_BRANCH', 'TEST_RESULT', 'RUN_SUMMARY'])

const ProposalRefSchema = z.object({
    id: z.string().min(1),
    title: z.string().min(1),
})

function normalizeStringList(values: string[] | undefined): string[] {
    return Array.from(new Set(
        (values ?? [])
            .map((value) => value.trim())
            .filter((value) => value.length > 0)
    ))
}

function renderListSection(title: string, values: string[]): string | null {
    if (values.length === 0) {
        return null
    }

    return `## ${title}\n${values.map((value) => `- ${value}`).join('\n')}`
}

function renderRefSection(
    title: string,
    values: Array<{
        id: string
        title: string
    }>
): string | null {
    if (values.length === 0) {
        return null
    }

    return `## ${title}\n${values.map((value) => `- ${value.title} (${value.id})`).join('\n')}`
}

export const AiEngineeringTaskProposalSchema = z.object({
    proposalId: z.string().min(1).optional(),
    workspaceId: z.string().min(1),
    title: z.string().min(1),
    projectId: z.string().min(1).nullable().optional(),
    projectName: z.string().min(1).nullable().optional(),
    phaseId: z.string().min(1).nullable().optional(),
    phaseName: z.string().min(1).nullable().optional(),
    priority: ProposalPrioritySchema.default('MEDIUM'),
    targetAiEmployeeId: z.string().min(1),
    targetAiEmployeeName: z.string().min(1).nullable().optional(),
    businessGoal: z.string().min(1),
    businessContext: z.string().min(1),
    whyNow: z.string().min(1).nullable().optional(),
    scopeIn: z.array(z.string().min(1)).default([]),
    scopeOut: z.array(z.string().min(1)).default([]),
    targetRepositoryId: z.string().min(1).nullable().optional(),
    targetRepositoryName: z.string().min(1).nullable().optional(),
    targetModules: z.array(z.string().min(1)).default([]),
    targetPaths: z.array(z.string().min(1)).default([]),
    relatedDocumentRefs: z.array(ProposalRefSchema).default([]),
    relatedTaskRefs: z.array(ProposalRefSchema).default([]),
    dependencyTaskRefs: z.array(ProposalRefSchema).default([]),
    constraints: z.array(z.string().min(1)).default([]),
    deliverables: z.array(z.string().min(1)).default([]),
    acceptanceCriteria: z.array(z.string().min(1)).default([]),
    testRequirements: z.array(z.string().min(1)).default([]),
    documentationRequirements: z.array(z.string().min(1)).default([]),
    requiredArtifacts: z.array(ProposalArtifactSchema).default([]),
    risks: z.array(z.string().min(1)).default([]),
    limitations: z.array(z.string().min(1)).default([]),
    disallowedActions: z.array(z.string().min(1)).default([]),
    assumptions: z.array(z.string().min(1)).default([]),
    humanDecisionBoundaries: z.array(z.string().min(1)).default([]),
})

export type AiEngineeringTaskProposal = z.infer<typeof AiEngineeringTaskProposalSchema>

export function buildAiEngineeringTaskProposalSummary(
    proposal: AiEngineeringTaskProposal
): string {
    const parts = [
        proposal.title.trim(),
        proposal.businessGoal.trim(),
        proposal.targetRepositoryName?.trim() ? `仓库:${proposal.targetRepositoryName.trim()}` : null,
    ]

    return parts.filter((value): value is string => Boolean(value && value.length > 0)).join(' · ')
}

export function buildTaskDescriptionFromAiEngineeringTaskProposal(
    proposal: AiEngineeringTaskProposal
): string {
    const scopeIn = normalizeStringList(proposal.scopeIn)
    const scopeOut = normalizeStringList(proposal.scopeOut)
    const targetModules = normalizeStringList(proposal.targetModules)
    const targetPaths = normalizeStringList(proposal.targetPaths)
    const constraints = normalizeStringList(proposal.constraints)
    const deliverables = normalizeStringList(proposal.deliverables)
    const acceptanceCriteria = normalizeStringList(proposal.acceptanceCriteria)
    const testRequirements = normalizeStringList(proposal.testRequirements)
    const documentationRequirements = normalizeStringList(proposal.documentationRequirements)
    const risks = normalizeStringList(proposal.risks)
    const limitations = normalizeStringList(proposal.limitations)
    const disallowedActions = normalizeStringList(proposal.disallowedActions)
    const assumptions = normalizeStringList(proposal.assumptions)
    const humanDecisionBoundaries = normalizeStringList(proposal.humanDecisionBoundaries)

    return [
        `# AI研发任务提案`,
        `## 任务目标\n${proposal.businessGoal}`,
        `## 业务背景\n${proposal.businessContext}`,
        proposal.whyNow ? `## Why Now\n${proposal.whyNow}` : null,
        proposal.targetRepositoryName
            ? `## 目标仓库\n- ${proposal.targetRepositoryName}${proposal.targetRepositoryId ? ` (${proposal.targetRepositoryId})` : ''}`
            : null,
        renderListSection('范围内', scopeIn),
        renderListSection('范围外', scopeOut),
        renderListSection('目标模块', targetModules),
        renderListSection('目标路径', targetPaths),
        renderRefSection('相关文档', proposal.relatedDocumentRefs),
        renderRefSection('相关任务', proposal.relatedTaskRefs),
        renderRefSection('依赖任务', proposal.dependencyTaskRefs),
        renderListSection('约束', constraints),
        renderListSection('交付物', deliverables),
        renderListSection('验收标准', acceptanceCriteria),
        renderListSection('测试要求', testRequirements),
        renderListSection('文档要求', documentationRequirements),
        renderListSection('风险', risks),
        renderListSection('限制', limitations),
        renderListSection('禁止动作', disallowedActions),
        renderListSection('假设', assumptions),
        renderListSection('需要人工决策的边界', humanDecisionBoundaries),
    ].filter((section): section is string => Boolean(section)).join('\n\n')
}

export function buildExecutionReadyTaskPacketSeedFromAiEngineeringTaskProposal(
    proposal: AiEngineeringTaskProposal
): ExecutionReadyTaskPacketSeed {
    return {
        sourceProposalId: proposal.proposalId ?? null,
        proposalSummary: [
            proposal.businessGoal,
            proposal.targetRepositoryName,
        ].filter((value): value is string => Boolean(value && value.trim().length > 0)).join(' · ') || proposal.title,
        problemStatement: proposal.businessContext,
        businessGoal: proposal.businessGoal,
        technicalGoal: proposal.businessGoal,
        whyNow: proposal.whyNow ?? null,
        definitionOfDone: proposal.acceptanceCriteria.length > 0
            ? proposal.acceptanceCriteria.join('；')
            : proposal.businessGoal,
        scopeIn: normalizeStringList(proposal.scopeIn),
        scopeOut: normalizeStringList(proposal.scopeOut),
        targetRepositoryId: proposal.targetRepositoryId ?? null,
        targetRepositoryName: proposal.targetRepositoryName ?? null,
        targetModules: normalizeStringList(proposal.targetModules),
        targetPaths: normalizeStringList(proposal.targetPaths),
        relatedDocumentRefs: proposal.relatedDocumentRefs,
        relatedTaskRefs: proposal.relatedTaskRefs,
        dependencyTaskRefs: proposal.dependencyTaskRefs,
        constraints: normalizeStringList([...proposal.constraints, ...proposal.limitations]),
        deliverables: normalizeStringList(proposal.deliverables),
        acceptanceCriteria: normalizeStringList(proposal.acceptanceCriteria),
        testRequirements: normalizeStringList(proposal.testRequirements),
        documentationRequirements: normalizeStringList(proposal.documentationRequirements),
        requiredArtifacts: proposal.requiredArtifacts,
        risks: normalizeStringList(proposal.risks),
        disallowedActions: normalizeStringList(proposal.disallowedActions),
        assumptions: normalizeStringList(proposal.assumptions),
        humanDecisionBoundaries: normalizeStringList(proposal.humanDecisionBoundaries),
    }
}
