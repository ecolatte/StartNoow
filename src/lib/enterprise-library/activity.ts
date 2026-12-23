import { Prisma, prisma } from '@/lib/prisma'
import type { EnterpriseLibraryActivityItem } from './types'

export type EnterpriseLibraryActivityAction =
  | 'UPLOADED'
  | 'UPDATED'
  | 'ARCHIVED'
  | 'DELETED'
  | 'RETRY_PARSE'
  | 'PARSE_STARTED'
  | 'PARSE_COMPLETED'
  | 'PARSE_FAILED'
  | 'ASSET_CANDIDATES_GENERATED'
  | 'ASSET_CANDIDATE_STATUS_CHANGED'

function toActivityValue(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null
  }

  if (typeof value === 'string') {
    return value
  }

  try {
    const serialized = JSON.stringify(value)
    return serialized.length > 2000 ? `${serialized.slice(0, 2000)}...` : serialized
  } catch {
    return String(value)
  }
}

export async function createEnterpriseLibraryActivity(input: {
  workspaceId: string
  userId: string
  action: EnterpriseLibraryActivityAction
  sourceId?: string | null
  fileObjectId?: string | null
  field?: string | null
  oldValue?: unknown
  newValue?: unknown
  metadata?: Record<string, unknown>
}): Promise<void> {
  try {
    await prisma.enterpriseLibraryActivity.create({
      data: {
        workspaceId: input.workspaceId,
        userId: input.userId,
        action: input.action,
        sourceId: input.sourceId ?? null,
        fileObjectId: input.fileObjectId ?? null,
        field: input.field ?? null,
        oldValue: toActivityValue(input.oldValue),
        newValue: toActivityValue(input.newValue),
        metadata: input.metadata ? (input.metadata as Prisma.InputJsonValue) : undefined,
      },
    })
  } catch (error) {
    console.error('[EnterpriseLibrary] Failed to create activity log:', error)
  }
}

export async function createEnterpriseLibraryFieldActivities(input: {
  workspaceId: string
  userId: string
  sourceId: string
  fileObjectId?: string | null
  changes: Array<{
    field: string
    oldValue: unknown
    newValue: unknown
  }>
  metadata?: Record<string, unknown>
}): Promise<void> {
  await Promise.all(
    input.changes.map((change) =>
      createEnterpriseLibraryActivity({
        workspaceId: input.workspaceId,
        userId: input.userId,
        action: 'UPDATED',
        sourceId: input.sourceId,
        fileObjectId: input.fileObjectId ?? null,
        field: change.field,
        oldValue: change.oldValue,
        newValue: change.newValue,
        metadata: input.metadata,
      })
    )
  )
}

export async function getEnterpriseLibraryActivities(input: {
  workspaceId: string
  userId: string
  sourceId?: string
  limit?: number
  offset?: number
}): Promise<{ success: boolean; activities: EnterpriseLibraryActivityItem[]; total: number }> {
  try {
    const where = {
      workspaceId: input.workspaceId,
      ...(input.sourceId ? { sourceId: input.sourceId } : {}),
    }

    const [activities, total] = await Promise.all([
      prisma.enterpriseLibraryActivity.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: input.limit ?? 50,
        skip: input.offset ?? 0,
        include: {
          user: {
            select: { id: true, name: true, avatarUrl: true },
          },
        },
      }),
      prisma.enterpriseLibraryActivity.count({ where }),
    ])

    return {
      success: true,
      total,
      activities: activities.map((activity) => ({
        id: activity.id,
        workspaceId: activity.workspaceId,
        sourceId: activity.sourceId,
        fileObjectId: activity.fileObjectId,
        userId: activity.userId,
        action: activity.action,
        field: activity.field,
        oldValue: activity.oldValue,
        newValue: activity.newValue,
        metadata: (activity.metadata as Record<string, unknown> | null) ?? null,
        createdAt: activity.createdAt,
        user: activity.user,
      })),
    }
  } catch (error) {
    console.error('[EnterpriseLibrary] Failed to load activity log:', error)
    return { success: false, activities: [], total: 0 }
  }
}
