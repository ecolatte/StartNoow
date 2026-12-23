import { Prisma, prisma } from '@/lib/prisma'
import { decodeMentionMarkdown } from '@/lib/mention-markdown'
import type { ContextEngine, RuntimeContextResult } from './context-engine'
import {
    buildTaskExecutionMemoryDigest,
    getActiveExecutionReadyTaskPacket,
    toExecutionReadyTaskPacketContext,
} from './execution-ready-task-packet-service'
import { listOpenTaskAskHumanRequests } from './ask-human-request-service'
import type { ExecutionThreadRef, RunIntent } from './types'

type RuntimeDbClient = Prisma.TransactionClient | typeof prisma

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> | undefined {
    if (!value || Array.isArray(value) || typeof value !== 'object') {
        return undefined
    }

    return value as Record<string, unknown>
}

function normalizeCommentContent(content: string): string {
    const decoded = decodeMentionMarkdown(content).text
    const collapsed = decoded.replace(/\s+/g, ' ').trim()

    if (collapsed.length <= 500) {
        return collapsed
    }

    return `${collapsed.slice(0, 497)}...`
}

export class PrismaContextEngine implements ContextEngine {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async build(intent: RunIntent, executionThread: ExecutionThreadRef): Promise<RuntimeContextResult> {
        const [memory, recentComments, activePacket, openAskHumanRequests, project, repository, repositoryBinding] = await Promise.all([
            this.db.taskExecutionMemory.findUnique({
                where: {
                    taskId: intent.taskId,
                },
            }),
            this.db.taskComment.findMany({
                where: {
                    taskId: intent.taskId,
                },
                orderBy: [
                    { createdAt: 'desc' },
                ],
                take: 6,
                select: {
                    id: true,
                    authorId: true,
                    content: true,
                    createdAt: true,
                    updatedAt: true,
                },
            }),
            getActiveExecutionReadyTaskPacket(intent.taskId, this.db),
            listOpenTaskAskHumanRequests(intent.taskId, this.db),
            executionThread.projectId
                ? this.db.project.findUnique({
                    where: {
                        id: executionThread.projectId,
                    },
                    select: {
                        id: true,
                        name: true,
                    },
                })
                : Promise.resolve(null),
            executionThread.targetRepositoryId
                ? this.db.repository.findUnique({
                    where: {
                        id: executionThread.targetRepositoryId,
                    },
                    select: {
                        id: true,
                        name: true,
                        repositoryPathHint: true,
                    },
                })
                : Promise.resolve(null),
            executionThread.projectId && executionThread.targetRepositoryId
                ? this.db.projectRepositoryBinding.findFirst({
                    where: {
                        workspaceId: intent.workspaceId,
                        projectId: executionThread.projectId,
                        repositoryId: executionThread.targetRepositoryId,
                        status: 'ACTIVE',
                    },
                    select: {
                        workingDirectoryHint: true,
                    },
                })
                : Promise.resolve(null),
        ])
        const authorIds = [...new Set(recentComments.map((comment) => comment.authorId))]
        const authors = authorIds.length > 0
            ? await this.db.user.findMany({
                where: {
                    id: {
                        in: authorIds,
                    },
                },
                select: {
                    id: true,
                    name: true,
                    email: true,
                },
            })
            : []
        const authorMap = new Map(authors.map((author) => [author.id, author]))

        const contextPayload: Record<string, unknown> = {
            executionThread: {
                id: executionThread.id,
                taskId: executionThread.taskId,
                employeeId: executionThread.employeeId,
                targetRepositoryId: executionThread.targetRepositoryId ?? null,
            },
            localExecutionTarget: {
                projectId: executionThread.projectId ?? null,
                projectName: project?.name ?? null,
                repositoryId: executionThread.targetRepositoryId ?? null,
                repositoryName: repository?.name ?? null,
                repositoryPathHint: repository?.repositoryPathHint ?? null,
                workingDirectoryHint: repositoryBinding?.workingDirectoryHint ?? null,
            },
        }

        const memoryPayload = asRecord(memory?.memoryPayload)
        if (memoryPayload) {
            contextPayload.taskExecutionMemory = memoryPayload
        }
        const taskExecutionMemoryDigest = buildTaskExecutionMemoryDigest(memory)
        if (taskExecutionMemoryDigest) {
            contextPayload.taskExecutionMemoryDigest = taskExecutionMemoryDigest
        }
        if (activePacket) {
            contextPayload.executionReadyTaskPacket = toExecutionReadyTaskPacketContext(activePacket)
        }
        if (openAskHumanRequests.length > 0) {
            contextPayload.openAskHumanRequests = openAskHumanRequests
        }

        const orderedComments = [...recentComments].reverse()
        if (orderedComments.length > 0) {
            contextPayload.recentTaskComments = orderedComments.map((comment) => ({
                id: comment.id,
                authorName: authorMap.get(comment.authorId)?.name || authorMap.get(comment.authorId)?.email || '未知成员',
                createdAt: comment.createdAt.toISOString(),
                content: normalizeCommentContent(comment.content),
            }))
        }

        const latestCommentUpdatedAt = orderedComments.reduce<Date | null>((latest, comment) => {
            if (!latest || comment.updatedAt.getTime() > latest.getTime()) {
                return comment.updatedAt
            }

            return latest
        }, null)
        const contextVersionCandidates = [
            latestCommentUpdatedAt?.getTime(),
            memory?.updatedAt.getTime(),
            activePacket?.updatedAt.getTime(),
            ...openAskHumanRequests.map((request) => new Date(request.updatedAt).getTime()),
        ].filter((value): value is number => typeof value === 'number')
        const contextVersion = contextVersionCandidates.length > 0
            ? new Date(Math.max(...contextVersionCandidates)).toISOString()
            : undefined

        return {
            contextPayload,
            contextSummary: activePacket?.packetSummary ?? memory?.summary ?? undefined,
            contextVersion,
            commentIds: orderedComments.map((comment) => comment.id),
        }
    }
}
