import { prisma } from '@/lib/prisma'
import {
    AiEngineeringTaskProposalSchema,
    buildAiEngineeringTaskProposalSummary,
    type AiEngineeringTaskProposal,
} from '@/lib/ai/engineering-task-proposal'
import { toPrismaJsonValue } from '@/lib/ai/runtime/runtime-json'

type AiEngineeringTaskProposalDelegate = {
    findFirst: (args: unknown) => Promise<unknown>
    create: (args: unknown) => Promise<unknown>
    update: (args: unknown) => Promise<unknown>
}

type AiEngineeringTaskProposalDbClient = unknown

type AiEngineeringTaskProposalRecord = {
    id: string
    workspaceId: string
    projectId: string | null
    phaseId: string | null
    sourceTaskId: string | null
    status: string
    title: string
    priority: string
    targetEmployeeId: string
    summary: string | null
    proposalPayload: unknown
    createdById: string | null
    confirmedByUserId: string | null
    confirmedAt: Date | null
    rejectedAt: Date | null
    appliedAt: Date | null
    appliedTaskId: string | null
    createdAt: Date
    updatedAt: Date
}

export type StoredAiEngineeringTaskProposal = {
    id: string
    workspaceId: string
    projectId: string | null
    phaseId: string | null
    sourceTaskId: string | null
    status: string
    title: string
    priority: string
    targetEmployeeId: string
    summary: string | null
    proposal: AiEngineeringTaskProposal
    createdById: string | null
    confirmedByUserId: string | null
    confirmedAt: string | null
    rejectedAt: string | null
    appliedAt: string | null
    appliedTaskId: string | null
    createdAt: string
    updatedAt: string
}

export type PersistAiEngineeringTaskProposalInput = {
    proposalId?: string | null
    workspaceId: string
    projectId?: string | null
    phaseId?: string | null
    sourceTaskId?: string | null
    title: string
    priority?: string | null
    targetEmployeeId: string
    summary?: string | null
    proposalPayload: AiEngineeringTaskProposal
    createdById?: string | null
}

const AI_ENGINEERING_TASK_PROPOSAL_SELECT = {
    id: true,
    workspaceId: true,
    projectId: true,
    phaseId: true,
    sourceTaskId: true,
    status: true,
    title: true,
    priority: true,
    targetEmployeeId: true,
    summary: true,
    proposalPayload: true,
    createdById: true,
    confirmedByUserId: true,
    confirmedAt: true,
    rejectedAt: true,
    appliedAt: true,
    appliedTaskId: true,
    createdAt: true,
    updatedAt: true,
} as const

function getAiEngineeringTaskProposalDelegate(
    db: AiEngineeringTaskProposalDbClient
): AiEngineeringTaskProposalDelegate {
    const delegate = (db as {
        aiEngineeringTaskProposal?: AiEngineeringTaskProposalDelegate
    }).aiEngineeringTaskProposal

    if (!delegate) {
        throw new Error('当前 Prisma Client 尚未包含 AiEngineeringTaskProposal 模型，请先完成生成或迁移。')
    }

    return delegate
}

function readStoredProposalPayload(
    proposalPayload: unknown,
    proposalId: string
): AiEngineeringTaskProposal {
    const parsed = AiEngineeringTaskProposalSchema.parse(proposalPayload)
    return {
        ...parsed,
        proposalId,
    }
}

function summarizeAiEngineeringTaskProposal(
    record: AiEngineeringTaskProposalRecord
): StoredAiEngineeringTaskProposal {
    return {
        id: record.id,
        workspaceId: record.workspaceId,
        projectId: record.projectId,
        phaseId: record.phaseId,
        sourceTaskId: record.sourceTaskId,
        status: record.status,
        title: record.title,
        priority: record.priority,
        targetEmployeeId: record.targetEmployeeId,
        summary: record.summary,
        proposal: readStoredProposalPayload(record.proposalPayload, record.id),
        createdById: record.createdById,
        confirmedByUserId: record.confirmedByUserId,
        confirmedAt: record.confirmedAt?.toISOString() ?? null,
        rejectedAt: record.rejectedAt?.toISOString() ?? null,
        appliedAt: record.appliedAt?.toISOString() ?? null,
        appliedTaskId: record.appliedTaskId,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
    }
}

