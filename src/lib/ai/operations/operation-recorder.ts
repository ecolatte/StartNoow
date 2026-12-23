import { AiOperationStatus, type Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import type { OperationMutationInput } from './types'

export interface RecordOperationParams {
  userId: string
  workspaceId: string
  sessionId?: string
  turnId?: string
  toolName: string
  undoable: boolean
  undoWindowHours?: number
  metadata?: Record<string, unknown>
  mutations?: OperationMutationInput[]
}

export async function recordAiOperation(params: RecordOperationParams) {
  const undoWindowHours = params.undoWindowHours ?? 24
  const undoWindowEndsAt = params.undoable
    ? new Date(Date.now() + undoWindowHours * 60 * 60 * 1000)
    : null

  const operation = await prisma.aiOperation.create({
    data: {
      userId: params.userId,
      workspaceId: params.workspaceId,
      sessionId: params.sessionId,
      turnId: params.turnId,
      toolName: params.toolName,
      status: AiOperationStatus.APPLIED,
      undoable: params.undoable,
      undoWindowEndsAt,
      metadata: params.metadata !== undefined
        ? (params.metadata as Prisma.InputJsonValue)
        : undefined,
      mutations: params.mutations && params.mutations.length > 0
        ? {
            create: params.mutations.map((mutation) => ({
              order: mutation.order,
              mutationType: mutation.mutationType,
              entityType: mutation.entityType,
              entityId: mutation.entityId,
              rollback: mutation.rollback,
              before: mutation.before,
              after: mutation.after,
            })),
          }
        : undefined,
    },
    select: {
      id: true,
      undoable: true,
      undoWindowEndsAt: true,
    },
  })

  return operation
}
