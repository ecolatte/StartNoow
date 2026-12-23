import { Prisma, prisma } from '@/lib/prisma'
import { RuntimeRouteError } from './runtime-errors'
import type { ExecutionThreadService } from './execution-thread-service'
import type { ExecutionThreadRef, RunIntent } from './types'

type RuntimeDbClient = Prisma.TransactionClient | typeof prisma

function toExecutionThreadRef(
    thread: {
        id: string
        taskId: string
        workspaceId: string
        projectId: string | null
        employeeId: string
        targetRepositoryId: string | null
    }
): ExecutionThreadRef {
    return {
        id: thread.id,
        taskId: thread.taskId,
        workspaceId: thread.workspaceId,
        projectId: thread.projectId,
        employeeId: thread.employeeId,
        targetRepositoryId: thread.targetRepositoryId,
    }
}

export class PrismaExecutionThreadService implements ExecutionThreadService {
    constructor(private readonly db: RuntimeDbClient = prisma) { }

    async resolve(intent: RunIntent): Promise<ExecutionThreadRef> {
        const task = await this.db.task.findFirst({
            where: {
                id: intent.taskId,
                workspaceId: intent.workspaceId,
            },
            select: {
                workspaceId: true,
                projectId: true,
                targetRepositoryId: true,
            },
        })

        if (!task) {
            throw new RuntimeRouteError(404, '未找到对应的 Task，无法解析 ExecutionThread')
        }

        const projectId = intent.projectId ?? task.projectId
        const targetRepositoryId = task.targetRepositoryId

        const existingThread = await this.db.executionThread.findFirst({
            where: {
                workspaceId: intent.workspaceId,
                taskId: intent.taskId,
                employeeId: intent.employeeId,
                status: 'ACTIVE',
                archivedAt: null,
                ...(targetRepositoryId ? { targetRepositoryId } : {}),
            },
            orderBy: {
                updatedAt: 'desc',
            },
        })

        if (existingThread) {
            const refreshedThread = await this.db.executionThread.update({
                where: { id: existingThread.id },
                data: {
                    currentRuntimeProfileId: intent.runtimeProfileId,
                },
            })

            return toExecutionThreadRef(refreshedThread)
        }

        const createdThread = await this.db.executionThread.create({
            data: {
                workspaceId: intent.workspaceId,
                projectId,
                taskId: intent.taskId,
                employeeId: intent.employeeId,
                targetRepositoryId,
                status: 'ACTIVE',
                continuityStrategy: 'REBUILD_FROM_MEMORY',
                currentRuntimeProfileId: intent.runtimeProfileId,
            },
        })

        return toExecutionThreadRef(createdThread)
    }
}