export async function persistAiEngineeringTaskProposal(
    input: PersistAiEngineeringTaskProposalInput,
    db: AiEngineeringTaskProposalDbClient = prisma
): Promise<StoredAiEngineeringTaskProposal> {
    const delegate = getAiEngineeringTaskProposalDelegate(db)
    const existing = input.proposalId
        ? await delegate.findFirst({
            where: {
                id: input.proposalId,
                workspaceId: input.workspaceId,
            },
            select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
        }) as AiEngineeringTaskProposalRecord | null
        : null

    if (existing && existing.status !== 'PENDING_CONFIRMATION') {
        return summarizeAiEngineeringTaskProposal(existing)
    }

    const summary = input.summary?.trim() || buildAiEngineeringTaskProposalSummary(input.proposalPayload)
    const data = {
        workspaceId: input.workspaceId,
        projectId: input.projectId ?? null,
        phaseId: input.phaseId ?? null,
        sourceTaskId: input.sourceTaskId ?? null,
        status: 'PENDING_CONFIRMATION',
        title: input.title,
        priority: input.priority ?? 'MEDIUM',
        targetEmployeeId: input.targetEmployeeId,
        summary,
        proposalPayload: toPrismaJsonValue({
            ...input.proposalPayload,
            proposalId: input.proposalId ?? input.proposalPayload.proposalId ?? undefined,
        }),
        createdById: input.createdById ?? null,
    }

    if (existing) {
        const updated = await delegate.update({
            where: { id: existing.id },
            data,
            select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
        }) as AiEngineeringTaskProposalRecord

        return summarizeAiEngineeringTaskProposal(updated)
    }

    const created = await delegate.create({
        data: {
            id: input.proposalId ?? undefined,
            ...data,
        },
        select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
    }) as AiEngineeringTaskProposalRecord

    return summarizeAiEngineeringTaskProposal(created)
}

export async function getAiEngineeringTaskProposalById(
    proposalId: string,
    workspaceId?: string | null,
    db: AiEngineeringTaskProposalDbClient = prisma
): Promise<StoredAiEngineeringTaskProposal | null> {
    const delegate = getAiEngineeringTaskProposalDelegate(db)
    const record = await delegate.findFirst({
        where: {
            id: proposalId,
            ...(workspaceId ? { workspaceId } : {}),
        },
        select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
    }) as AiEngineeringTaskProposalRecord | null

    return record ? summarizeAiEngineeringTaskProposal(record) : null
}

export async function markAiEngineeringTaskProposalConfirmed(
    input: {
        proposalId: string
        workspaceId: string
        confirmedByUserId: string
    },
    db: AiEngineeringTaskProposalDbClient = prisma
): Promise<StoredAiEngineeringTaskProposal | null> {
    const delegate = getAiEngineeringTaskProposalDelegate(db)
    const existing = await delegate.findFirst({
        where: {
            id: input.proposalId,
            workspaceId: input.workspaceId,
        },
        select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
    }) as AiEngineeringTaskProposalRecord | null

    if (!existing) {
        return null
    }

    if (existing.status === 'APPLIED') {
        return summarizeAiEngineeringTaskProposal(existing)
    }

    const updated = await delegate.update({
        where: { id: existing.id },
        data: {
            status: 'CONFIRMED',
            confirmedByUserId: input.confirmedByUserId,
            confirmedAt: new Date(),
        },
        select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
    }) as AiEngineeringTaskProposalRecord

    return summarizeAiEngineeringTaskProposal(updated)
}

export async function markAiEngineeringTaskProposalApplied(
    input: {
        proposalId: string
        workspaceId: string
        appliedTaskId: string
    },
    db: AiEngineeringTaskProposalDbClient = prisma
): Promise<StoredAiEngineeringTaskProposal | null> {
    const delegate = getAiEngineeringTaskProposalDelegate(db)
    const existing = await delegate.findFirst({
        where: {
            id: input.proposalId,
            workspaceId: input.workspaceId,
        },
        select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
    }) as AiEngineeringTaskProposalRecord | null

    if (!existing) {
        return null
    }

    const updated = await delegate.update({
        where: { id: existing.id },
        data: {
            status: 'APPLIED',
            appliedTaskId: input.appliedTaskId,
            appliedAt: new Date(),
        },
        select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
    }) as AiEngineeringTaskProposalRecord

    return summarizeAiEngineeringTaskProposal(updated)
}

export async function markAiEngineeringTaskProposalRejected(
    input: {
        proposalId: string
        workspaceId: string
    },
    db: AiEngineeringTaskProposalDbClient = prisma
): Promise<StoredAiEngineeringTaskProposal | null> {
    const delegate = getAiEngineeringTaskProposalDelegate(db)
    const existing = await delegate.findFirst({
        where: {
            id: input.proposalId,
            workspaceId: input.workspaceId,
        },
        select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
    }) as AiEngineeringTaskProposalRecord | null

    if (!existing) {
        return null
    }

    const updated = await delegate.update({
        where: { id: existing.id },
        data: {
            status: 'REJECTED',
            rejectedAt: new Date(),
        },
        select: AI_ENGINEERING_TASK_PROPOSAL_SELECT,
    }) as AiEngineeringTaskProposalRecord

    return summarizeAiEngineeringTaskProposal(updated)
}
